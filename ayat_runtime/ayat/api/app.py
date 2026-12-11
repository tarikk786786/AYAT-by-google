"""AYAT Unified FastAPI + WebSocket Backend Service & Single-Authority Runtime Container."""

from __future__ import annotations

import json
import os
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from ayat import __version__
from ayat.automation.computer_use import ComputerControlService
from ayat.automation.task_worker import PersistentTaskWorker
from ayat.brain.companion import CompanionStateService
from ayat.brain.llm_router import PythonLlmRouter
from ayat.brain.orchestrator import AyatBrainOrchestrator
from ayat.config import AyatConfig
from ayat.db.database import AyatDatabase
from ayat.memory.service import MemoryService
from ayat.ops.backup_update import BackupAndOpsService
from ayat.security.permissions import PermissionEngine, redact_secrets
from ayat.tools.mcp_client import McpClientManager
from ayat.tools.registry import ToolDefinition, ToolRegistry
from ayat.voice.pipeline import TrueBargeInController, VadConfig


class AyatRuntimeContainer:
    """Single-authority dependency container wiring DB, Memory, Brain, LLM Router, Companion, Voice, Tools, MCP, Worker & Ops."""

    def __init__(self, config: Optional[AyatConfig] = None, start_worker: bool = False) -> None:
        self.config = config or AyatConfig.from_env()
        self.db = AyatDatabase(self.config.db_path)
        self.permissions = PermissionEngine()
        self.memory = MemoryService(self.db)
        self.tools = ToolRegistry(self.db, self.permissions)
        self.llm_router = PythonLlmRouter()
        self.companion = CompanionStateService(self.db)
        self.mcp = McpClientManager(self.db, self.tools)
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
        self.computer_control = ComputerControlService(self.permissions)
        self.ops = BackupAndOpsService(self.db, self.config.backup_dir)
        self.brain = AyatBrainOrchestrator(
            self.config,
            self.db,
            self.memory,
            self.tools,
            llm_router=self.llm_router,
            companion=self.companion,
        )
        self.worker = PersistentTaskWorker(
            self.db,
            execute_tool=lambda name, args: self.tools.execute(name, args),
        )
        self._register_builtin_tools()
        if start_worker:
            self.worker.start()

    def shutdown(self) -> None:
        self.worker.stop()
        self.mcp.shutdown_all()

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


def build_fastapi_app(container: Optional[AyatRuntimeContainer] = None) -> Any:
    """Constructs the FastAPI + WebSocket ASGI application when FastAPI is installed."""
    from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
    from fastapi.middleware.cors import CORSMiddleware

    rt = container or AyatRuntimeContainer(start_worker=True)
    app = FastAPI(title="AYAT Local Unified Runtime", version=__version__)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://127.0.0.1:3000", "http://localhost:3000"],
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
            "hardware": rt.ops.hardware_profile(),
            "worker": rt.worker.status(),
            "companion": rt.companion.get_state(),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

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

    @app.get("/api/tools")
    async def list_tools() -> Dict[str, Any]:
        return {"ok": True, "tools": rt.tools.list_tools()}

    @app.post("/api/backups/create")
    async def create_backup() -> Dict[str, Any]:
        snap = rt.ops.create_backup()
        return {"ok": True, "backup": snap}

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

    return app


def main() -> None:
    import uvicorn

    cfg = AyatConfig.from_env()
    app = build_fastapi_app(AyatRuntimeContainer(cfg, start_worker=True))
    uvicorn.run(app, host=cfg.host, port=cfg.port, log_level="info")


if __name__ == "__main__":
    main()
