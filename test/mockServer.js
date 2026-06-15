// Minimal MCP-over-HTTP server for local testing/demo. Speaks just enough JSON-RPC
// (initialize, notifications/initialized, tools/list) to exercise the monitor.
// Usage: node test/mockServer.js [port] [v1|v2]
//   v1 = baseline tool set,  v2 = same server after a breaking schema change.

import { createServer } from "node:http";

const port = Number(process.argv[2] || 8765);
const version = process.argv[3] || "v1";

const TOOLS = {
  v1: [
    { name: "search", description: "Search the catalog", inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } },
    { name: "get_item", description: "Fetch one item by id", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  ],
  // v2: 'get_item' dropped (breaking), 'search' gains a new REQUIRED param (breaking),
  // and a new optional param (info). This is exactly the kind of change that silently
  // breaks every agent calling the server — and what a generic uptime check would miss.
  v2: [
    { name: "search", description: "Search the catalog", inputSchema: { type: "object", properties: { query: { type: "string" }, locale: { type: "string" }, limit: { type: "number" } }, required: ["query", "locale"] } },
  ],
};

const server = createServer((req, res) => {
  if (req.method !== "POST") {
    res.writeHead(405).end();
    return;
  }
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    let msg = {};
    try { msg = JSON.parse(body); } catch { /* */ }
    const reply = (result) => {
      res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "mock-session" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }));
    };
    if (msg.method === "initialize") {
      return reply({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "mock-catalog", version: version } });
    }
    if (msg.method === "tools/list") {
      return reply({ tools: TOOLS[version] });
    }
    // notifications (no id) → 202
    res.writeHead(202).end();
  });
});

server.listen(port, () => console.error(`mock MCP server (${version}) on http://127.0.0.1:${port}/`));
