// Schema snapshot + contract diffing. This is the part competitors (generic uptime
// monitors) can't do: we understand the MCP tool contract, so we can flag a *breaking*
// change to a tool's input schema, not just "the server is down".

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

export function normalizeTools(tools = []) {
  return [...tools]
    .map((t) => ({ name: t.name, description: t.description || "", inputSchema: t.inputSchema || {} }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const required = (schema) => new Set(Array.isArray(schema?.required) ? schema.required : []);
const props = (schema) => schema?.properties || {};

// Returns an array of { type, tool, severity, ... } changes. severity is "breaking" or "info".
export function diffTools(oldTools, newTools) {
  const changes = [];
  const oldMap = new Map(normalizeTools(oldTools).map((t) => [t.name, t]));
  const newMap = new Map(normalizeTools(newTools).map((t) => [t.name, t]));

  for (const name of oldMap.keys()) {
    if (!newMap.has(name)) changes.push({ type: "tool_removed", tool: name, severity: "breaking" });
  }
  for (const name of newMap.keys()) {
    if (!oldMap.has(name)) changes.push({ type: "tool_added", tool: name, severity: "info" });
  }
  for (const [name, n] of newMap) {
    const o = oldMap.get(name);
    if (!o) continue;
    const oReq = required(o.inputSchema), nReq = required(n.inputSchema);
    const oProps = props(o.inputSchema), nProps = props(n.inputSchema);

    for (const r of nReq) if (!oReq.has(r)) changes.push({ type: "required_param_added", tool: name, param: r, severity: "breaking" });
    for (const p of Object.keys(oProps)) if (!(p in nProps)) changes.push({ type: "param_removed", tool: name, param: p, severity: "breaking" });
    for (const p of Object.keys(nProps)) {
      if (oProps[p] && nProps[p] && oProps[p].type !== nProps[p].type)
        changes.push({ type: "param_type_changed", tool: name, param: p, from: oProps[p].type, to: nProps[p].type, severity: "breaking" });
      if (!(p in oProps) && !nReq.has(p)) changes.push({ type: "param_added", tool: name, param: p, severity: "info" });
    }
    if (o.description !== n.description) changes.push({ type: "description_changed", tool: name, severity: "info" });
  }
  return changes;
}

const keyFor = (url) => createHash("sha1").update(url).digest("hex").slice(0, 16);

export function loadSnapshot(dir, url) {
  const file = join(dir, `${keyFor(url)}.json`);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

export function saveSnapshot(dir, url, result) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const file = join(dir, `${keyFor(url)}.json`);
  writeFileSync(
    file,
    JSON.stringify({ url, savedAt: new Date().toISOString(), tools: normalizeTools(result.tools) }, null, 2),
  );
  return file;
}
