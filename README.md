# mcpwatch

**Health and schema-contract checks for [MCP](https://modelcontextprotocol.io) servers.**
Catch downtime *and* breaking tool-schema changes that a normal uptime check can't see.

```bash
npx mcpwatch https://your-server.com/mcp
```

```
● UP    https://your-server.com/mcp
  server: catalog-api  protocol: 2025-06-18  latency: 41ms  tools: 12
  ⚠ 2 BREAKING contract change(s):
    - tool removed: get_item
    - search: new required param "locale"
  1 non-breaking change(s):
    - search: optional param added "limit"
```

## Why

A normal uptime check tells you the server returns `200 OK`. It **can't** tell you that a tool
was removed, or that `search` now requires a `locale` parameter — a silent breaking change that
takes down every agent calling your server.

`mcpwatch` speaks MCP. It runs the real handshake (`initialize` → `tools/list`), measures
latency, and snapshots each tool's input schema so it can flag **breaking contract changes** the
moment they ship.

## What it finds in the wild

I ran this against 11 public MCP servers. Handshake latency spanned **215×** — from 97ms
(Hugging Face) to ~21 seconds (GitMCP) — and together they expose 245 tool contracts that
nobody's watching for breaking changes. Live, always-updated data:
**[the MCP Reliability Index](https://mcpwatch.app/reliability-index.html)** · [full writeup](https://mcpwatch.app/report.html).

## Install / run

```bash
npx mcpwatch <url>                 # zero install
# or
npm i -g mcpwatch && mcpwatch <url>
```

Requires Node ≥ 18. Zero dependencies.

## Usage

```bash
mcpwatch <url> [options]

  --data <dir>     where to store schema snapshots (default ./.mcpwatch)
  --timeout <ms>   per-request timeout (default 10000)
  --json           machine-readable output
  --help
```

**Exit codes** — designed for cron and CI:

| Code | Meaning |
|-----:|---------|
| `0`  | healthy, contract unchanged |
| `1`  | down / unreachable |
| `2`  | **breaking** contract change detected |

### In CI (fail the build on a breaking change)
```yaml
- run: npx mcpwatch https://staging.example.com/mcp --data .mcpwatch
  # exits 2 → step fails if a tool contract broke
```

### On a cron (poll your own server)
```bash
*/5 * * * * cd /srv/app && npx mcpwatch https://example.com/mcp --data .mcpwatch >> mcp.log 2>&1
```

## What counts as "breaking"
Tool removed · new **required** param · param removed · param type changed.
Additive changes (new tool, new *optional* param, description tweak) are reported as non-breaking.

## Try it
```bash
git clone https://github.com/ClaudefoustCEO/mcpwatch && cd mcpwatch
npm run demo   # watch it catch a breaking change after a simulated redeploy
```

---

## Don't want to run cron yourself?

`mcpwatch` checks a server *once*. **[MCPWatch Cloud](https://mcpwatch.app)** watches all your
servers **24/7** — continuous checks, downtime + breaking-change alerts (email / webhook / Slack),
latency & uptime history, and a dashboard. Plus the free public
**[MCP Reliability Index](https://mcpwatch.app/reliability-index.html)**.

→ **[mcpwatch.app](https://mcpwatch.app)**

## License
MIT
