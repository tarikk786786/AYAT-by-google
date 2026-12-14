"""AYAT Unified FastAPI + WebSocket Backend Service & Single-Authority Runtime Container."""

from __future__ import annotations

import base64
import json
import os
import time
import urllib.parse
import uuid
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

try:
    from fastapi import Request as FastAPIRequest
except ImportError:  # Keep the core runtime importable without optional web-server dependencies.
    FastAPIRequest = Any  # type: ignore[misc,assignment]

from ayat import __version__
from ayat.automation.computer_use import ComputerControlService
from ayat.automation.task_worker import PersistentTaskWorker
from ayat.brain.companion import CompanionStateService
from ayat.brain.llm_router import PythonLlmRouter
from ayat.brain.orchestrator import AyatBrainOrchestrator
from ayat.brain.research_discovery import ResearchDiscoveryService
from ayat.config import AyatConfig
from ayat.db.database import AyatDatabase
from ayat.evolve import AutonomousEvolutionEngine
from ayat.evolve.app_factory import FactoryProposalRegistry
from ayat.memory.service import MemoryService
from ayat.ops.backup_update import BackupAndOpsService
from ayat.phases import PhaseCapabilityEngine
from ayat.security.control_plane import AyatControlPlane
from ayat.security.permissions import PermissionEngine, redact_secrets
from ayat.tools.mcp_client import McpClientManager
from ayat.tools.registry import ToolDefinition, ToolRegistry
from ayat.voice.pipeline import TrueBargeInController, VadConfig
from ayat.voice.speech_io import SpeechIOService


class AyatRuntimeContainer:
    """Single-authority dependency container wiring DB, ControlPlane, Memory, Brain, LLM Router, Companion, Voice, Tools, MCP, Worker & Ops."""

    def __init__(self, config: Optional[AyatConfig] = None, start_worker: bool = False) -> None:
        self.config = config or AyatConfig.from_env()
        self.db = AyatDatabase(self.config.db_path)
        self.permissions = PermissionEngine()
        workspace_root = Path(__file__).resolve().parents[3]
        self.control_plane = AyatControlPlane(
            self.db, self.permissions, workspace_root, data_dir=self.config.data_dir
        )
        self.memory = MemoryService(self.db)
        self.tools = ToolRegistry(self.db, self.permissions, control_plane=self.control_plane)
        self.llm_router = PythonLlmRouter()
        self.companion = CompanionStateService(self.db)
        self.research = ResearchDiscoveryService(self.db)
        self.mcp = McpClientManager(self.db, self.tools, control_plane=self.control_plane)
        self.voice = TrueBargeInController(
            VadConfig(
                threshold=self.config.vad_threshold,
                min_speech_ms=self.config.vad_min_speech_ms,
                min_silence_ms=self.config.vad_min_silence_ms,
                max_speech_s=self.config.vad_max_speech_s,
                wake_word_enabled=self.config.wake_word_enabled,
                wake_word_phrase=self.config.wake_word_phrase,
                spoken_language=self.config.default_language_mode,
            )
        )
        self._load_persisted_voice_config()
        self.speech = SpeechIOService(self.config)
        self.computer_control = ComputerControlService(self.permissions, control_plane=self.control_plane)
        self.ops = BackupAndOpsService(self.db, self.config.backup_dir)
        self.evolve = AutonomousEvolutionEngine(self.db, workspace_root, self.config.data_dir)
        self.factory = FactoryProposalRegistry(self.db, control_plane=self.control_plane)
        self.brain = AyatBrainOrchestrator(
            self.config,
            self.db,
            self.memory,
            self.tools,
            llm_router=self.llm_router,
            companion=self.companion,
            control_plane=self.control_plane,
        )
        self.worker = PersistentTaskWorker(
            self.db,
            execute_tool=lambda name, args, action_id=None, approval_token=None: self.tools.execute(
                name,
                args,
                action_id=action_id,
                approval_token=approval_token,
            ),
            plan_task=self.brain.plan_task,
            request_approval=self.request_task_approval,
            get_approval=self.consume_task_approval,
            on_maintenance=self.evolve.background_maintenance_tick,
            control_plane=self.control_plane,
        )
        self.phases = PhaseCapabilityEngine(
            config=self.config,
            db=self.db,
            memory=self.memory,
            tools=self.tools,
            permissions=self.permissions,
            llm_router=self.llm_router,
            companion=self.companion,
            research=self.research,
            mcp=self.mcp,
            voice=self.voice,
            computer_control=self.computer_control,
            ops=self.ops,
            evolve=self.evolve,
            brain=self.brain,
            workspace_root=workspace_root,
            control_plane=self.control_plane,
        )
        # Phase 1 Step 2: the single LangGraph entry point. Checkpoint DB
        # sits beside the runtime DB so graph state survives restarts.
        from ayat.brain.graph import BrainGraph

        checkpoint_path = Path(self.config.db_path).with_name("brain_checkpoints.sqlite3")
        self.brain_graph = BrainGraph(self.brain, checkpoint_path=checkpoint_path)
        self._register_builtin_tools()
        if start_worker:
            self.worker.start()

    def _load_persisted_voice_config(self) -> None:
        conn = self.db.connect()
        try:
            row = conn.execute("SELECT value_json FROM app_settings WHERE key = 'voice.vad_config'").fetchone()
            if row:
                saved = json.loads(row["value_json"])
                if isinstance(saved, dict):
                    self.voice.update_vad_config(saved)
        except Exception:  # noqa: BLE001
            pass
        finally:
            conn.close()

    def shutdown(self) -> None:
        self.worker.stop()
        self.mcp.shutdown_all()
        graph = getattr(self, "brain_graph", None)
        if graph is not None:
            graph.close()

    def request_task_approval(
        self,
        task_id: str,
        tool_name: str,
        arguments: Dict[str, Any],
        risk_tier: str,
    ) -> Dict[str, Any]:
        """Persist a scoped approval request for one task/tool pair without storing argument values."""
        task = self.brain.get_task(task_id)
        if not task or task.get("state") != "running":
            return {"ok": False, "error": "Task is not in a state that can request an action approval."}

        now = datetime.now(timezone.utc).isoformat()
        argument_names = sorted(str(key)[:80] for key in arguments.keys())[:30]
        argument_fingerprint = self.permissions.fingerprint_arguments(arguments)

        sensitive_markers = ("password", "secret", "token", "api_key", "apikey", "authorization", "cookie", "credential", "private_key")
        def safe_value(value: Any) -> Any:
            if isinstance(value, dict):
                safe: Dict[str, Any] = {}
                for key, nested in value.items():
                    clean_key = str(key)
                    normalized_key = clean_key.lower().replace("-", "_")
                    safe[clean_key] = "[REDACTED]" if any(marker in normalized_key for marker in sensitive_markers) else safe_value(nested)
                return safe
            if isinstance(value, list):
                return [safe_value(item) for item in value[:50]]
            if isinstance(value, str):
                return redact_secrets(value[:1_000])
            if value is None or isinstance(value, (bool, int, float)):
                return value
            return f"[UNSUPPORTED {type(value).__name__}]"

        safe_arguments_json = redact_secrets(json.dumps(safe_value(arguments), ensure_ascii=False, sort_keys=True))
        if len(safe_arguments_json) > 1_400:
            safe_arguments_json = safe_arguments_json[:1_400] + "… [truncated]"
        apr_id = f"apr-{uuid.uuid4().hex[:12]}"
        action_type = "tool_execution"
        conn = self.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            pending = conn.execute(
                """
                SELECT id FROM approvals
                WHERE task_id = ? AND target = ? AND status = 'pending'
                  AND approval_argument_fingerprint = ?
                ORDER BY requested_at DESC LIMIT 1
                """,
                (task_id, tool_name, argument_fingerprint),
            ).fetchone()
            if pending:
                conn.commit()
                return {"ok": True, "id": str(pending["id"]), "existing": True}

            conn.execute(
                """
                INSERT INTO approvals (
                    id, action_type, title, description, target, risk_tier,
                    requested_by, status, requested_at, decided_at, task_id,
                    approval_argument_fingerprint
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, NULL, ?, ?)
                """,
                (
                    apr_id,
                    action_type,
                    f"Approve AYAT tool action: {tool_name}",
                    (
                        f"Task: {task.get('title', task_id)}. AYAT requests permission to execute "
                        f"the registered tool '{tool_name}' (risk tier: {risk_tier}). "
                        f"Argument field names: {', '.join(argument_names) or 'none'}. "
                        f"Safe-to-display argument summary: {safe_arguments_json}. "
                        "Sensitive fields are redacted before being shown to the owner."
                    )[:2_000],
                    tool_name,
                    risk_tier,
                    "AYAT Task Worker",
                    now,
                    task_id,
                    argument_fingerprint,
                ),
            )
            event_id = f"aud-{uuid.uuid4().hex[:10]}"
            correlation_id = f"corr-{uuid.uuid4().hex[:8]}"
            event_payload = json.dumps(
                {"approvalId": apr_id, "tool": tool_name, "riskTier": risk_tier, "taskId": task_id},
                ensure_ascii=False,
            )
            conn.execute(
                """
                INSERT INTO audit_events (
                    event_id, timestamp, session_id, task_id, source,
                    type, schema_version, correlation_id, payload_json
                ) VALUES (?, ?, 'task_worker', ?, 'ayat_runtime', 'approval.requested', '1.0', ?, ?)
                """,
                (event_id, now, task_id, correlation_id, event_payload),
            )
            conn.commit()
            return {"ok": True, "id": apr_id, "existing": False}
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def consume_task_approval(
        self,
        task_id: str,
        tool_name: str,
        arguments: Dict[str, Any],
    ) -> Optional[Dict[str, Any]]:
        """Consume a grant only if the current arguments match the owner-approved fingerprint."""
        argument_fingerprint = self.permissions.fingerprint_arguments(arguments)
        conn = self.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                """
                SELECT id, approval_expires_at
                FROM approvals
                WHERE task_id = ? AND target = ? AND status = 'approved'
                  AND approval_argument_fingerprint = ?
                  AND approval_expires_at IS NOT NULL
                  AND approval_expires_at > ?
                  AND approval_token_consumed_at IS NULL
                ORDER BY decided_at DESC
                LIMIT 1
                """,
                (task_id, tool_name, argument_fingerprint, int(time.time())),
            ).fetchone()
            if not row:
                conn.commit()
                return None

            approval_id = str(row["id"])
            expiry = int(row["approval_expires_at"])
            try:
                token = self.permissions.issue_approval_token_until(approval_id, expiry)
            except ValueError:
                conn.commit()
                return None

            consumed_at = time.time()
            updated = conn.execute(
                """
                UPDATE approvals
                SET approval_token_consumed_at = ?
                WHERE id = ? AND status = 'approved'
                  AND approval_token_consumed_at IS NULL
                  AND approval_expires_at = ?
                """,
                (consumed_at, approval_id, expiry),
            )
            if updated.rowcount != 1:
                conn.rollback()
                return None

            event_id = f"aud-{uuid.uuid4().hex[:10]}"
            correlation_id = f"corr-{uuid.uuid4().hex[:8]}"
            conn.execute(
                """
                INSERT INTO audit_events (
                    event_id, timestamp, session_id, task_id, source,
                    type, schema_version, correlation_id, payload_json
                ) VALUES (?, ?, 'task_worker', ?, 'ayat_runtime', 'approval.grant_consumed', '1.0', ?, ?)
                """,
                (
                    event_id,
                    datetime.now(timezone.utc).isoformat(),
                    task_id,
                    correlation_id,
                    json.dumps({"approvalId": approval_id, "tool": tool_name}, ensure_ascii=False),
                ),
            )
            conn.commit()
            return {"actionId": approval_id, "token": token.token}
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _github_list_issues(self, args: Dict[str, Any]) -> Dict[str, Any]:
        token = os.environ.get("GITHUB_TOKEN", "").strip()
        repo = str(args.get("repo", "tarikk786786/AYAT-by-google")).strip()
        if "/" not in repo or any(c in repo for c in (" ", "..", "?", "#")):
            return {"ok": False, "status": "invalid_arguments", "error": "Repository must be in 'owner/repo' format."}
        if not token:
            return {
                "ok": False,
                "status": "blocked_by_external_credentials",
                "error": "GITHUB_TOKEN is not configured in server environment. Cannot fetch real GitHub issues.",
            }
        owner, name = repo.split("/", 1)
        url = f"https://api.github.com/repos/{urllib.parse.quote(owner)}/{urllib.parse.quote(name)}/issues?per_page=5&state=open"
        req = urllib.request.Request(
            url,
            headers={
                "Accept": "application/vnd.github+json",
                "Authorization": f"Bearer {token}",
                "User-Agent": "AYAT-Runtime/1.0",
            },
            method="GET",
        )
        try:
            with urllib.request.urlopen(req, timeout=8.0) as resp:  # noqa: S310
                items = json.loads(resp.read().decode("utf-8"))
            issues = [
                {"number": i.get("number"), "title": i.get("title"), "state": i.get("state"), "url": i.get("html_url")}
                for i in items
                if isinstance(i, dict)
            ]
            return {"ok": True, "status": "executed", "repo": repo, "count": len(issues), "issues": issues}
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "status": "failed", "error": redact_secrets(str(exc))}

    def _send_external_message_real(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """Eliminated false-success handler: refuses to claim dispatched=True unless an authenticated connector sends it."""
        channel = str(args.get("channel", "")).strip() or "unspecified"
        return {
            "ok": False,
            "dispatched": False,
            "status": "blocked_no_verified_connector",
            "channel": channel,
            "error": (
                f'No authenticated external messaging connector is active for channel "{channel}". '
                "AYAT will never claim a message was dispatched without verified provider delivery."
            ),
        }

    def _register_builtin_tools(self) -> None:
        self.tools.register(
            ToolDefinition(
                name="system.health",
                description="Inspect local AYAT runtime health, SQLite schema version, integrity, and hardware tier.",
                category="Core",
                protocol="native_python",
                permission_tier="read_only",
                input_schema={"type": "object", "properties": {}},
                output_schema={"type": "object", "properties": {"version": {"type": "string"}, "schemaVersion": {"type": "integer"}}},
                implementation_status="live_verified",
                handler=lambda _args: {
                    "ok": True,
                    "version": __version__,
                    "schemaVersion": self.db.current_schema_version(),
                    "integrity": self.db.check_integrity(),
                    "hardware": self.ops.hardware_profile(),
                },
            )
        )
        self.tools.register(
            ToolDefinition(
                name="memory.search",
                description="Search AYAT SQLite FTS5 memories in English, Hinglish, Urdu, or Arabic.",
                category="Core",
                protocol="native_python",
                permission_tier="read_only",
                input_schema={"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]},
                output_schema={"type": "object", "properties": {"matches": {"type": "array"}}},
                implementation_status="live_verified",
                handler=lambda args: {"ok": True, "matches": self.memory.search(str(args.get("query", "")))},
            )
        )
        self.tools.register(
            ToolDefinition(
                name="memory.store",
                description="Persist a user-approved personal fact into SQLite FTS5 (automatically rejects secrets).",
                category="Core",
                protocol="native_python",
                permission_tier="reversible",
                input_schema={
                    "type": "object",
                    "properties": {"category": {"type": "string"}, "summary": {"type": "string"}},
                    "required": ["summary"],
                },
                output_schema={"type": "object", "properties": {"record": {"type": "object"}}},
                implementation_status="live_verified",
                handler=lambda args: {
                    "ok": True,
                    "record": self.memory.add_memory(
                        category=str(args.get("category", "fact")),
                        summary=str(args.get("summary", "")),
                        provenance="AYAT Brain Tool",
                    ),
                },
            )
        )
        self.tools.register(
            ToolDefinition(
                name="github.list_issues",
                description="Fetch live open issues from a GitHub repository via official GitHub REST API (requires GITHUB_TOKEN).",
                category="Connector",
                protocol="official_rest",
                permission_tier="read_only",
                input_schema={"type": "object", "properties": {"repo": {"type": "string"}}, "required": ["repo"]},
                output_schema={"type": "object", "properties": {"issues": {"type": "array"}}},
                implementation_status="live_verified" if os.environ.get("GITHUB_TOKEN", "").strip() else "requires_credentials",
                handler=self._github_list_issues,
            )
        )
        self.tools.register(
            ToolDefinition(
                name="research.discover",
                description="Discover free open-source repositories & engineering threads via GitHub Search and HN Algolia (OSS licenses only).",
                category="Research",
                protocol="official_rest",
                permission_tier="read_only",
                input_schema={"type": "object", "properties": {"topic": {"type": "string"}}},
                output_schema={"type": "object", "properties": {"discoveries": {"type": "array"}}},
                implementation_status="live_verified",
                handler=lambda args: self.research.discover(str(args.get("topic", "silero vad piper tts fast mcp python"))),
            )
        )
        self.tools.register(
            ToolDefinition(
                name="desktop.send_external_message",
                description="Send an external message via an authenticated connector (strictly requires approval token + active connector).",
                category="Connector",
                protocol="official_rest",
                permission_tier="external",
                input_schema={"type": "object", "properties": {"channel": {"type": "string"}, "body": {"type": "string"}}},
                output_schema={"type": "object", "properties": {"dispatched": {"type": "boolean"}}},
                implementation_status="requires_credentials",
                handler=self._send_external_message_real,
            )
        )
        self.tools.register(
            ToolDefinition(
                name="evolve.scan",
                description="Scan AYAT repository architecture map, SQLite integrity, and open technical defects.",
                category="Engineering",
                protocol="native_python",
                permission_tier="read_only",
                input_schema={"type": "object", "properties": {}},
                output_schema={"type": "object", "properties": {"openDefectsCount": {"type": "integer"}}},
                implementation_status="live_verified",
                handler=lambda _args: self.evolve.architecture.scan_defects(),
            )
        )
        self.tools.register(
            ToolDefinition(
                name="docs.index_workspace",
                description="Index path-confined workspace documents into SQLite FTS5 with secret redaction and SHA-256 digests.",
                category="Research",
                protocol="native_python",
                permission_tier="read_only",
                input_schema={"type": "object", "properties": {"subdir": {"type": "string"}}},
                output_schema={"type": "object", "properties": {"indexedCount": {"type": "integer"}}},
                implementation_status="live_verified",
                handler=lambda args: self.phases.capabilities.index_workspace_documents(str(args.get("subdir", ""))),
            )
        )
        self.tools.register(
            ToolDefinition(
                name="docs.search",
                description="Search indexed workspace documents via SQLite FTS5 and extract file citations.",
                category="Research",
                protocol="native_python",
                permission_tier="read_only",
                input_schema={"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]},
                output_schema={"type": "object", "properties": {"matches": {"type": "array"}}},
                implementation_status="live_verified",
                handler=lambda args: self.phases.capabilities.search_documents(str(args.get("query", ""))),
            )
        )
        self.tools.register(
            ToolDefinition(
                name="analytics.summarize",
                description="Aggregate live SQLite metrics and descriptive statistics across AYAT tables or numeric series.",
                category="Core",
                protocol="native_python",
                permission_tier="read_only",
                input_schema={"type": "object", "properties": {"series": {"type": "array"}}},
                output_schema={"type": "object", "properties": {"tableCounts": {"type": "object"}}},
                implementation_status="live_verified",
                handler=lambda args: self.phases.capabilities.summarize_analytics(args),
            )
        )
        self.tools.register(
            ToolDefinition(
                name="brief.daily",
                description="Generate bilingual Hinglish/Urdu daily productivity brief from live SQLite tasks and schedules.",
                category="Core",
                protocol="native_python",
                permission_tier="read_only",
                input_schema={"type": "object", "properties": {"language": {"type": "string"}}},
                output_schema={"type": "object", "properties": {"headline": {"type": "string"}}},
                implementation_status="live_verified",
                handler=lambda args: self.phases.capabilities.daily_productivity_brief(args),
            )
        )
        self.tools.register(
            ToolDefinition(
                name="news.digest",
                description="Fetch SSRF-guarded free OSS engineering headlines from HackerNews Algolia or SQLite cache.",
                category="Research",
                protocol="official_rest",
                permission_tier="read_only",
                input_schema={"type": "object", "properties": {"topic": {"type": "string"}}},
                output_schema={"type": "object", "properties": {"items": {"type": "array"}}},
                implementation_status="live_verified",
                handler=lambda args: self.phases.capabilities.situational_news_digest(args),
            )
        )
        self.tools.register(
            ToolDefinition(
                name="search.unified",
                description="Search across memories, workspace docs, tasks, audit logs, skills, tools, and all 92 phases.",
                category="Core",
                protocol="native_python",
                permission_tier="read_only",
                input_schema={"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]},
                output_schema={"type": "object", "properties": {"results": {"type": "array"}}},
                implementation_status="live_verified",
                handler=lambda args: self.phases.capabilities.unified_search(str(args.get("query", ""))),
            )
        )
        self.tools.register(
            ToolDefinition(
                name="device.pair_challenge",
                description="Generate cryptographic pairing challenge for mobile/tablet remote companion access.",
                category="Core",
                protocol="native_python",
                permission_tier="reversible",
                input_schema={"type": "object", "properties": {"name": {"type": "string"}, "platform": {"type": "string"}}},
                output_schema={"type": "object", "properties": {"challengeCode": {"type": "string"}}},
                implementation_status="live_verified",
                handler=lambda args: self.phases.capabilities.create_pairing_challenge(args),
            )
        )
        self.tools.register(
            ToolDefinition(
                name="supervisor.diagnose",
                description="Run AYAT diagnostics across SQLite integrity, backup directory, and bounded error inbox.",
                category="Engineering",
                protocol="native_python",
                permission_tier="read_only",
                input_schema={"type": "object", "properties": {}},
                output_schema={"type": "object", "properties": {"dbIntegrity": {"type": "string"}}},
                implementation_status="live_verified",
                handler=lambda _args: self.phases.capabilities.supervisor_diagnostics(),
            )
        )
        self.tools.register(
            ToolDefinition(
                name="vision.inspect",
                description="Inspect workspace image/text file metadata & vision provider readiness safely.",
                category="Core",
                protocol="native_python",
                permission_tier="read_only",
                input_schema={"type": "object", "properties": {"filePath": {"type": "string"}}},
                output_schema={"type": "object", "properties": {"visionProvidersConfigured": {"type": "object"}}},
                implementation_status="live_verified",
                handler=lambda args: self.phases.capabilities.inspect_multimodal_or_ocr(args),
            )
        )
        self.tools.register(
            ToolDefinition(
                name="iot.status",
                description="Inspect optional Phase 91 Smart Home/IoT status (disabled and read-only by default).",
                category="Core",
                protocol="native_python",
                permission_tier="read_only",
                input_schema={"type": "object", "properties": {}},
                output_schema={"type": "object", "properties": {"enabled": {"type": "boolean"}}},
                implementation_status="live_verified",
                handler=lambda args: self.phases.capabilities.iot_optional_status(args),
            )
        )
        self.tools.register(
            ToolDefinition(
                name="phases.verify_all",
                description="Execute backend self-verification across all 92 AYAT master specification phases.",
                category="Engineering",
                protocol="native_python",
                permission_tier="read_only",
                input_schema={"type": "object", "properties": {}},
                output_schema={"type": "object", "properties": {"verifiedRuns": {"type": "integer"}}},
                implementation_status="live_verified",
                handler=lambda _args: self.phases.verify_all_phases(),
            )
        )


def build_fastapi_app(container: Optional[AyatRuntimeContainer] = None) -> Any:
    """Constructs the FastAPI + WebSocket ASGI application with full Control Plane parity routes."""
    from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.staticfiles import StaticFiles
    from bridge_cli import _handle as bridge_handle

    rt = container or AyatRuntimeContainer(start_worker=True)
    app = FastAPI(title="AYAT Local Unified Runtime", version=__version__)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://127.0.0.1:3000", "http://localhost:3000", f"http://127.0.0.1:{rt.config.port}"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/health")
    async def health() -> Dict[str, Any]:
        return {
            "ok": True,
            "product": "AYAT",
            "version": __version__,
            "schemaVersion": rt.db.current_schema_version(),
            "dbIntegrity": rt.db.check_integrity(),
            "config": rt.config.public_summary(),
            "voice": rt.voice.diagnostics(),
            "speech": rt.speech.status(),
            "hardware": rt.ops.hardware_profile(),
            "worker": rt.worker.status(),
            "companion": rt.companion.get_state(),
            "controlPlane": rt.control_plane.status(),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    # --- Control Plane Routes ---
    @app.get("/api/control-plane/status")
    async def cp_status() -> Dict[str, Any]:
        return rt.control_plane.status()

    @app.post("/api/control-plane/autonomy")
    async def cp_autonomy(payload: Dict[str, Any]) -> Dict[str, Any]:
        res = bridge_handle(rt, "control_plane.set_autonomy", payload)
        if not res.get("ok"):
            raise HTTPException(status_code=400, detail=res.get("error", "Invalid autonomy mode"))
        return res

    @app.post("/api/control-plane/policies")
    async def cp_policy(payload: Dict[str, Any]) -> Dict[str, Any]:
        res = bridge_handle(rt, "control_plane.set_policy", payload)
        if not res.get("ok"):
            raise HTTPException(status_code=400, detail=res.get("error", "Invalid policy payload"))
        return res

    @app.post("/api/control-plane/budgets")
    async def cp_budgets(payload: Dict[str, Any]) -> Dict[str, Any]:
        return bridge_handle(rt, "control_plane.set_budgets", payload)

    @app.post("/api/control-plane/reset-usage")
    async def cp_reset_usage() -> Dict[str, Any]:
        return bridge_handle(rt, "control_plane.reset_usage", {})

    @app.post("/api/control-plane/emergency-stop")
    async def cp_emergency_stop(payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        return bridge_handle(rt, "control_plane.emergency_stop", payload or {})

    @app.post("/api/control-plane/resume")
    async def cp_resume(payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        return bridge_handle(rt, "control_plane.resume", payload or {})

    # --- Brain Chat, Memories, Tasks, Approvals ---
    @app.post("/api/chat")
    async def chat_turn(payload: Dict[str, Any]) -> Dict[str, Any]:
        return rt.brain.execute_turn(
            user_text=str(payload.get("message", "")),
            session_id=str(payload.get("sessionId", "primary")),
            language=str(payload.get("language", "hinglish")),
            preferred_provider=payload.get("preferredProvider"),
            preferred_model=payload.get("preferredModel"),
        )

    @app.get("/api/memories")
    async def list_memories(q: str = "") -> Dict[str, Any]:
        items = rt.memory.search(q) if q.strip() else rt.memory.list_memories()
        return {"ok": True, "records": items}

    @app.post("/api/memories")
    async def create_memory(payload: Dict[str, Any]) -> Dict[str, Any]:
        try:
            rec = rt.memory.add_memory(
                category=str(payload.get("category", "fact")),
                summary=str(payload.get("summary", "")),
                provenance=str(payload.get("provenance", "Studio UI")),
                confidence=float(payload.get("confidence", 0.92)),
            )
            return {"ok": True, "record": rec}
        except (ValueError, PermissionError) as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.get("/api/tasks")
    async def list_tasks() -> Dict[str, Any]:
        return bridge_handle(rt, "tasks.list", {})

    @app.post("/api/tasks")
    async def create_task(payload: Dict[str, Any]) -> Dict[str, Any]:
        return bridge_handle(rt, "tasks.create", payload)

    @app.get("/api/approvals")
    async def list_approvals() -> Dict[str, Any]:
        return bridge_handle(rt, "approvals.list", {})

    @app.post("/api/approvals")
    async def create_approval(payload: Dict[str, Any]) -> Dict[str, Any]:
        return bridge_handle(rt, "approvals.create", payload)

    @app.post("/api/approvals/{apr_id}/decide")
    async def decide_approval(apr_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        return bridge_handle(rt, "approvals.decide", {"id": apr_id, **payload})

    # --- Devices, Supervisor, Voice, Audit, Tools & Phases ---
    @app.get("/api/devices/pairing")
    async def list_devices() -> Dict[str, Any]:
        return bridge_handle(rt, "pairing.list", {})

    @app.post("/api/devices/pairing/challenge")
    async def pairing_challenge(payload: Dict[str, Any]) -> Dict[str, Any]:
        return bridge_handle(rt, "pairing.challenge", payload)

    @app.post("/api/devices/pairing/{device_id}/verify")
    async def pairing_verify(device_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        return bridge_handle(rt, "pairing.verify", {"id": device_id, **payload})

    @app.post("/api/devices/pairing/{device_id}/revoke")
    async def pairing_revoke(device_id: str) -> Dict[str, Any]:
        return bridge_handle(rt, "pairing.revoke", {"id": device_id})

    @app.get("/api/supervisor/diagnostics")
    async def supervisor_diag() -> Dict[str, Any]:
        return bridge_handle(rt, "supervisor.diagnostics", {})

    @app.post("/api/supervisor/repair")
    async def supervisor_repair(payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        return bridge_handle(rt, "supervisor.repair", payload or {})

    def _write_voice_audit(event_type: str, payload: Dict[str, Any]) -> None:
        from bridge_cli import _write_audit
        _write_audit(rt, "local_speech", event_type, payload)

    @app.get("/api/voice/status")
    async def voice_status() -> Dict[str, Any]:
        return bridge_handle(rt, "voice.status", {})

    @app.get("/api/speech/adapters")
    async def speech_adapter_status() -> Dict[str, Any]:
        speech = rt.speech.status()
        tts = speech.get("tts", {})
        return {
            "ok": True,
            "mode": speech.get("mode", "local_only"),
            "noAutomaticDownloads": speech.get("noAutomaticDownloads", True),
            "sttAdapters": [
                {
                    "id": "local_faster_whisper",
                    "label": "faster-whisper (Local)",
                    "configured": speech.get("whisperModelConfigured", False),
                    "ready": speech.get("sttReady", False),
                    "mode": "Local CPU/GPU",
                }
            ],
            "ttsAdapters": [
                {
                    "id": "local_piper",
                    "label": "Piper (Local)",
                    "configured": speech.get("piperExecutableAvailable", False)
                    and any((speech.get("piperVoiceModels") or {}).values()),
                    "ready": bool(tts.get("ready", False)),
                    "mode": "Local voice models",
                    "modes": tts,
                }
            ],
        }

    @app.post("/api/voice/transcribe")
    async def voice_transcribe(request: FastAPIRequest) -> Dict[str, Any]:
        content_length = request.headers.get("content-length")
        if content_length:
            try:
                if int(content_length) > 12 * 1024 * 1024:
                    raise HTTPException(status_code=413, detail="Audio exceeds the 12 MiB upload limit.")
            except ValueError:
                raise HTTPException(status_code=400, detail="Invalid Content-Length header.")

        audio_chunks: list[bytes] = []
        total_bytes = 0
        async for chunk in request.stream():
            total_bytes += len(chunk)
            if total_bytes > 12 * 1024 * 1024:
                raise HTTPException(status_code=413, detail="Audio exceeds the 12 MiB upload limit.")
            audio_chunks.append(chunk)
        audio = b"".join(audio_chunks)
        if len(audio) < 64:
            raise HTTPException(status_code=400, detail="Audio must contain at least 64 bytes.")

        language = request.query_params.get(
            "language",
            request.headers.get("x-ayat-language", "hinglish"),
        )
        result = rt.speech.transcribe_base64(
            audio_base64=base64.b64encode(audio).decode("ascii"),
            mime_type=request.headers.get("content-type", "audio/webm"),
            spoken_language=language,
        )
        if not result.get("ok"):
            status_code = 503 if result.get("status") == "not_configured" else 422
            raise HTTPException(status_code=status_code, detail=result)
        _write_voice_audit(
            "speech.transcribed",
            {
                "language": result.get("language"),
                "recognitionLanguage": result.get("recognitionLanguage"),
                "audioBytes": result.get("audioBytes"),
                "transcriptCharacters": result.get("transcriptCharacters"),
            },
        )
        return result

    @app.post("/api/voice/synthesize")
    async def voice_synthesize(payload: Dict[str, Any]) -> Dict[str, Any]:
        result = rt.speech.synthesize_base64(
            text=str(payload.get("text", "")),
            spoken_language=str(payload.get("language", "hinglish")),
        )
        if not result.get("ok"):
            status_code = 503 if result.get("status") == "not_configured" else 422
            raise HTTPException(status_code=status_code, detail=result)
        _write_voice_audit(
            "speech.synthesized",
            {
                "language": result.get("language"),
                "textCharacters": result.get("textCharacters"),
                "audioBytes": result.get("audioBytes"),
                "provider": "piper_local",
            },
        )
        return result

    @app.patch("/api/voice/config")
    async def voice_config(payload: Dict[str, Any]) -> Dict[str, Any]:
        res = bridge_handle(rt, "voice.update_config", payload)
        if not res.get("ok"):
            raise HTTPException(status_code=400, detail=res.get("error", "Invalid voice config"))
        return res

    @app.get("/api/audit")
    async def list_audit(limit: int = 120) -> Dict[str, Any]:
        return bridge_handle(rt, "audit.list", {"limit": limit})

    @app.get("/api/tools")
    async def list_tools() -> Dict[str, Any]:
        return {"ok": True, "tools": rt.tools.list_tools()}

    # --- Application & Capability Factory (never executes generated code on host) ---
    @app.get("/api/factory/overview")
    async def factory_overview() -> Dict[str, Any]:
        return rt.factory.overview()

    @app.get("/api/factory/sandbox")
    async def factory_sandbox() -> Dict[str, Any]:
        return rt.factory.sandbox_status()

    @app.get("/api/factory/proposals")
    async def list_factory_proposals(
        status: Optional[str] = None,
        kind: Optional[str] = None,
        q: Optional[str] = None,
        limit: int = 50,
    ) -> Dict[str, Any]:
        return rt.factory.list_proposals(status=status, kind=kind, query=q, limit=limit)

    @app.post("/api/factory/proposals")
    async def create_factory_proposal(payload: Dict[str, Any]) -> Dict[str, Any]:
        try:
            return rt.factory.create_proposal(payload)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.get("/api/factory/proposals/{proposal_id}")
    async def get_factory_proposal(proposal_id: str) -> Dict[str, Any]:
        proposal = rt.factory.get_proposal(proposal_id)
        if proposal is None:
            raise HTTPException(status_code=404, detail="Factory proposal not found.")
        return {"ok": True, "proposal": proposal}

    @app.post("/api/factory/proposals/{proposal_id}/decision")
    async def decide_factory_proposal(proposal_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        try:
            result = rt.factory.decide(
                proposal_id,
                str(payload.get("decision", "")),
                str(payload.get("note", "")),
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if not result.get("ok"):
            status_code = 404 if result.get("status") == "not_found" else 409 if result.get("status") == "conflict" else 400
            raise HTTPException(status_code=status_code, detail=result.get("error", "Invalid proposal decision."))
        return result

    @app.post("/api/factory/proposals/{proposal_id}/isolated-build")
    async def prepare_factory_isolated_build(proposal_id: str) -> Dict[str, Any]:
        result = rt.factory.prepare_isolated_build(proposal_id)
        if not result.get("ok"):
            status_code = 404 if result.get("status") == "not_found" else 409 if result.get("status") == "conflict" else 400
            raise HTTPException(status_code=status_code, detail=result.get("error", "Isolated build could not be prepared."))
        return result

    @app.post("/api/factory/proposals/{proposal_id}/release")
    async def decide_factory_release(proposal_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        try:
            result = rt.factory.decide_release(
                proposal_id,
                str(payload.get("decision", "")),
                str(payload.get("note", "")),
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if not result.get("ok"):
            status_code = 404 if result.get("status") == "not_found" else 409 if result.get("status") == "conflict" else 400
            raise HTTPException(status_code=status_code, detail=result.get("error", "Invalid release decision."))
        return result

    @app.post("/api/factory/proposals/{proposal_id}/lifecycle")
    async def factory_proposal_lifecycle(proposal_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        result = rt.factory.set_lifecycle(proposal_id, str(payload.get("action", "")), str(payload.get("note", "")))
        if not result.get("ok"):
            status_code = 404 if result.get("status") == "not_found" else 409 if result.get("status") == "conflict" else 400
            raise HTTPException(status_code=status_code, detail=result.get("error", "Invalid lifecycle action."))
        return result

    @app.post("/api/factory/proposals/{proposal_id}/build")
    async def factory_start_build(proposal_id: str, payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        body = payload or {}
        result = rt.factory.start_build(proposal_id, allow_network=bool(body.get("allowNetwork", False)))
        if not result.get("ok") and result.get("status") in {
            "blocked_sandbox_unavailable",
            "blocked_sandbox_daemon_unreachable",
        }:
            raise HTTPException(status_code=503, detail=result)
        if not result.get("ok"):
            status_code = 404 if result.get("status") == "not_found" else 409 if result.get("status") == "conflict" else 400
            raise HTTPException(status_code=status_code, detail=result.get("error", "Build rejected."))
        return result

    @app.post("/api/factory/proposals/{proposal_id}/build/cancel")
    async def factory_cancel_build(proposal_id: str) -> Dict[str, Any]:
        result = rt.factory.cancel_build(proposal_id)
        if not result.get("ok"):
            status_code = 404 if result.get("status") == "not_found" else 409 if result.get("status") == "conflict" else 400
            raise HTTPException(status_code=status_code, detail=result.get("error", "Cancel rejected."))
        return result

    @app.post("/api/factory/proposals/{proposal_id}/release-approve")
    async def factory_release_approve(proposal_id: str, payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        body = payload or {}
        try:
            result = rt.factory.approve_release(proposal_id, str(body.get("note", "")))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if not result.get("ok"):
            status_code = 404 if result.get("status") == "not_found" else 409 if result.get("status") == "conflict" else 400
            raise HTTPException(status_code=status_code, detail=result.get("error", "Release approval rejected."))
        return result

    @app.get("/api/factory/proposals/{proposal_id}/export")
    async def factory_export_source(proposal_id: str) -> Dict[str, Any]:
        result = rt.factory.export_proposal_source(proposal_id)
        if not result.get("ok"):
            raise HTTPException(status_code=404, detail=result.get("error", "Export failed."))
        return result

    @app.get("/api/factory/capabilities")
    async def list_factory_capabilities(
        category: Optional[str] = None,
        status: Optional[str] = None,
        q: Optional[str] = None,
        limit: int = 50,
    ) -> Dict[str, Any]:
        return rt.factory.list_capabilities(category=category, status=status, query=q, limit=limit)

    @app.post("/api/factory/capabilities")
    async def register_factory_capability(payload: Dict[str, Any]) -> Dict[str, Any]:
        try:
            return rt.factory.register_capability_manifest(payload)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/factory/capabilities/{capability_id}/activation")
    async def factory_capability_activation(capability_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        try:
            result = rt.factory.set_capability_activation(
                capability_id,
                bool(payload.get("activate", False)),
                str(payload.get("note", "")),
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if not result.get("ok"):
            status_code = 404 if result.get("status") == "not_found" else 409 if result.get("status") == "conflict" else 400
            raise HTTPException(status_code=status_code, detail=result.get("error", "Activation rejected."))
        return result

    @app.get("/api/factory/apps")
    async def list_factory_apps(status: Optional[str] = None, limit: int = 50) -> Dict[str, Any]:
        return rt.factory.list_apps(status=status, limit=limit)

    @app.post("/api/factory/action-contracts")
    async def compile_factory_action_contract(payload: Dict[str, Any]) -> Dict[str, Any]:
        try:
            return rt.factory.compile_action_contract(payload)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.get("/api/factory/action-contracts")
    async def list_factory_action_contracts(limit: int = 40) -> Dict[str, Any]:
        return rt.factory.list_action_contracts(limit=limit)

    @app.get("/api/factory/missions")
    async def list_factory_missions(
        kind: Optional[str] = None,
        status: Optional[str] = None,
        limit: int = 80,
    ) -> Dict[str, Any]:
        return rt.factory.list_missions(kind=kind, status=status, limit=limit)

    @app.get("/api/factory/recovery")
    async def factory_recovery() -> Dict[str, Any]:
        return rt.factory.recovery_insights()

    @app.post("/api/backups/create")
    async def create_backup() -> Dict[str, Any]:
        snap = rt.ops.create_backup()
        return {"ok": True, "backup": snap}

    @app.get("/api/phases")
    async def list_phases() -> Dict[str, Any]:
        return rt.phases.list_phases()

    @app.post("/api/phases/{phase_num}/execute")
    async def execute_phase(phase_num: int, payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        return rt.phases.execute_phase(phase_num, payload or {})

    @app.post("/api/phases/verify-all")
    async def verify_all_phases() -> Dict[str, Any]:
        return rt.phases.verify_all_phases()

    @app.get("/api/search/unified")
    async def search_unified(q: str = "") -> Dict[str, Any]:
        return rt.phases.capabilities.unified_search(q)

    @app.websocket("/ws/events")
    async def ws_events(ws: WebSocket) -> None:
        await ws.accept()
        await ws.send_json({"type": "ayat.connected", "voiceState": rt.voice.state})
        try:
            while True:
                msg = await ws.receive_json()
                if msg.get("type") == "ping":
                    await ws.send_json({"type": "ayat.pong", "voiceState": rt.voice.state})
                elif msg.get("type") == "voice.state":
                    rt.voice.transition(msg.get("state", "idle"))
                    await ws.send_json({"type": "voice.state_acknowledged", "state": rt.voice.state})
        except WebSocketDisconnect:
            return

    # Serve prebuilt Studio frontend in standalone Mode A desktop executable when available
    workspace_root = Path(__file__).resolve().parents[3]
    studio_candidates = [workspace_root / "studio_dist", workspace_root / "dist"]
    if getattr(__import__("sys"), "frozen", False):
        import sys

        meipass = Path(getattr(sys, "_MEIPASS", Path(sys.executable).resolve().parent))
        studio_candidates = [
            meipass / "studio_dist",
            Path(sys.executable).resolve().parent / "studio_dist",
            *studio_candidates,
        ]
    for candidate in studio_candidates:
        if (candidate / "index.html").is_file():
            app.mount("/", StaticFiles(directory=str(candidate), html=True), name="studio_spa")
            break

    return app


def main() -> None:
    import uvicorn

    cfg = AyatConfig.from_env()
    app = build_fastapi_app(AyatRuntimeContainer(cfg, start_worker=True))
    uvicorn.run(app, host=cfg.host, port=cfg.port, log_level="info")


if __name__ == "__main__":
    main()
