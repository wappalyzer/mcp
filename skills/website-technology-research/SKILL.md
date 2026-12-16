---
name: website-technology-research
description: >-
  Research the technologies websites use with Wappalyzer. Use when the user
  asks what a website uses, what changed on it, how widely a technology is
  used, or for companies that use a technology.
---

# Website technology research

Use the Wappalyzer MCP tools. Report what they return, and do not fill gaps from memory.

## Choose a tool

| The user wants | Use |
| --- | --- |
| What a website uses now | `lookup_site` |
| What was added or removed on a website | `website_history` |
| The website of a company they named | `search_companies` |
| How widely a technology is used, and its trend | `get_technology_report` |
| How many websites match a technology, country or other filter | `preview_audience` |
| That count split by country, industry or size | `audience_breakdown` |
| To keep a list | `save_audience` |
| To download a list | `request_export` |

Call `describe_audiences` for the available filters and `search_values` for exact technology and country names before building an audience.

## Credits and approval

- Looking up a website, finding subdomains and verifying an email address spend API credits. Use `quote_operation` first when the user has not agreed to a cost, or when there is more than one website.
- Exports, bulk checks, Watchlist changes and weekly emails wait for approval in Workspace. Give the user the link the tool returns, and do not say the work is done until `get_request` confirms it.
- If a permission, credit limit or balance blocks a call, pass on the Workspace link from the error. `get_connection` shows what this connection may do.

## Present results

- Give the date of the data when the tool returns one.
- If a result is pending, wait for the interval it gives, then call `get_audience_result`.
- A technology that is not listed was not detected. That does not prove the website does not use it.
