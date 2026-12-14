# AYAT — Tool Verification (live 2026-12-14)

Live registry (`GET /api/tools`): **18 tools**. 17 `live_verified`, 1
`requires_credentials`. Every tool: permission tier + HMAC approval via
control plane, idempotency keys, audit rows, honest errors (verified on
unknown-tool + system.health execution paths).

| Tool | Tier | Status | Evidence |
|---|---|---|---|
| system.health | read_only | live_verified | executed: schema12, integrity ok, 52ms |
| memory.search / memory.store | read_only / reversible | live_verified | FTS5 tables present (0 rows seeded) |
| github.list_issues | read_only | live_verified* | *status label; needs GITHUB_TOKEN for real calls |
| research.discover | read_only | live_verified | licence-gated discovery (test_10/22) |
| desktop.send_external_message | external | requires_credentials | correct: gated, no fake send |
| evolve.scan | read_only | live_verified | architecture scan present |
| docs.index_workspace / docs.search | read_only | live_verified | workspace_docs_fts built |
| analytics.summarize | read_only | live_verified | source-backed |
| brief.daily | read_only | live_verified | source-backed |
| news.digest | read_only | live_verified | source-backed |
| search.unified | read_only | live_verified | source-backed |
| device.pair_challenge | reversible | live_verified | pairing flow tests |
| supervisor.diagnose | read_only | live_verified | diagnose tiers 0-3 |
| vision.inspect | read_only | live_verified | capability probe (OCR gated P0-4) |
| iot.status | read_only | live_verified | optional phase 91 honest status |
| phases.verify_all | read_only | live_verified | 91 implemented / 1 notStarted |

Negative paths verified: unknown tool → `{ok:false, error:'not found or disabled'}`
+ executionId. Planner rejects unregistered/shell tools (test_16b/18).

MCP: McpClientManager registered 0 servers, status idle (honest). Stdio+HTTP
client implemented (`tools/mcp_client.py`, SSRF/redirect guards, test_06/09
real handshake). No server configured by owner → nothing to connect; NOT
claimed operational beyond client.

Skills/agents: evolve skill catalog (versioned manifests, provenance,
evaluate/evolve/rollback flows present in engine+tests 11). 92-phase
capability keys map 1:1 to handlers in phases/engine.py (see
FEATURE_TRACEABILITY). Workforce roles exist as skill-catalog entries, not
separate processes — single brain owns execution (by design).

Computer/browser (slice 5, committed 4ebf175): Playwright read ops
(navigate/extract/screenshot) behind approval+URL re-check; live Chromium
extract proven in test_browser_control (4/4). pywinauto list_windows real
code, but daemon interpreter (3.14) lacks pywinauto → blocked honest (P0-3).
