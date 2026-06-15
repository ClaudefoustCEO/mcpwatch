#!/usr/bin/env node
// mcpwatch — health + contract checks for MCP servers.
//   npx mcpwatch <url> [--data ./.mcpwatch] [--timeout 10000] [--json]
// Exit: 0 healthy & unchanged · 1 down/unreachable · 2 breaking contract change.
// Cron it or drop it in CI. Want it watched 24/7 with alerts? → https://mcpwatch.app

import { checkServer } from "../src/mcpClient.js";
import { loadSnapshot, saveSnapshot, diffTools } from "../src/snapshot.js";

const args = process.argv.slice(2);
const url = args.find((a) => !a.startsWith("--"));
const has = (n) => args.includes(`--${n}`);
const val = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] ? args[i + 1] : d; };

if (!url || has("help")) {
  console.log(`mcpwatch — health + contract checks for MCP servers

usage:  npx mcpwatch <url> [options]

options:
  --data <dir>      where to store schema snapshots (default ./.mcpwatch)
  --timeout <ms>    per-request timeout (default 10000)
  --json            machine-readable output
  --help            this message

exit codes:  0 healthy/unchanged · 1 down · 2 breaking contract change

Watch your servers 24/7 with alerts, history & a dashboard → https://mcpwatch.app`);
  process.exit(url ? 0 : 64);
}

const dataDir = val("data", "./.mcpwatch");
const timeoutMs = Number(val("timeout", "10000"));
const asJson = has("json");
const c = (code, s) => (asJson ? s : `\x1b[${code}m${s}\x1b[0m`);

const result = await checkServer(url, { timeoutMs });
const prev = result.ok ? loadSnapshot(dataDir, url) : null;
const changes = prev ? diffTools(prev.tools, result.tools) : [];
const breaking = changes.filter((x) => x.severity === "breaking");
const info = changes.filter((x) => x.severity === "info");

if (asJson) {
  console.log(JSON.stringify({ ...result, baseline: !prev, changes }, null, 2));
} else if (!result.ok) {
  console.log(`${c(31, "● DOWN")}  ${url}`);
  console.log(`  error: ${result.error}  (${result.latencyMs}ms)`);
} else {
  console.log(`${c(32, "● UP")}    ${url}`);
  console.log(`  server: ${result.serverInfo?.name || "unknown"}  protocol: ${result.protocolVersion}  latency: ${result.latencyMs}ms  tools: ${result.tools.length}`);
  if (!prev) console.log(c(90, "  first check — baseline snapshot saved"));
  else if (!changes.length) console.log(c(90, "  contract unchanged"));
  if (breaking.length) {
    console.log(c(31, `  ⚠ ${breaking.length} BREAKING contract change(s):`));
    for (const x of breaking) console.log(c(31, `    - ${describe(x)}`));
  }
  if (info.length) {
    console.log(c(33, `  ${info.length} non-breaking change(s):`));
    for (const x of info) console.log(`    - ${describe(x)}`);
  }
}

if (result.ok) saveSnapshot(dataDir, url, result);
process.exit(!result.ok ? 1 : breaking.length ? 2 : 0);

function describe(x) {
  switch (x.type) {
    case "tool_removed": return `tool removed: ${x.tool}`;
    case "tool_added": return `tool added: ${x.tool}`;
    case "required_param_added": return `${x.tool}: new required param "${x.param}"`;
    case "param_removed": return `${x.tool}: param removed "${x.param}"`;
    case "param_type_changed": return `${x.tool}: param "${x.param}" type ${x.from} → ${x.to}`;
    case "param_added": return `${x.tool}: optional param added "${x.param}"`;
    case "description_changed": return `${x.tool}: description changed`;
    default: return JSON.stringify(x);
  }
}
