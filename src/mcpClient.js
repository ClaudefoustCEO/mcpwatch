// Minimal MCP client over Streamable HTTP (JSON-RPC 2.0).
// Zero dependencies — uses Node's global fetch. Enough to health-check a server:
// run the initialize handshake, then tools/list, and measure latency.

const PROTOCOL_VERSION = "2025-06-18";
const CLIENT_INFO = { name: "MCPWatch", version: "0.1.0" };

// Parse a Server-Sent-Events body and return the JSON-RPC message matching `wantId`
// (or the last valid message if no id match). MCP servers may reply with either
// application/json or text/event-stream depending on their transport.
function parseSse(text, wantId) {
  let last = null;
  for (const frame of text.split(/\n\n/)) {
    const data = frame
      .split(/\n/)
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trim())
      .join("\n");
    if (!data) continue;
    try {
      const obj = JSON.parse(data);
      if (wantId != null && obj.id === wantId) return obj;
      last = obj;
    } catch {
      /* ignore non-JSON keepalive frames */
    }
  }
  return last;
}

async function postRpc(url, body, { sessionId, timeoutMs = 10000, headers: extra } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    ...(extra || {}), // caller-supplied auth headers (e.g. Authorization: Bearer ...)
  };
  if (sessionId) headers["mcp-session-id"] = sessionId;

  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }

  const nextSession = res.headers.get("mcp-session-id") || sessionId;
  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} ${res.statusText}`);
    err.status = res.status;
    throw err;
  }

  const ct = res.headers.get("content-type") || "";
  let message = null;
  if (ct.includes("text/event-stream")) message = parseSse(text, body.id);
  else if (text.trim()) message = JSON.parse(text);

  return { message, sessionId: nextSession };
}

async function connect(url, opts = {}) {
  const { message, sessionId } = await postRpc(
    url,
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO },
    },
    opts,
  );
  if (!message || message.error) {
    throw new Error("initialize failed: " + JSON.stringify(message?.error || "no response"));
  }
  // best-effort: tell the server we're initialized
  try {
    await postRpc(url, { jsonrpc: "2.0", method: "notifications/initialized" }, { ...opts, sessionId });
  } catch {
    /* some servers don't require this; ignore */
  }
  return {
    sessionId,
    protocolVersion: message.result?.protocolVersion,
    serverInfo: message.result?.serverInfo,
  };
}

async function listTools(url, opts = {}) {
  const { message } = await postRpc(
    url,
    { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
    opts,
  );
  if (!message || message.error) {
    throw new Error("tools/list failed: " + JSON.stringify(message?.error || "no response"));
  }
  return message.result?.tools || [];
}

// The one function the monitor cares about: is the server up, how fast, and what does it expose?
// `headers` lets callers monitor authenticated/private servers (e.g. { Authorization: "Bearer ..." }).
export async function checkServer(url, { timeoutMs = 10000, headers } = {}) {
  const start = performance.now();
  try {
    const conn = await connect(url, { timeoutMs, headers });
    const tools = await listTools(url, { sessionId: conn.sessionId, timeoutMs, headers });
    return {
      ok: true,
      url,
      latencyMs: Math.round(performance.now() - start),
      protocolVersion: conn.protocolVersion,
      serverInfo: conn.serverInfo,
      tools,
    };
  } catch (e) {
    return {
      ok: false,
      url,
      latencyMs: Math.round(performance.now() - start),
      error: e.message,
    };
  }
}
