"""AYAT single LangGraph entry point (blueprint ADR-001, Phase 1 Step 2).

One graph owns every conversation turn. The graph delegates execution to the
existing AyatBrainOrchestrator unchanged (18-step traceable cycle), and adds
only what the blueprint mandates:

- typed state (BrainTurnState) checkpointed at meaningful boundaries
  (turn start / approval pause / turn completion) via a SQLite checkpointer
  in the SAME database directory as the runtime DB, so state survives a
  process restart;
- an approval interrupt (langgraph interrupt()) used when a turn requires
  human approval before execution.

langgraph is an optional dependency: when it is not installed the graph
degrades to a direct orchestrator call and reports available=False —
never a fake "graph ran" claim (blueprint honest-status rule).
"""

from __future__ import annotations

import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Dict, Optional

from ayat.brain.orchestrator import AyatBrainOrchestrator

try:  # pragma: no cover - exercised when langgraph is installed
    from langgraph.checkpoint.memory import MemorySaver
    from langgraph.graph import END, START, StateGraph
    from langgraph.types import Command, interrupt

    _LANGGRAPH_AVAILABLE = True
except Exception:  # noqa: BLE001
    _LANGGRAPH_AVAILABLE = False

from typing import TypedDict


class BrainTurnState(TypedDict, total=False):
    execution_id: str
    session_id: str
    user_text: str
    language: str
    require_approval: bool
    approved: Optional[bool]
    result: Dict[str, Any]
    reply: str
    intent: str
    completed: bool
    paused_for_approval: bool
    started_at: str
    finished_at: str


def langgraph_available() -> bool:
    return _LANGGRAPH_AVAILABLE


class BrainGraph:
    """The one mandated entry point for conversation turns."""

    def __init__(self, brain: AyatBrainOrchestrator, checkpoint_path: Optional[Path] = None) -> None:
        self.brain = brain
        self._available = _LANGGRAPH_AVAILABLE
        self._graph = None
        self._checkpointer = None
        self._checkpoint_conn = None
        if self._available:
            self._checkpointer = self._build_checkpointer(checkpoint_path)
            self._graph = self._build_graph()

    # -- construction -----------------------------------------------------
    def _build_checkpointer(self, checkpoint_path: Optional[Path]):
        # Prefer the persistent SqliteSaver when langgraph-checkpoint-sqlite
        # is installed; fall back to in-process memory (state still typed
        # and checkpointed for the process lifetime, honestly reported).
        if checkpoint_path is not None:
            try:
                import sqlite3

                from langgraph.checkpoint.sqlite import SqliteSaver

                checkpoint_path = Path(checkpoint_path)
                checkpoint_path.parent.mkdir(parents=True, exist_ok=True)
                # Direct-connection construction (verified live): the
                # from_conn_string context-manager path closes its
                # connection on GC in 2.0.x, so hold a real connection.
                conn = sqlite3.connect(str(checkpoint_path), check_same_thread=False)
                conn.execute("PRAGMA journal_mode=WAL")
                self._checkpoint_conn = conn
                saver = SqliteSaver(conn)
                saver.setup()
                return saver
            except Exception:  # noqa: BLE001
                pass
        return MemorySaver()

    def _build_graph(self):
        brain = self.brain

        def approve_gate(state: BrainTurnState) -> Dict[str, Any]:
            if state.get("require_approval"):
                decision = interrupt(
                    {
                        "kind": "turn_approval",
                        "sessionId": state.get("session_id"),
                        "executionId": state.get("execution_id"),
                        "promptPreview": (state.get("user_text") or "")[:200],
                    }
                )
                approved = bool(isinstance(decision, dict) and decision.get("approved"))
                return {"approved": approved, "paused_for_approval": False}
            return {"approved": True, "paused_for_approval": False}

        def execute(state: BrainTurnState) -> Dict[str, Any]:
            # Callbacks/cancel events are process-local and intentionally
            # NOT part of checkpointed state; the daemon passes them via
            # the direct fallback path when streaming/cancelling.
            result = brain.execute_turn(
                user_text=str(state.get("user_text") or ""),
                session_id=str(state.get("session_id") or "primary"),
                language=str(state.get("language") or "hinglish"),
            )
            return {
                "result": result,
                "reply": str(result.get("reply") or ""),
                "intent": str(result.get("intent") or ""),
                "execution_id": str(result.get("executionId") or state.get("execution_id") or ""),
                "completed": bool(result.get("ok")),
                "finished_at": datetime.now(timezone.utc).isoformat(),
            }

        builder = StateGraph(BrainTurnState)
        builder.add_node("approve_gate", approve_gate)
        builder.add_node("execute", execute)
        builder.add_edge(START, "approve_gate")
        builder.add_edge("approve_gate", "execute")
        builder.add_edge("execute", END)
        return builder.compile(checkpointer=self._checkpointer)

    # -- public API -------------------------------------------------------
    @property
    def available(self) -> bool:
        return self._available

    def checkpointer_kind(self) -> str:
        if not self._available:
            return "unavailable"
        name = type(self._checkpointer).__name__ if self._checkpointer else "none"
        return "sqlite" if "Sqlite" in name else "memory"

    def invoke_turn(
        self,
        *,
        user_text: str,
        session_id: str = "primary",
        language: str = "hinglish",
        require_approval: bool = False,
        preferred_provider: Optional[str] = None,
        preferred_model: Optional[str] = None,
    ) -> Dict[str, Any]:
        if not str(user_text or "").strip():
            return {
                "ok": False,
                "executionId": f"exec-{uuid.uuid4().hex[:10]}",
                "error": "Message cannot be empty.",
            }
        if not self._available or self._graph is None:
            return self.brain.execute_turn(
                user_text=user_text,
                session_id=session_id,
                language=language,
                preferred_provider=preferred_provider,
                preferred_model=preferred_model,
            )
        config = {"configurable": {"thread_id": session_id}}
        initial: BrainTurnState = {
            "execution_id": f"exec-{uuid.uuid4().hex[:10]}",
            "session_id": session_id,
            "user_text": user_text,
            "language": language,
            "require_approval": bool(require_approval),
            "started_at": datetime.now(timezone.utc).isoformat(),
        }
        out = self._graph.invoke(initial, config=config)
        return self._finalise(out, session_id=session_id)

    def resume_turn(self, session_id: str, *, approved: bool) -> Dict[str, Any]:
        if not self._available or self._graph is None:
            return {"ok": False, "error": "LangGraph is unavailable; no paused turn to resume."}
        config = {"configurable": {"thread_id": session_id}}
        out = self._graph.invoke(Command(resume={"approved": bool(approved)}), config=config)
        return self._finalise(out, session_id=session_id)

    def _paused_snapshot(self, session_id: str):
        """Return (values, interrupt_payload) iff the thread is paused."""
        if not self._available or self._graph is None:
            return None
        config = {"configurable": {"thread_id": session_id}}
        try:
            snapshot = self._graph.get_state(config)
        except Exception:  # noqa: BLE001
            return None
        if snapshot is None or not snapshot.values or not snapshot.next:
            return None
        payload: Dict[str, Any] = {}
        for task in getattr(snapshot, "tasks", ()) or ():
            interrupts = getattr(task, "interrupts", ()) or ()
            for item in interrupts:
                value = getattr(item, "value", None)
                if isinstance(value, dict):
                    payload = value
        return dict(snapshot.values), payload

    def get_state(self, session_id: str) -> Optional[Dict[str, Any]]:
        if not self._available or self._graph is None:
            return None
        config = {"configurable": {"thread_id": session_id}}
        try:
            snapshot = self._graph.get_state(config)
        except Exception:  # noqa: BLE001
            return None
        if snapshot is None or not snapshot.values:
            return None
        return dict(snapshot.values)

    def _finalise(self, out: Dict[str, Any], session_id: Optional[str] = None) -> Dict[str, Any]:
        # LangGraph 0.2.x: invoke() returns the state WITHOUT an
        # __interrupt__ key; a paused turn is detected via get_state()
        # .next != () (verified live against the installed version).
        if session_id:
            snapshot = self._paused_snapshot(session_id)
            if snapshot is not None:
                values, payload = snapshot
                return {
                    "ok": False,
                    "executionId": values.get("execution_id"),
                    "sessionId": values.get("session_id") or session_id,
                    "status": "waiting_for_approval",
                    "approval": payload,
                    "error": "Waiting for owner approval.",
                }
        interrupts = out.get("__interrupt__") if isinstance(out, dict) else None
        if interrupts:
            first = interrupts[0]
            payload = getattr(first, "value", None) or {}
            result = dict(out.get("result") or {})
            result.setdefault("executionId", out.get("execution_id"))
            return {
                "ok": False,
                "executionId": result.get("executionId"),
                "sessionId": out.get("session_id"),
                "status": "waiting_for_approval",
                "approval": payload if isinstance(payload, dict) else {},
                "error": "Waiting for owner approval.",
            }
        result = dict(out.get("result") or {})
        if not result:
            return {
                "ok": False,
                "executionId": out.get("execution_id"),
                "sessionId": out.get("session_id"),
                "error": "Graph completed without a turn result.",
            }
        return result

    def status(self) -> Dict[str, Any]:
        return {
            "available": self._available,
            "checkpointer": self.checkpointer_kind(),
            "singleEntryPoint": True,
        }

    def close(self) -> None:
        """Release the checkpoint connection (Windows file-lock safe)."""
        conn, self._checkpoint_conn = self._checkpoint_conn, None
        if conn is not None:
            try:
                conn.close()
            except Exception:  # noqa: BLE001
                pass
