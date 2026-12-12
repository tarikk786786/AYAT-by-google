# AYAT Application & Capability Factory — Initial Runtime Slice

## What is implemented

This slice adds a persistent proposal registry to the authoritative Python runtime for two proposal types:
- `application`: a user-facing application or mini-app request.
- `capability`: a reusable AYAT tool, skill, API adapter or MCP integration request.

The registry stores bounded, validated metadata in the existing SQLite `app_settings` store. It exposes list, create, detail and owner-decision operations through the local FastAPI runtime.

## Safety boundary

This is deliberately a proposal and approval foundation, **not an autonomous code executor**:
- Creating a proposal never installs packages, writes generated source files, launches a process or makes network requests.
- Approving a proposal only changes its status to `approved_for_isolated_build`.
- `executionAllowed` remains false. A separate sandbox builder, resource limits, artifact scanning, tests and release approval are required before any generated code can run or become a live AYAT capability.
- Permission requests are declarative and restricted to an allowlist. Unknown permissions are rejected.
- No secrets or credential values are accepted in proposal metadata.

## API

Studio and FastAPI both expose the same Python registry:

- `GET /api/factory/proposals?status=pending_review&limit=50`
- `POST /api/factory/proposals`
- `GET /api/factory/proposals/{proposal_id}`
- `POST /api/factory/proposals/{proposal_id}/decision`
- `POST /api/factory/proposals/{proposal_id}/isolated-build`
- `POST /api/factory/proposals/{proposal_id}/release`

The Express gateway forwards these operations to the persistent Python daemon. The Studio Capability Factory screen reads and writes only through these endpoints.

Example proposal:
```json
{
  "kind": "application",
  "title": "Project Monitor",
  "objective": "Create a read-only dashboard for authorised project status.",
  "summary": "Track commits, checks and open issues.",
  "category": "developer_tools",
  "requirements": ["Show repository status", "Show latest CI result"],
  "dependencies": ["react", "typescript"],
  "requestedPermissions": ["read_only"]
}
```

Decision payload:
```json
{"decision":"approve_for_isolated_build","note":"Reviewed scope"}
```

Allowed permissions: `read_only`, `workspace_read`, `workspace_write`, `network_access`, `process_execution`, `desktop_control`.

## Verification

Run from repository root:
```bash
PYTHONPATH=ayat_runtime python -m unittest discover -s ayat_runtime/tests -v
python -m compileall -q ayat_runtime
npm run lint
npm run test:unit
npm run build
```

## Current verified slice

- Studio Capability Factory screen lists live proposals and can create, approve, prepare, and review release.
- Isolated build writes evidence artifacts under `ayat_runtime/data/factory_sandbox/<proposal-id>`: `proposal.json`, `manifest.json`, `sbom.json`, `security_scan.json`, and `PREVIEW.md`.
- Network stays off, host mounts stay empty, and `executionAllowed` remains false through release approval.
- Windows host verification on 2026-12-12 created a proposal through `/api/factory/proposals`, prepared the isolated artifact, and left execution disabled.

## Remaining implementation

1. A real isolated code generator/runner is still not implemented. The current builder writes review artifacts only.
2. Generated-code tests, owner release rollback, and live capability registration remain later gates.
3. Hardware-independent CI can exercise the registry, but generated-code execution must stay disabled until a sandboxed runner exists.

## Architectural constraints

AYAT's Python runtime remains the single authority for memory, brain, tools, permissions and execution. The Studio is a control surface, not a second brain. Keep this feature modular and do not introduce a second database or mandatory paid provider.
