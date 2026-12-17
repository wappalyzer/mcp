# Wappalyzer MCP

Ask your AI assistant what technologies a website uses, what changed on it, and which companies use a technology. Browse the [Wappalyzer tools on Glama](https://glama.ai/mcp/servers/wappalyzer/mcp).

## Connect

Most people need only the hosted server. There is nothing to run and no API key to paste.

- **Cursor, Grok Build and Antigravity:** install this repository as a plugin, then sign in to Wappalyzer in your browser.
- **Claude, ChatGPT, Codex and other assistants:** add `https://workspace.wappalyzer.com/api/mcp` as a remote MCP server. See the [setup guide](https://www.wappalyzer.com/docs/integrations/mcp).

When you sign in, you choose a workspace, what the assistant may do and a monthly credit limit. Counts, saved lists and research are free on every plan. Looking up a website, finding its subdomains, verifying an email address and exporting a list spend API credits. Exports and bulk checks wait for your approval in Workspace.

The plugin runs no local code, reads no files and calls only `https://workspace.wappalyzer.com`. See the [privacy policy](https://www.wappalyzer.com/privacy) and [terms](https://www.wappalyzer.com/terms).

## Local server

This repository also holds `wappalyzer-mcp`, a local `stdio` server for the Wappalyzer Public API v3 (`https://api.wappalyzer.com/v3/`). The plugin does not use it. Choose it only if you need a local process or want to use an API key.

### Requirements

- Node.js 22.23.4+, 24.22.1+, or 26.12.1+
- Optional: a Wappalyzer API key in `WAPPALYZER_API_KEY` (pay-as-you-go credit packs on Free/Pro or a Business plan)

#### Keyless mode (no account required)

You can run `wappalyzer-mcp` **without** `WAPPALYZER_API_KEY` to:

- Browse the technology & category catalog (`list_technologies`, `list_categories`)
- Price any operation (`quote_operation`)
- Test sample websites (`store.example`, `blog.example`, `empty.example`, `live.example`)
- Run free simple audience counts (`query_audience` with `mode: "count"`)
- Buy one-off exports (10–250 rows) or bulk lookups ($5.00+ minimum) via a Stripe Checkout link (`create_export` / `lookup_sites` → `get_order`)

### Install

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

### Tools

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

### Resources

- `wappalyzer://technologies`
- `wappalyzer://categories`

### Client Config

#### Claude Desktop / Cursor / Claude Code (local stdio)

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

#### Claude / ChatGPT / Cursor / Codex (hosted HTTP)

Add a remote MCP server with URL `https://workspace.wappalyzer.com/api/mcp`.

- **ChatGPT Custom GPT / Actions:** Import the Public API v3 OpenAPI specification directly from `https://api.wappalyzer.com/v3/openapi.json` (Bearer auth with your Wappalyzer API key).
- **Official MCP Registry:** Published as `io.github.wappalyzer/hosted`.

## Plugin files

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
