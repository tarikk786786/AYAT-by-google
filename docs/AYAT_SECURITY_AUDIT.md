# AYAT Security & Safety Audit

## 1. Security Posture Summary

AYAT is designed as a local-first personal AI operating environment with server-side secret isolation, explicit approval boundaries for sensitive actions, verified outbound network restrictions, and persistent audit trails.

## 2. Implemented & Verified Safeguards

| Security Domain | Status | Implementation | Verification Evidence |
| --- | --- | --- | --- |
| Server-Only Secrets & API Keys | `WORKING` | `.env.example`, `server.ts`, `ayat_runtime/ayat/brain/llm_router.py` | All provider keys (`GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `DEEPSEEK_API_KEY`, `NVIDIA_API_KEY`, `AIMLAPI_API_KEY`, `HUGGINGFACE_TOKEN`, `SARVAM_API_KEY`, `GITHUB_TOKEN`, `VERCEL_TOKEN`) remain strictly server-side; zero keys embedded in `src/` or client bundles; `.env.example` contains empty placeholders only. |
| Owner Passcode Authentication & Session Management | `WORKING` | `src/server/authSecurity.ts`, `ayat_runtime/ayat/db/database.py` (`owner_auth` table), `server.ts` (`/api/auth/*`) | Uses salted `scrypt` password hashing, supports `AYAT_OWNER_PASSCODE` environment override or one-time owner claim stored in SQLite, issues random in-memory Bearer session tokens, and exposes `/api/auth/status`, `/api/auth/claim`, `/api/auth/login`, `/api/auth/logout`. |
| Same-Origin Request Protection | `WORKING` | `src/server/authSecurity.ts` (`verifySameOriginMiddleware`), `server.ts` | Rejects cross-origin state-changing requests (`POST`, `PATCH`, `PUT`, `DELETE`) when browser `Origin`/`Referer` headers do not match the server host. |
| Outbound Network Host Validation | `WORKING` | `ayat_runtime/ayat/brain/llm_router.py`, `ayat_runtime/ayat/tools/mcp_client.py` | Enforces HTTPS and an explicit provider host allowlist for LLM base URLs, and blocks untrusted private/metadata network targets in remote HTTP MCP endpoints. Verified by Python unit tests. |
| Safe Process Execution (No Shell Interpolation) | `WORKING` | `src/server/pythonRuntime.ts`, `ayat_runtime/ayat/tools/mcp_client.py` | All child processes (Python daemon and MCP `stdio` servers) are spawned using argument arrays with `shell: false` and allowlisted binaries—never string-interpolated shell commands. |
| High-Risk Action Approval Tokens & Fail-Closed Defaults | `WORKING` | `ayat_runtime/ayat/api/app.py`, `ayat_runtime/ayat/tools/registry.py` | Critical tools (such as `desktop.send_external_message`) require valid HMAC-signed approval tokens and return HTTP `403` when unapproved. |
| Desktop Automation Emergency Stop | `WORKING` | `ayat_runtime/ayat/automation/computer_use.py`, `server.ts` (`/api/computer/emergency-stop`), `src/App.tsx` (`emergency_lock`) | Immediate global lockout halts desktop automation pathways and reflects active lock state across backend and UI. |
| Parameterized SQLite Queries & Pre-Migration Backup | `WORKING` | `ayat_runtime/ayat/db/database.py` | All SQLite reads and writes use parameterized placeholders (`?`); schema migrations create an automatic timestamped backup before applying DDL changes and verify database integrity via `PRAGMA integrity_check`. |
| Sensitive Content Screening in Long-Term Memory | `WORKING` | `ayat_runtime/ayat/api/app.py` (`memory.store`) | Blocks storing raw secrets, private keys, or API tokens into persistent conversational memory. |
| Rate Limiting & Error Sanitization | `WORKING` | `server.ts` | API gateway applies request rate limiting and returns structured JSON errors without leaking internal stack traces or secret environment values. |

## 3. Operational Security Notes for Deployment

- **Before exposing AYAT beyond localhost**: Set `AYAT_OWNER_PASSCODE` in `.env` (or claim an owner passcode via `/api/auth/claim` on first launch) so administrative and state-changing routes require an authenticated owner session.
- **Keep `.env` untracked**: Never commit real `.env` files or SQLite backups containing private memory data to public repositories.
- **Windows Computer Control**: Only enable Windows desktop automation when physically supervising the workstation; keep the UI emergency lock control accessible at all times.
