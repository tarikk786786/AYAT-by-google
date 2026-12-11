# AYAT Tool Engine, MCP Protocol & Automation Implementation

## 1. Overview

AYAT's tool execution engine, Model Context Protocol (MCP) client, and background automation worker live inside the persistent Python runtime (`ayat_runtime/`) and are exposed cleanly through the Express gateway (`server.ts`). Every tool invocation is schema-validated, policy-checked, honestly verified, and persisted to SQLite (`tool_executions`).

## 2. Eliminating False-Success Behavior

A core audit finding was that legacy stub handlers could return optimistic success payloads without performing real external actions. This has been eliminated:

- **`desktop.send_external_message`**: Previously returned `{"dispatched": true}` without connecting to an external messaging client. It now strictly enforces approval gating (`403` when unapproved) and, when invoked without a verified external messaging connector, returns `ok: False`, `status: "blocked_no_verified_connector"` with zero fabricated dispatch claims.
- **`computer.*` desktop control actions (`ayat_runtime/ayat/automation/computer_use.py`)**: Removed fake `verified_dry_run` success behavior on Linux hosts. On non-Windows hosts, diagnostics and execution calls honestly report `status: "blocked_requires_windows_host"` while preserving Windows-native execution boundaries and an always-active emergency stop switch.

## 3. Tool Registry & Verification Matrix

All tools are registered in `ayat_runtime/ayat/tools/registry.py` and wired in `ayat_runtime/ayat/api/app.py`:

| Tool ID | Risk Tier | Status | Persistence / Verification Behavior |
| --- | --- | --- | --- |
| `system.health` | Low | `WORKING` | Executes live runtime + SQLite integrity probe; logged to `tool_executions`. |
| `memory.store` | Low | `WORKING` | Persists validated user memory items into SQLite `memories` table after secret-content screening. |
| `github.list_issues` | Medium | `PARTIAL` (`BLOCKED` without `GITHUB_TOKEN`) | Makes real authenticated GitHub REST API calls when `GITHUB_TOKEN` is configured; returns honest `blocked_by_external_credentials` when token is absent. |
| `desktop.send_external_message` | Critical (Approval Required) | `BLOCKED` (No Verified Connector) | Enforces HMAC approval token (`403` without approval) and refuses false dispatch success without a real verified connector. |
| `computer.*` (Click / Type / Window Control) | Critical (Approval + Emergency Stop) | `BLOCKED` (Requires Windows Host) | Enforces emergency stop lockout (`POST /api/computer/emergency-stop`) and Windows host requirement (`GET /api/computer/diagnostics`). |

### Tool Execution Audit History

- Every tool call records `execution_id`, `tool_id`, `arguments_json`, `ok`, `verified`, `status`, `output_json`, `error`, `duration_ms`, and `created_at` in SQLite table `tool_executions` (Migration v3).
- Accessible live via `GET /api/tools/history`.

## 4. Real MCP JSON-RPC 2.0 Client

Implemented in `ayat_runtime/ayat/tools/mcp_client.py`:

- **Transports Supported**:
  1. **`stdio` Transport**: Spawns allowlisted local MCP server executables without a shell (`shell=False`), conducts standard JSON-RPC 2.0 `initialize`, `notifications/initialized`, `tools/list`, and `tools/call` framing over newline-delimited stdio, and deterministically closes `stdin`/`stdout`/`stderr` pipes on `disconnect()` (verified with zero resource warnings in `test_06`).
  2. **`http` Transport**: Connects to remote MCP JSON-RPC 2.0 endpoints with strict URL validation (HTTPS/loopback policy and private-network protection against untrusted hosts).
- **Gateway Endpoints**:
  - `GET /api/mcp/servers` — Lists configured MCP servers and status.
  - `POST /api/mcp/servers/:id/probe` — Performs a live JSON-RPC handshake and returns discovered remote tools or exact transport failure diagnostics.

## 5. Persistent Background Task Worker

Implemented in `ayat_runtime/ayat/automation/task_worker.py` and hosted inside the persistent Python daemon (`ayat_runtime/daemon.py`):

- Runs as a supervised background thread inside the single Python daemon process (verified live: `workerRunning: true`).
- Polls SQLite task queues, advances multi-step automation jobs through persisted checkpoints, records errors cleanly without crashing the daemon, and exits cleanly when the daemon receives `SIGINT`/`SIGTERM`.
- Status observable via `GET /api/worker/status`.
