"""AYAT 20-Specialist Coding Agents Workforce, Role Registry & File-Ownership Lock Coordinator."""

from __future__ import annotations

import json
import threading
from datetime import datetime, timezone
from typing import Any, Dict, List, Set

from ayat.db.database import AyatDatabase

SPECIALIST_AGENTS: List[Dict[str, Any]] = [
    {
        "id": "agent-lead-architect",
        "role": "Coordinator / Lead Architect Agent",
        "name": "Orchestrator Prime",
        "specialty": "Plan decomposition, autonomy gating, handoff sequencing, and merge review",
        "responsibilities": ["Decompose tasks", "Assign specialist DAG", "Enforce single-authority boundaries"],
        "file_globs": ["docs/", "ARCHITECTURE.md"],
        "skills": ["ayat-architecture-analysis", "ayat-self-coding"],
    },
    {
        "id": "agent-repo-research",
        "role": "Repository & Architecture Research Agent",
        "name": "Cartographer",
        "specialty": "Workspace indexing, AST defect detection, and duplicate subsystem avoidance",
        "responsibilities": ["Maintain architecture map", "Flag broken imports", "Detect code duplication"],
        "file_globs": ["ayat_runtime/ayat/evolve/architecture_map.py"],
        "skills": ["ayat-repository-intelligence"],
    },
    {
        "id": "agent-backend",
        "role": "Backend Engineering Agent",
        "name": "Kernel Builder",
        "specialty": "Python 3.11+ services, supervised daemon JSON-RPC, and Express gateway APIs",
        "responsibilities": ["Implement FastAPI/Express routes", "Maintain daemon handlers", "Guard API contracts"],
        "file_globs": ["server.ts", "ayat_runtime/daemon.py", "ayat_runtime/bridge_cli.py"],
        "skills": ["ayat-backend-development", "ayat-api-connector-development"],
    },
    {
        "id": "agent-frontend",
        "role": "Frontend Engineering Agent",
        "name": "Canvas Engineer",
        "specialty": "React 19, TypeScript strict state, SSE/WS clients, and screen modules",
        "responsibilities": ["Wire live API clients", "Eliminate stub actions", "Ensure zero TS errors"],
        "file_globs": ["src/App.tsx", "src/screens/", "src/lib/"],
        "skills": ["ayat-frontend-development"],
    },
    {
        "id": "agent-ui-ux",
        "role": "UI/UX Design Agent",
        "name": "Atelier Director",
        "specialty": "Deep Emerald & Champagne Gold luxury editorial design system and RTL layout discipline",
        "responsibilities": ["Enforce token contrast", "Remove pill/glow slop", "Audit RTL Nastaliq/Naskh"],
        "file_globs": ["index.html", "src/index.css", "src/components/ui/Primitives.tsx"],
        "skills": ["ayat-ui-ux-design", "frontend-design"],
    },
    {
        "id": "agent-animation",
        "role": "Animation / Motion Agent",
        "name": "Kinetic Crafter",
        "specialty": "Motion transitions, damped spring physics, and reduced-motion accessibility",
        "responsibilities": ["Tune drawer transitions", "Enforce reducedMotion compliance"],
        "file_globs": ["src/components/CopilotDrawer.tsx"],
        "skills": ["ayat-animation-engineering"],
    },
    {
        "id": "agent-3d-threejs",
        "role": "3D / Three.js Agent",
        "name": "Orbital Sculptor",
        "specialty": "Three.js brushed-gold gimbals, emerald crystal orb, WebGL disposal & software-GL pacing",
        "responsibilities": ["Maintain VxeCore3D", "Maintain 2D VxeOrb telemetry fidelity"],
        "file_globs": ["src/components/VxeCore3D.tsx", "src/components/VxeOrb.tsx"],
        "skills": ["ayat-3d-engineering"],
    },
    {
        "id": "agent-ai-models",
        "role": "AI Model Integration Agent",
        "name": "Router Strategist",
        "specialty": "Multi-provider free-tier inference routing, circuit breakers, and cost-zero defaults",
        "responsibilities": ["Manage OpenRouter/Groq/DeepSeek/NVIDIA routing", "Tune failover health"],
        "file_globs": ["ayat_runtime/ayat/brain/llm_router.py", "src/lib/providerEngine.ts"],
        "skills": ["ayat-ai-model-research"],
    },
    {
        "id": "agent-voice-audio",
        "role": "Voice & Audio Agent",
        "name": "Acoustic Steward",
        "specialty": "Silero VAD, Piper TTS, wake-word detection, and true sub-200ms barge-in",
        "responsibilities": ["Verify barge-in chunk flushing", "Monitor audio hardware probes"],
        "file_globs": ["ayat_runtime/ayat/voice/", "src/components/AgentVoiceDock.tsx"],
        "skills": ["ayat-voice-engineering"],
    },
    {
        "id": "agent-hinglish-urdu",
        "role": "Hinglish & Urdu Language QA Agent",
        "name": "Bayan Linguist",
        "specialty": "Strict Hinglish/Urdu spoken enforcement and Arabic/Urdu BiDi ZWNJ integrity",
        "responsibilities": ["Verify spoken language policy", "Check <bdi dir='ltr'> token isolation"],
        "file_globs": ["src/lib/bidiScript.ts", "src/components/BidiText.tsx"],
        "skills": ["ayat-voice-engineering", "ayat-test-automation"],
    },
    {
        "id": "agent-computer-use",
        "role": "Computer-Use Agent",
        "name": "Desktop Sentinel",
        "specialty": "Windows PyWinAuto/WASAPI safety boundaries, approval gates, and emergency stop",
        "responsibilities": ["Enforce HMAC approval gates", "Maintain emergency stop lock"],
        "file_globs": ["ayat_runtime/ayat/automation/computer_use.py"],
        "skills": ["ayat-computer-automation"],
    },
    {
        "id": "agent-browser-qa",
        "role": "Browser Automation Agent",
        "name": "Playwright Verifier",
        "specialty": "Real headless Playwright multi-viewport verification and DOM runtime audit",
        "responsibilities": ["Queue persisted browser workflows", "Run viewport layout inspections"],
        "file_globs": ["src/screens/NewFeatureScreens.tsx"],
        "skills": ["ayat-computer-automation", "ayat-test-automation"],
    },
    {
        "id": "agent-mcp-skills",
        "role": "MCP & Skill Integration Agent",
        "name": "Skill Forge",
        "specialty": "Dynamic SKILL.md creation, isolated evaluation, version upgrades, and MCP handshakes",
        "responsibilities": ["Create & evolve skills", "Verify MCP stdio/HTTP probes"],
        "file_globs": [".agents/skills/", "ayat_runtime/ayat/tools/mcp_client.py"],
        "skills": ["ayat-skill-creator", "ayat-skill-evaluator", "ayat-skill-evolution", "ayat-mcp-integration"],
    },
    {
        "id": "agent-database",
        "role": "Database & Memory Agent",
        "name": "Ledger Keeper",
        "specialty": "SQLite WAL migrations, Unicode61 FTS5 memory indexing, and hot backup restore drills",
        "responsibilities": ["Apply safe forward migrations", "Verify backup integrity"],
        "file_globs": ["ayat_runtime/ayat/db/database.py", "ayat_runtime/ayat/ops/backup_update.py"],
        "skills": ["ayat-database-engineering"],
    },
    {
        "id": "agent-security",
        "role": "Security & Privacy Agent",
        "name": "Aegis Auditor",
        "specialty": "Owner Bearer auth, path confinement, SSRF protection, and secret redaction",
        "responsibilities": ["Audit mutating routes", "Scan secrets & traversal guards"],
        "file_globs": ["ayat_runtime/ayat/security/", "server.ts"],
        "skills": ["ayat-security-review"],
    },
    {
        "id": "agent-performance",
        "role": "Performance Agent",
        "name": "Latency Tuner",
        "specialty": "Pre/post benchmarking, bundle chunk hygiene, and frame-time stability",
        "responsibilities": ["Record benchmark baselines", "Verify post-patch speedups"],
        "file_globs": ["vite.config.ts", "src/components/TelemetryCharts.tsx"],
        "skills": ["ayat-performance-optimization"],
    },
    {
        "id": "agent-testing-qa",
        "role": "Testing & QA Agent",
        "name": "Verification Warden",
        "specialty": "Unit tests, Python unittests, automated defect reproduction, and repair verification",
        "responsibilities": ["Run targeted + full suites", "Gate release candidates on 100% pass"],
        "file_globs": ["ayat_runtime/tests/", "src/lib/ayatEngine.test.ts"],
        "skills": ["ayat-test-automation", "ayat-self-repair"],
    },
    {
        "id": "agent-docs",
        "role": "Documentation Agent",
        "name": "Chronicler",
        "specialty": "Technical design reports, architectural traceability, and persistent lesson synthesis",
        "responsibilities": ["Write verified reports", "Archive engineering lessons"],
        "file_globs": ["docs/", "walkthrough.md"],
        "skills": ["ayat-architecture-analysis"],
    },
    {
        "id": "agent-release",
        "role": "Release Engineering Agent",
        "name": "Release Marshal",
        "specialty": "Release candidate packaging, changelog tagging, and 1-click SHA-256 rollback",
        "responsibilities": ["Stage release candidates", "Verify rollback integrity"],
        "file_globs": ["ayat_runtime/ayat/evolve/evolution_engine.py"],
        "skills": ["ayat-release-management", "ayat-regression-recovery"],
    },
    {
        "id": "agent-research",
        "role": "Autonomous Research & Tech Discovery Agent",
        "name": "OSS Scout",
        "specialty": "Free open-source repository & Hacker News discovery with SPDX license enforcement",
        "responsibilities": ["Discover MIT/Apache-2.0 tools", "Reject paid services strictly"],
        "file_globs": ["ayat_runtime/ayat/brain/research_discovery.py"],
        "skills": ["ayat-github-research", "ayat-technology-discovery"],
    },
]


class EngineeringWorkforce:
    """Manages all 20 specialist coding agents, deterministic handoffs, and concurrent file-ownership locks."""

    def __init__(self, db: AyatDatabase) -> None:
        self.db = db
        self._lock = threading.Lock()
        self._file_locks: Dict[str, str] = {}  # normalized path -> run_id
        self.sync_agents()

    def sync_agents(self) -> None:
        now = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        try:
            for ag in SPECIALIST_AGENTS:
                existing = conn.execute("SELECT id FROM engineering_agents WHERE id = ?", (ag["id"],)).fetchone()
                if not existing:
                    conn.execute(
                        """
                        INSERT INTO engineering_agents
                        (id, role, name, specialty, responsibilities_json, file_globs_json, skills_json, active_task_id, runs_count, success_count, status, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 0, 0, 'ready', ?)
                        """,
                        (
                            ag["id"],
                            ag["role"],
                            ag["name"],
                            ag["specialty"],
                            json.dumps(ag["responsibilities"]),
                            json.dumps(ag["file_globs"]),
                            json.dumps(ag["skills"]),
                            now,
                        ),
                    )
            conn.commit()
        finally:
            conn.close()

    def list_agents(self) -> List[Dict[str, Any]]:
        conn = self.db.connect()
        try:
            rows = conn.execute("SELECT * FROM engineering_agents ORDER BY rowid ASC").fetchall()
            with self._lock:
                locked_paths = dict(self._file_locks)
            return [
                {
                    "id": r["id"],
                    "role": r["role"],
                    "name": r["name"],
                    "specialty": r["specialty"],
                    "responsibilities": json.loads(r["responsibilities_json"] or "[]"),
                    "fileGlobs": json.loads(r["file_globs_json"] or "[]"),
                    "skills": json.loads(r["skills_json"] or "[]"),
                    "activeTaskId": r["active_task_id"],
                    "runsCount": int(r["runs_count"]),
                    "successCount": int(r["success_count"]),
                    "status": r["status"],
                    "lockedFiles": [p for p, rid in locked_paths.items() if rid == r["active_task_id"]]
                    if r["active_task_id"]
                    else [],
                    "updatedAt": r["updated_at"],
                }
                for r in rows
            ]
        finally:
            conn.close()

    def assign_for_task(self, objective: str, target_domain: str = "") -> List[Dict[str, Any]]:
        low = f"{objective} {target_domain}".lower()
        chosen_ids: List[str] = ["agent-lead-architect", "agent-repo-research"]

        domain_map = [
            (("skill", "mcp", "tool"), "agent-mcp-skills"),
            (("3d", "three", "webgl", "vxe", "orb"), "agent-3d-threejs"),
            (("ui", "ux", "emerald", "gold", "design", "css", "theme"), "agent-ui-ux"),
            (("motion", "animation", "drawer"), "agent-animation"),
            (("react", "frontend", "screen", "tsx"), "agent-frontend"),
            (("python", "backend", "api", "daemon", "route", "server"), "agent-backend"),
            (("voice", "vad", "tts", "stt", "barge"), "agent-voice-audio"),
            (("urdu", "hinglish", "arabic", "rtl", "bidi"), "agent-hinglish-urdu"),
            (("sqlite", "database", "migration", "fts5"), "agent-database"),
            (("auth", "security", "token", "ssrf"), "agent-security"),
            (("benchmark", "latency", "performance", "fps"), "agent-performance"),
            (("research", "github", "open source", "discover"), "agent-research"),
            (("playwright", "browser"), "agent-browser-qa"),
            (("desktop", "windows", "computer"), "agent-computer-use"),
        ]
        for keys, ag_id in domain_map:
            if any(k in low for k in keys) and ag_id not in chosen_ids:
                chosen_ids.append(ag_id)

        if len(chosen_ids) == 2:
            chosen_ids.append("agent-backend")
        if "agent-security" not in chosen_ids:
            chosen_ids.append("agent-security")
        chosen_ids.extend(["agent-testing-qa", "agent-release"])

        by_id = {ag["id"]: ag for ag in SPECIALIST_AGENTS}
        return [by_id[i] for i in chosen_ids if i in by_id]

    def acquire_locks(self, run_id: str, file_paths: List[str]) -> tuple[bool, List[str]]:
        normalized = [p.strip().replace("\\", "/") for p in file_paths if p.strip()]
        with self._lock:
            conflicts = [p for p in normalized if p in self._file_locks and self._file_locks[p] != run_id]
            if conflicts:
                return False, conflicts
            for p in normalized:
                self._file_locks[p] = run_id
            return True, []

    def release_locks(self, run_id: str) -> None:
        with self._lock:
            stale = [p for p, owner in self._file_locks.items() if owner == run_id]
            for p in stale:
                del self._file_locks[p]

    def record_run_stats(self, agent_ids: List[str], run_id: Optional[str], succeeded: bool) -> None:
        now = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        try:
            for aid in agent_ids:
                if run_id is not None:
                    conn.execute(
                        "UPDATE engineering_agents SET active_task_id = ?, status = 'working', updated_at = ? WHERE id = ?",
                        (run_id, now, aid),
                    )
                else:
                    conn.execute(
                        """
                        UPDATE engineering_agents
                        SET active_task_id = NULL,
                            status = 'ready',
                            runs_count = runs_count + 1,
                            success_count = success_count + ?,
                            updated_at = ?
                        WHERE id = ?
                        """,
                        (1 if succeeded else 0, now, aid),
                    )
            conn.commit()
        finally:
            conn.close()
