# AYAT Application & Capability Factory

## What is implemented

Python-authoritative factory stack for proposals, capability manifests, lifecycle, quality-gate reports, mission recording, action contracts, and recovery insights:

| Area | Module / surface | Behaviour |
|---|---|---|
| Proposal registry | `ayat_runtime/ayat/evolve/app_factory.py` | Create/list/search/filter/decide proposals |
| Lifecycle | same | `proposed → reviewed → approved → building/blocked → release_approval → active` plus disable/archive/restore/rollback/reject/failed |
| Capability foundry | same | Manifest registration with schemas, licence class, permissions; **never live** until verified |
| Isolated builder | same | Detects Docker/Podman; otherwise returns honest `blocked_sandbox_unavailable` and refuses host execution |
| Quality gate | same | Persistent verification report (12 steps); blocked/skipped when sandbox missing |
| Action compiler | same | Validates execution contracts; `dispatchAllowed=false` |
| Mission recorder | same | Correlation-linked factory events |
| Recovery centre | same | Classifies sandbox/cancel failures; owner-escalation proposals only |
| Studio UI | `src/screens/FactoryScreens.tsx` | Application Factory, Foundry, App Library, Build Workspace, Mission Recorder, Verification, Recovery |
| Gateway | `server.ts` + `bridge_cli.py` | Owner-auth protected `/api/factory/*` ops |

Storage remains SQLite `app_settings` keys (`factory.proposals.v1`, `factory.capabilities.v1`, `factory.missions.v1`, `factory.action_contracts.v1`). No second database.

## Safety boundary

- Creating or approving a proposal never installs packages, writes generated source to the host workspace, launches untrusted processes, or grants live Tool Registry execution.
- `executionAllowed` stays `false` even after activate in this slice.
- Network remains disabled by default; `allowNetwork=true` is rejected until a dedicated approval workflow exists.
- Capability manifests can be owner-enabled for review only; `live=false` and `toolRegistryLinked=false`.
- Secret-like strings in proposal text fields are rejected.

## API (gateway → Python daemon)

Studio and FastAPI both expose the same Python registry:

- `GET /api/factory/overview`
- `GET /api/factory/sandbox`
- `GET|POST /api/factory/proposals`
- `GET /api/factory/proposals/:id`
- `POST /api/factory/proposals/:id/decision`
- `POST /api/factory/proposals/:id/lifecycle`
- `POST /api/factory/proposals/:id/build`
- `POST /api/factory/proposals/:id/build/cancel`
- `POST /api/factory/proposals/:id/isolated-build`
- `POST /api/factory/proposals/:id/release`
- `POST /api/factory/proposals/:id/release-approve`
- `GET /api/factory/proposals/:id/export`
- `GET|POST /api/factory/capabilities`
- `POST /api/factory/capabilities/:id/activation`
- `GET /api/factory/apps`
- `GET|POST /api/factory/action-contracts`
- `GET /api/factory/missions`
- `GET /api/factory/recovery`

`isolated-build` writes review artifacts only. `build` is the foundry sandbox gate and stays blocked when Docker/Podman are absent. Neither path executes generated code on the host.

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

```bash
npm run lint
npm run test:unit
npm run build
py -3 -m compileall -q ayat_runtime
set PYTHONPATH=ayat_runtime
py -3 -m unittest discover -s ayat_runtime/tests -v
```

## Prompt 9 acceptance mapping (12 Dec 2026 consolidated plan)

| Acceptance check | Status |
|---|---|
| Proposal UI reads real factory APIs | IMPLEMENTED — Factory Studio screens; no SAMPLE records |
| Isolated build cannot read/write host by default | IMPLEMENTED policy — host execution refused; sandbox required |
| SBOM, license/security scans and tests stored | PARTIAL — metadata SBOM/licence/secret/permission steps persist; vuln/unit/integration/runtime blocked without sandbox |
| Separate build approval and release approval | IMPLEMENTED — `approve_for_isolated_build` vs `release-approve` / activate |
| Execution disabled until explicit release gate | IMPLEMENTED — `executionAllowed` remains false |
| Evidence artifact helper | IMPLEMENTED — `/isolated-build` writes `proposal.json`, `manifest.json`, `sbom.json`, `security_scan.json`, and `PREVIEW.md` without executing code |

## Known limitations (honest)

1. When Docker/Podman are absent, or the binary is present but the engine does not answer `info`, builds are **blocked** (`blocked_sandbox_unavailable` / `blocked_sandbox_daemon_unreachable`), not faked. Host execution of generated code is refused.
2. Even with a sandbox binary present, this slice only reserves a workspace and runs metadata quality gates; a full containerized codegen runner is not yet enabled.
3. Preview URLs / generated source file trees remain empty until the sandbox runner lands.
4. Capability manifests are not auto-linked into `ToolRegistry` as live tools.
5. Vulnerability scanning, unit/integration/runtime smoke steps stay blocked without sandbox.
6. Spoken language contract remains Hinglish + Urdu only.
7. This PR implements consolidated-plan **Prompt 9** only. P0 items (PR #14/#18/#19 reconcile, Windows voice hardware) remain separate open work.

## Architectural constraints

AYAT’s Python runtime remains the single authority for memory, brain, tools, permissions and execution. Studio is the control surface. Keep this feature modular; do not introduce a competing AI brain, paid mandatory dependency, or second database.
