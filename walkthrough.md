# Security & Verification Walkthrough — AYAT Studio

# Security Summary

Following a root-level audit of the AYAT Studio control console, Node gateway, Python persistent runtime, and dependency graph, the following security remediations were implemented and verified across the workspace:

- **Full Owner Auth Enforcement Across Gateway HTTP, SSE, and WebSocket Routes (`server.ts`, `src/lib/ayatClient.ts`)**
  Previously, owner Bearer session protection only guarded three routes (`/api/companion`, `/api/mcp/servers/:id/probe`, `/api/computer/resume`). Gateway protection via `requireOwnerAuthIfEnabled(pythonRuntime)` now covers every mutating and sensitive endpoint — including `/api/brain/*`, `/api/memory/*`, `/api/tasks/*`, `/api/schedules/*`, `/api/approvals/*`, `/api/backups/*`, `/api/research/*`, `/api/tools/*`, `/api/mcp/*`, `/api/providers/*`, `/api/speech/*`, `/api/settings/*`, `/api/companion/*`, `/api/evolve/*` (autonomous architecture scan, autonomy level updates, skill creation/evaluation/evolution, isolated staging runs, and SHA-256 rollbacks), `/api/gateway/events` (SSE), and WebSocket upgrades on `/api/gateway/ws` (validating Origin and Bearer token via header or WS/SSE query parameter when vault protection is claimed).
- **Autonomous Self-Engineering Sandbox Isolation, Path Containment & Level 6 Approval Gate (`ayat_runtime/ayat/evolve/`)**
  All autonomous staging patches execute inside isolated directories under `data/worktrees/` with strict canonical `.resolve().relative_to(...)` boundary checks, pre-patch SHA-256 snapshot manifests, Level 6 / high-risk (`server.ts`, `auth`, `permissions`, `secret`) gating into the `approvals` queue, and strict skill/OSS filtering that blocks unsafe shell patterns and paid external services.
- **Memory-Only Owner Session Token (`src/lib/ayatClient.ts`)**
  Eliminated `sessionStorage` persistence for the owner Bearer session token (`ayat_owner_session_token_v1`). The session token now lives strictly inside an in-memory closure (`inMemoryOwnerToken`) and is cleared on page reload or explicit lock, with `401` responses triggering the Owner Security Session modal via a callback listener and every client helper routing through `ownerAuthHeaders()` without raw unauthenticated `fetch` calls.
- **SSRF & Redirect Hardening for MCP and Research Network Calls (`ayat_runtime/ayat/tools/mcp_client.py`, `ayat_runtime/ayat/brain/research_discovery.py`)**
  Remote HTTP MCP calls and open-source discovery requests now route through `_NoRedirectHandler` on `urllib.request.build_opener` so HTTP `3xx` redirects cannot bypass initial host validation. `validate_mcp_http_url()` additionally rejects unspecified addresses (`0.0.0.0`, `::`), private/link-local ranges (`192.168.x.x`, `169.254.x.x`, etc.), and non-loopback plain `http://` URLs while preserving loopback `http://127.0.0.1` / `http://localhost` for local Mode A MCP servers.
- **Transitive Dependency Vulnerability Remediation (`package.json`)**
  Resolved two advisories on transitive `dompurify@3.4.17` pulled via `monaco-editor@0.58.0` by pinning `"dompurify": "^3.5.1"` under `overrides` in `package.json`, yielding zero reported vulnerabilities in `bun audit`.

### Safeguards Verified

- Protected gateway endpoints (including `/api/evolve/*`) return HTTP `401` (`OWNER_AUTH_REQUIRED`) when the Owner Vault is claimed (`protectionActive=true`) and no valid Bearer token is presented.
- Non-loopback `http://` URLs, private/link-local/unspecified IP targets, and `302` redirects in MCP HTTP transport are blocked before returning upstream payloads.
- Open-source research discovery (`research_discovery.py`) and the self-engineering OSS policy (`evolution_engine.py`) enforce permissive free OSS licenses and block paid or unsafe directives.
- SQLite runtime integrity (`schemaVersion = 5`, 27 tables), backup snapshots, FTS5 Unicode61 indexing, isolated self-engineering repair + rollback, and owner vault verification pass cleanly under `ayat_runtime/tests/test_ayat_runtime.py`.

---

## PoC Verification

Each safeguard and engineering workflow was verified directly with automated Python tests, TypeScript unit tests, dependency auditing, and live Chromium runtime checks:

1. **Blocked SSRF Targets & Redirects on Remote MCP Transport (`ayat_runtime/ayat/tools/mcp_client.py`)**
   - Covered by `test_09_mcp_http_blocks_redirects_and_private_ips` in `ayat_runtime/tests/test_ayat_runtime.py`.
   - Verified `validate_mcp_http_url()` rejects `http://remote.example.com/mcp`, `https://192.168.1.10/mcp`, `https://0.0.0.0:8080/mcp`, and `https://169.254.169.254/latest`, while permitting local `http://127.0.0.1:8080/mcp` and remote `https://mcp.example.com/rpc`.
   - Verified an HTTP `302` redirect response from a local mock server hits `_NoRedirectHandler` and raises `ValueError: MCP HTTP redirect blocked by security policy`.
2. **Gateway Authentication Coverage & Zero Client Token Storage (`server.ts`, `src/lib/ayatClient.ts`)**
   - Verified `src/lib/ayatClient.ts` uses in-memory `inMemoryOwnerToken` with zero `localStorage` / `sessionStorage` storage for Bearer credentials (`npm run test:unit`: `15/15` tests passing).
   - Verified `server.ts` applies `requireOwnerAuthIfEnabled(pythonRuntime)` on protected HTTP handlers (including `/api/evolve/*`), `/api/gateway/events`, and `/api/gateway/ws` upgrades.
3. **Autonomous Self-Engineering Sandbox, Skill Evolution, Level 6 Gate & SHA-256 Rollback (`ayat_runtime/tests/test_ayat_runtime.py`)**
   - Executed `PYTHONPATH=ayat_runtime npm run test:python`: `11/11` tests passing (`test_01` through `test_11`).
   - `test_11` verified architecture mapping, 26 versioned skills, 20 specialist agents, custom skill creation/evaluation, isolated defect catch + repair + `v1 -> v2` skill upgrade, staged release candidate + verified lesson persistence, 1-click SHA-256 baseline rollback (`status == 'rolled_back'`), and Level 6 / `server.ts` gating into `approvals`.
4. **Transitive `dompurify` Override & Clean Dependency Audit (`package.json`)**
   - Executed `bun audit`: `0 vulnerabilities` across `334` checked packages.
5. **Live Multi-Viewport Browser & Runtime Verification (`http://localhost:3000`)**
   - Verified live rendered UI in headless Chromium across `1920x1080`, `1440x900`, `1280x800`, and `390x844` mobile with zero horizontal overflow (`overflow: false`) and `Errors: 0, Warnings: 0` in the console.
   - Exercised Command Center (`VxeCore3D` WebGL), Conversation RTL Deck (`Noto Naskh Arabic`, `Noto Nastaliq Urdu`, `<bdi dir="ltr">`), Voice Laboratory, and Engineering Center (Architecture scan, Level 3 cycle execution, 20 Agents, 26 Skill Library evaluate, and live 1-click Rollback).
