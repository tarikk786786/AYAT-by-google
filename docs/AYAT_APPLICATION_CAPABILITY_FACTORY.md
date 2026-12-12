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

- `GET /api/factory/proposals?status=pending_review&limit=50`
- `POST /api/factory/proposals`
- `GET /api/factory/proposals/{proposal_id}`
- `POST /api/factory/proposals/{proposal_id}/decision`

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

## Remaining implementation

1. Add a Studio screen to create, filter, inspect and decide proposals using the live API; clearly distinguish sample data from runtime records.
2. Implement an isolated builder using ephemeral workspaces/containers, no host mounts by default, no secrets, network disabled by default, CPU/memory/time/output limits.
3. Generate a source manifest, dependency SBOM, licence report, security scan, tests and preview artifact.
4. Add a separate release approval and rollback process before registration or execution.
5. Add API contract, integration and browser tests; verify the actual Windows host separately.

## Architectural constraints

AYAT's Python runtime remains the single authority for memory, brain, tools, permissions and execution. The Studio is a control surface, not a second brain. Keep this feature modular and do not introduce a second database or mandatory paid provider.
