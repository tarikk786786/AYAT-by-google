"""AYAT Unified FastAPI + WebSocket Backend Service (Runs locally on Windows/Linux at 127.0.0.1:8000)."""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from ayat import __version__
from ayat.automation.computer_use import ComputerControlService
from ayat.brain.orchestrator import AyatBrainOrchestrator
from ayat.config import AyatConfig
from ayat.db.database import AyatDatabase
from ayat.memory.service import MemoryService
from ayat.ops.backup_update import BackupAndOpsService
from ayat.security.permissions import PermissionEngine
from ayat.tools.registry import ToolDefinition, ToolRegistry
from ayat.voice.pipeline import TrueBargeInController, VadConfig


class AyatRuntimeContainer:
    """Single-authority dependency container wiring DB, Memory, Brain, Voice, Tools & Ops."""

    def __init__(self, config: Optional[AyatConfig] = None) -> None:
        self.config = config or AyatConfig.from_env()
        self.db = AyatDatabase(self.config.db_path)
        self.permissions = PermissionEngine()
        self.memory = MemoryService(self.db)
        self.tools = ToolRegistry(self.db, self.permissions)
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
        self.brain = AyatBrainOrchestrator(self.config, self.db, self.memory, self.tools)
        self._register_builtin_tools()

    def _register_builtin_tools(self) -> None:
        self.tools.register(
            ToolDefinition(
                name="system.health",
                description="Inspect local AYAT runtime health, schema version, and hardware tier.",
                category="Core",
                protocol="native_python",
                permission_tier="read_only",
                input_schema={"type": "object", "properties": {}},
                handler=lambda _args: {
                    "version": __version__,
                    "schemaVersion": self.db.current_schema_version(),
                    "hardware": self.ops.hardware_profile(),
                },
            )
        )
        self.tools.register(
            ToolDefinition(
                name="memory.search",
                description="Search AYAT SQLite FTS5 memories in Hinglish, Urdu, or Arabic.",
                category="Core",
                protocol="native_python",
                permission_tier="read_only",
                input_schema={"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]},
                handler=lambda args: {"matches": self.memory.search(str(args.get("query", "")))},
            )
        )
        self.tools.register(
            ToolDefinition(
                name="desktop.send_external_message",
                description="Send an external message via an official connector (strictly requires approval token).",
                category="Connector",
                protocol="official_rest",
                permission_tier="external",
                input_schema={"type": "object", "properties": {"channel": {"type": "string"}, "body": {"type": "string"}}},
                handler=lambda args: {"dispatched": True, "channel": args.get("channel")},
            )
        )


def build_fastapi_app(container: Optional[AyatRuntimeContainer] = None) -> Any:
    """Constructs the FastAPI + WebSocket ASGI application when FastAPI is installed."""
    from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
    from fastapi.middleware.cors import CORSMiddleware

    rt = container or AyatRuntimeContainer()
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
            "config": rt.config.public_summary(),
            "voice": rt.voice.diagnostics(),
            "hardware": rt.ops.hardware_profile(),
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
    app = build_fastapi_app(AyatRuntimeContainer(cfg))
    uvicorn.run(app, host=cfg.host, port=cfg.port, log_level="info")


if __name__ == "__main__":
    main()
