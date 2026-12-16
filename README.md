# Wappalyzer MCP (`wappalyzer-mcp`)

`wappalyzer-mcp` is a local `stdio` Model Context Protocol (MCP) server for the **Wappalyzer Public API v3** (`https://api.wappalyzer.com/v3/`).

If you prefer a zero-install hosted MCP server with OAuth and workspace spending controls (for Claude, ChatGPT, Cursor, or Codex), connect directly to `https://workspace.wappalyzer.com/api/mcp` — see the [AI assistants guide](https://www.wappalyzer.com/docs/integrations/mcp).

## Requirements

- Node.js 22.23.4+, 24.22.1+, or 26.12.1+
- Optional: a Wappalyzer API key in `WAPPALYZER_API_KEY` (pay-as-you-go credit packs on Free/Pro or a Business plan)

### Keyless mode (no account required)

You can run `wappalyzer-mcp` **without** `WAPPALYZER_API_KEY` to:

- Browse the technology & category catalog (`list_technologies`, `list_categories`)
- Price any operation (`quote_operation`)
- Test sample websites (`store.example`, `blog.example`, `empty.example`, `live.example`)
- Run free simple audience counts (`query_audience` with `mode: "count"`)
- Buy one-off exports (10–250 rows) or bulk lookups ($5.00+ minimum) via a Stripe Checkout link (`create_export` / `lookup_sites` → `get_order`)

## Install

### Hosted MCP (recommended — zero install)

Connect directly to `https://workspace.wappalyzer.com/api/mcp` over Streamable HTTP (supports keyless audience counts, one-off card purchases via Stripe Checkout, or OAuth workspace access).

### Local stdio MCP (`npx`)

```bash
# With an API key (Bearer auth, works with credit packs or Business):
WAPPALYZER_API_KEY=your_api_key npx -y wappalyzer-mcp

# Without an API key (catalog, quotes, sandbox, free counts, guest Checkout):
npx -y wappalyzer-mcp
```

Or run from source:

```bash
git clone https://github.com/wappalyzer/mcp.git
cd mcp
npm install
```

Environment variables:

- `WAPPALYZER_API_KEY` optional; sent as `Authorization: Bearer <key>` on authenticated calls (never sent on public catalog or quote calls)
- `WAPPALYZER_API_BASE_URL` optional, defaults to `https://api.wappalyzer.com/v3/`
- `WAPPALYZER_METADATA_BASE_URL` optional, defaults to `WAPPALYZER_API_BASE_URL`
- `WAPPALYZER_HTTP_TIMEOUT_MS` optional, defaults to `30000`

## Tools

| Tool | Endpoint | Notes |
| --- | --- | --- |
| `lookup_sites` | `POST /v3/lookups` | 1–50 URLs/hostnames (`stored` or `live`), full enrichment by default, optional `sets` & `compliance` |
| `get_website_history` | `GET /v3/websites/{host}/history` | Dated technology changes (`12m` or `all`) |
| `resolve_company` | `POST /v3/companies/resolve` | Best matching company domain + firmographics |
| `search_companies` | `POST /v3/companies/search` | Up to 10 matching companies |
| `list_subdomains` | `GET /v3/domains/{domain}/subdomains` | Cursor-paginated subdomains |
| `verify_emails` | `POST /v3/verify` | Verify 1–50 email addresses |
| `query_audience` | `POST /v3/audiences/query` | Free `count` or paid `rows` (10–250) |
| `breakdown_audience` | `POST /v3/audiences/breakdown` | Group audience by country, industry, size, revenue, spend, or popularity |
| `create_export` | `POST /v3/exports` | Async CSV/JSON export (`202` job with key, or `402` Checkout link without key) |
| `get_job` | `GET /v3/jobs/{jobId}` | Poll async live lookup or export jobs |
| `quote_operation` | `POST /v3/quotes` | Deterministic credit & USD pricing (free, keyless) |
| `get_order` | `GET /v3/orders/{orderId}` | Poll guest Checkout order with `orderToken` |
| `get_credit_balance` | `GET /v3/credits/balance` | Key spendable balance, rail, monthly cap, and expiry |
| `list_technologies` | `GET /v3/technologies` | Search/browse technology catalog (free, keyless) |
| `list_categories` | `GET /v3/categories` | List all categories (free, keyless) |

## Resources

- `wappalyzer://technologies`
- `wappalyzer://categories`

## Client Config

### Claude Desktop / Cursor / Claude Code (local stdio)

```json
{
  "mcpServers": {
    "wappalyzer": {
      "command": "npx",
      "args": ["-y", "wappalyzer-mcp"],
      "env": {
        "WAPPALYZER_API_KEY": "your_api_key"
      }
    }
  }
}
```

Omit `env` to run in keyless mode.

### Claude / ChatGPT / Cursor / Codex (hosted HTTP)

Add a remote MCP server with URL `https://workspace.wappalyzer.com/api/mcp`.

- **ChatGPT Custom GPT / Actions:** Import the Public API v3 OpenAPI specification directly from `https://api.wappalyzer.com/v3/openapi.json` (Bearer auth with your Wappalyzer API key).
- **Official MCP Registry:** Published as `io.github.wappalyzer/hosted`.

## Plugin for Cursor, Grok Build and Antigravity

This repository is also a plugin that connects these apps to the hosted server and adds a research skill. It runs no local code, reads no files and calls only `https://workspace.wappalyzer.com`. You sign in with a Wappalyzer account in the browser, so there is no API key to paste.

| App | Manifest | Server configuration |
| --- | --- | --- |
| Cursor | `.cursor-plugin/plugin.json` | `mcp.json` |
| Grok Build | `.grok-plugin/plugin.json` | `.mcp.json` |
| Antigravity | `.antigravity-plugin/plugin.json` | `mcp_config.json` |

To release a change, raise `version` in all three manifests.

## Development

```bash
npm test
npm run test:live
```
