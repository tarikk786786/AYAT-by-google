# AYAT — API Contracts (Phase 0 live census 2026-12-14)

Surfaces: Node gateway `server.ts` :3000 (123 routes), supervised daemon
NDJSON bridge (94 ops called from gateway; bridge_cli handles 111 op strings;
daemon.py intercepts 12 then delegates), FastAPI twin `ayat/api/app.py`.
Live-verified this phase marked ✔; unprobed marked ◌ (contract from source).

## Gateway → daemon (authoritative path)
| Route group | Bridge ops | Verified |
|---|---|---|
| GET /api/health, /live, /ready | health | ✔ schema12, integrity ok, worker ticks |
| GET /api/runtime/status | health+voice diag | ✔ silero honest-unavailable, devices ready |
| GET /api/runtime/capabilities | (gateway-local) | ✔ llm configured_unverified (ollama absent) |
| GET /api/tools, POST /:id/execute | tools.list/execute | ✔ system.health executed+verified 52ms; unknown tool honest error |
| POST /api/chat, /chat/stream | brain.chat/stream | ✘ FAIL P0-2: all_providers_failed (ollama refused) even with preferredProvider=gemini |
| GET /api/phases, POST /:id/execute, /verify-all | phases.* | ✔ 92 total, 91 implemented/1 notStarted (catalog stats) |
| /api/memory*, /api/conversation/* | memories.*, conversation.* | ◌ (DB tables present, 29 msgs) |
| /api/tasks, /api/schedules, /api/worker/* | tasks.*, schedules.*, worker.* | ◌ worker live (1501 ticks) |
| /api/approvals*, /api/audit | approvals.*, audit.* | ◌ 1 approval, 23 audit events rows |
| /api/providers*, /api/speech/* | speech.status + gateway registry | ✔ env booleans only, no secrets; sarvam not_configured |
| /api/mcp/servers* | mcp.list/connect/disconnect/probe | ✔ servers:0 idle honest |
| /api/computer/* | computer.diagnostics + stop/resume | ✔ diag shape; pywinauto missing in daemon (P0-3) |
| /api/auth/* | auth.* (owner vault) | ✔ status: protectionActive=false currently |
| /api/evolve/*, /api/factory/* | evolve.*, factory.* (31 ops) | ◌ source-mapped only |
| /api/control-plane/*, /api/safety/lock | control_plane.* | ◌ |
| /api/gateway/events (SSE), /ws (WS) | canonical envelopes | ✔ fetch-SSE Bearer header; WS refused when vault active (by design) |
| /api/backups*, /api/search/unified, /api/docs/*, /api/analytics/summary, /api/brief/daily, /api/supervisor/*, /api/devices/pairing/* | matching ops | ◌ |

## Contracts that must hold (all verified in source+tests)
- Auth: `Authorization: Bearer <owner-token>` header only; tokens NEVER in
  URLs (WS/SSE helpers fixed; test updated to assert absence).
- Errors never fake success: tool unknown → ok:false + executionId;
  provider down → all_providers_failed with per-provider error strings.
- Approvals: consequential tiers require HMAC token via control plane
  (`authorize_execution`); emergency lock short-circuits everything.
- Idempotency: tool execute + task claim carry idempotency keys (tests 04/21/25).
- Events: canonical envelope {eventId,timestamp,sessionId,taskId,source,
  type,schemaVersion:"1.0",correlationId,payload}; dedupe by eventId client-side.

## FastAPI twin (:8000, ayat/api/app.py)
Same container; routes mirror gateway subsets (health, chat, memories,
tasks, approvals, pairing, supervisor, voice config PATCH, audit, tools,
factory.*, backups/create, phases, search, /ws/events). Standalone launch
not probed this phase — gateway path is the shipped authority.
