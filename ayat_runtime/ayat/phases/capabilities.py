"""AYAT Domain Backend Capabilities for Universal, Hardware, Pairing, Search, Safety & Supervisor Phases."""

from __future__ import annotations

import hashlib
import importlib.util
import ipaddress
import json
import math
import os
import platform
import secrets
import statistics
import struct
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from ayat.automation.computer_use import ComputerControlService
from ayat.config import AyatConfig
from ayat.db.database import AyatDatabase
from ayat.memory.service import MemoryService
from ayat.ops.backup_update import BackupAndOpsService
from ayat.phases.catalog import PHASE_CATALOG_SEEDS, group_for_phase
from ayat.phases.world_monitor import WorldMonitor
from ayat.security.permissions import PermissionEngine, redact_secrets
from ayat.tools.registry import ToolRegistry

SKIP_DOC_DIRS = {
    ".git",
    "node_modules",
    "dist",
    "build",
    ".venv",
    "venv",
    "__pycache__",
    ".pytest_cache",
    ".aistudio",
    "backups",
}
INDEXABLE_EXTS = {".md", ".txt", ".py", ".ts", ".tsx", ".json", ".yaml", ".yml"}
BLOCKED_DOC_PREFIXES = (".env",)
BLOCKED_DOC_EXTS = {".pem", ".key", ".pfx", ".p12", ".sqlite", ".sqlite3", ".db", ".bak"}
ALLOWED_NEWS_HOSTS = ("hn.algolia.com", "api.github.com")


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req: Any, fp: Any, code: int, msg: str, headers: Any, newurl: str) -> Any:
        raise urllib.error.HTTPError(newurl, code, "HTTP redirects blocked (SSRF policy)", headers, fp)


def _validate_safe_external_url(url: str, allowed_hosts: Optional[Tuple[str, ...]] = None) -> Tuple[bool, str]:
    try:
        parsed = urllib.parse.urlparse(url.strip())
    except ValueError:
        return False, "Malformed URL."
    if parsed.scheme != "https":
        return False, "Only HTTPS URLs are allowed."
    host = (parsed.hostname or "").lower()
    if not host:
        return False, "Missing hostname."
    if allowed_hosts and host not in allowed_hosts:
        return False, f"Host '{host}' is outside the official allowlist."
    try:
        ip_obj = ipaddress.ip_address(host)
        if ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local or ip_obj.is_reserved:
            return False, f"Private/loopback IP '{host}' is blocked."
    except ValueError:
        if host in ("localhost", "127.0.0.1", "0.0.0.0"):
            return False, f"Localhost '{host}' is blocked."
    return True, parsed.geturl()


def _sanitize_fts_query(query: str) -> str:
    tokens = [tok.strip('"*():^+-') for tok in query.strip().split() if tok.strip('"*():^+-')]
    return " OR ".join(f'"{t}"' for t in tokens[:8]) if tokens else ""


class DomainCapabilityService:
    """Real Python backend implementations across AYAT Phases 1–92."""

    def __init__(
        self,
        *,
        config: AyatConfig,
        db: AyatDatabase,
        memory: MemoryService,
        tools: ToolRegistry,
        permissions: PermissionEngine,
        ops: BackupAndOpsService,
        computer_control: ComputerControlService,
        workspace_root: Path,
    ) -> None:
        self.config = config
        self.db = db
        self.memory = memory
        self.tools = tools
        self.permissions = permissions
        self.ops = ops
        self.computer_control = computer_control
        self.workspace_root = Path(workspace_root).resolve()
        self._http_opener = urllib.request.build_opener(_NoRedirectHandler)
        self.world_monitor = WorldMonitor(self._http_opener)

    def _get_setting(self, key: str, default: Any = None) -> Any:
        conn = self.db.connect()
        try:
            row = conn.execute("SELECT value_json FROM app_settings WHERE key = ?", (key,)).fetchone()
            return json.loads(row["value_json"]) if row else default
        finally:
            conn.close()

    def _set_setting(self, key: str, value: Any) -> str:
        now = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO app_settings (key, value_json, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at
                """,
                (key, json.dumps(value, ensure_ascii=False), now),
            )
            conn.commit()
        finally:
            conn.close()
        return now

    def _resolve_workspace_path(self, relative_path: str) -> Tuple[bool, Optional[Path], str]:
        raw = str(relative_path or "").strip()
        if not raw:
            return True, self.workspace_root, ""
        try:
            candidate = (self.workspace_root / raw).resolve()
            candidate.relative_to(self.workspace_root)
        except Exception:
            return False, None, "Path must remain strictly inside the workspace root."
        name_lower = candidate.name.lower()
        if any(name_lower.startswith(p) for p in BLOCKED_DOC_PREFIXES) or candidate.suffix.lower() in BLOCKED_DOC_EXTS:
            return False, None, "Access to environment or key files is blocked by security policy."
        return True, candidate, ""

    # ------------------------------------------------------------------
    # Phase 21 & 22 — Multimodal Perception, Vision & OCR Inspection
    # ------------------------------------------------------------------
    def inspect_multimodal_or_ocr(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        rel_path = str(payload.get("filePath") or "").strip()
        capture_requested = bool(payload.get("captureScreen", False))
        vision_providers = {
            "gemini": bool(os.environ.get("GEMINI_API_KEY", "").strip()),
            "nvidia_nim": bool(os.environ.get("NVIDIA_API_KEY", "").strip()),
            "openrouter": bool(os.environ.get("OPENROUTER_API_KEY", "").strip()),
        }

        if capture_requested and platform.system() != "Windows":
            return {
                "ok": False,
                "status": "platform_unsupported",
                "visionProviders": vision_providers,
                "error": "Live screen/camera capture requires Windows host permissions (Mode A).",
            }

        if not rel_path:
            return {
                "ok": True,
                "status": "executed",
                "mode": "capability_probe",
                "visionProvidersConfigured": vision_providers,
                "anyCloudVisionReady": any(vision_providers.values()),
                "screenCaptureSupportedOnHost": platform.system() == "Windows",
                "supportedLocalFormats": ["png", "jpg", "jpeg", "svg", "md", "txt"],
            }

        ok, target, err = self._resolve_workspace_path(rel_path)
        if not ok or not target:
            return {"ok": False, "status": "denied", "error": err}
        if not target.exists() or not target.is_file():
            return {"ok": False, "status": "not_found", "error": f"Workspace file '{rel_path}' not found."}

        suffix = target.suffix.lower()
        size_bytes = target.stat().st_size
        details: Dict[str, Any] = {
            "ok": True,
            "status": "executed",
            "filePath": str(target.relative_to(self.workspace_root)),
            "extension": suffix,
            "sizeBytes": size_bytes,
            "visionProvidersConfigured": vision_providers,
        }

        if suffix == ".png":
            with open(target, "rb") as f:
                header = f.read(24)
            if len(header) >= 24 and header[:8] == b"\x89PNG\r\n\x1a\n":
                width, height = struct.unpack(">II", header[16:24])
                details["dimensions"] = {"width": width, "height": height}
        elif suffix in (".txt", ".md", ".svg", ".json"):
            text = redact_secrets(target.read_text(encoding="utf-8", errors="replace")[:4000])
            details["extractedTextPreview"] = text[:600]
            details["charCount"] = len(text)

        return details

    # ------------------------------------------------------------------
    # Phase 34 — Travel, Navigation & Location Intelligence (Privacy-Gated)
    # ------------------------------------------------------------------
    def travel_navigation_brief(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        consent = bool(payload.get("consentGranted", self._get_setting("privacy.location_consent", False)))
        if "consentGranted" in payload:
            self._set_setting("privacy.location_consent", bool(payload["consentGranted"]))
        origin = payload.get("origin")
        destination = payload.get("destination")
        maps_configured = bool(os.environ.get("GOOGLE_MAPS_API_KEY", "").strip())

        distance_km: Optional[float] = None
        if isinstance(origin, dict) and isinstance(destination, dict):
            try:
                lat1, lon1 = math.radians(float(origin["lat"])), math.radians(float(origin["lon"]))
                lat2, lon2 = math.radians(float(destination["lat"])), math.radians(float(destination["lon"]))
                dlat, dlon = lat2 - lat1, lon2 - lon1
                a = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
                distance_km = round(6371.0 * (2 * math.asin(math.sqrt(a))), 2)
            except (KeyError, TypeError, ValueError):
                distance_km = None

        return {
            "ok": True,
            "status": "executed",
            "locationPrivacyConsentGranted": consent,
            "liveMapsApiConfigured": maps_configured,
            "greatCircleDistanceKm": distance_km,
            "itineraryChecklist": [
                "Verify explicit location privacy consent before querying coordinates",
                "Check timezone offset and transit window buffer (+30m)",
                "Attach offline contact & route backup notes in SQLite memories",
            ],
            "note": (
                "Great-circle distance calculated locally without sharing location externally."
                if not maps_configured
                else "Google Maps API key detected in server environment."
            ),
        }

    # ------------------------------------------------------------------
    # Phase 35 — News, Knowledge & Situational Awareness Engine
    # ------------------------------------------------------------------
    def situational_news_digest(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        topic = str(payload.get("topic") or "open source AI voice python").strip()[:100]
        articles: List[Dict[str, Any]] = []
        warning: Optional[str] = None
        url = f"https://hn.algolia.com/api/v1/search?query={urllib.parse.quote(topic)}&tags=story&hitsPerPage=5"
        ok_url, clean_url = _validate_safe_external_url(url, ALLOWED_NEWS_HOSTS)
        if ok_url:
            try:
                req = urllib.request.Request(clean_url, headers={"User-Agent": "AYAT-NewsEngine/1.0"}, method="GET")
                with self._http_opener.open(req, timeout=6.0) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                for hit in data.get("hits") or []:
                    if not isinstance(hit, dict):
                        continue
                    title = str(hit.get("title") or "").strip()
                    if not title:
                        continue
                    articles.append(
                        {
                            "title": title,
                            "url": str(hit.get("url") or f"https://news.ycombinator.com/item?id={hit.get('objectID', '')}"),
                            "publishedAt": str(hit.get("created_at") or ""),
                            "points": int(hit.get("points") or 0),
                            "source": "HackerNews Algolia (Free OSS)",
                        }
                    )
            except Exception as exc:  # noqa: BLE001
                warning = f"Live news feed unreachable: {redact_secrets(str(exc))}"

        if not articles:
            # Return persisted verified research discoveries from SQLite cleanly instead of inventing news
            conn = self.db.connect()
            try:
                rows = conn.execute(
                    "SELECT title, source_url, license, updated_at FROM research_discoveries ORDER BY updated_at DESC LIMIT 5"
                ).fetchall()
                cached = [
                    {
                        "title": r["title"],
                        "url": r["source_url"],
                        "publishedAt": r["updated_at"],
                        "source": f"SQLite Research Cache ({r['license']})",
                    }
                    for r in rows
                ]
            finally:
                conn.close()
            return {
                "ok": True,
                "status": "executed",
                "topic": topic,
                "liveFetchSucceeded": False,
                "warning": warning or "No live headlines retrieved; returning cached SQLite intelligence.",
                "items": cached,
            }

        return {
            "ok": True,
            "status": "executed",
            "topic": topic,
            "liveFetchSucceeded": True,
            "contradictionCheck": "Cross-check source timestamps before acting on breaking technical items.",
            "items": articles,
        }

    # ------------------------------------------------------------------
    # Phase 36 — Emergency Response & Personal Safety
    # ------------------------------------------------------------------
    def emergency_lock_status_or_trigger(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        action = str(payload.get("action") or "status").strip().lower()
        reason = redact_secrets(str(payload.get("reason") or "Owner safety lock check"))
        now = datetime.now(timezone.utc).isoformat()

        if action == "lock":
            self.computer_control.emergency_stop()
            self._set_setting("safety.emergency_lock", {"locked": True, "reason": reason, "updatedAt": now})
            self.log_error_inbox("safety", "high", 1, f"Emergency safety lock activated: {reason}")
        elif action == "unlock":
            self.computer_control.resume()
            self._set_setting("safety.emergency_lock", {"locked": False, "reason": reason, "updatedAt": now})

        state = self._get_setting("safety.emergency_lock", {"locked": False, "reason": "Normal operation", "updatedAt": None})
        return {
            "ok": True,
            "status": "executed",
            "locked": bool(state.get("locked") or self.computer_control.emergency_stopped),
            "computerEmergencyStopped": self.computer_control.emergency_stopped,
            "reason": state.get("reason", "Normal operation"),
            "updatedAt": state.get("updatedAt"),
            "escalationBoundary": "Desktop actions halted while locked; emergency phone/SMS requires native mobile relay.",
        }

    # ------------------------------------------------------------------
    # Phase 37 — Home / Work Productivity Daily Brief
    # ------------------------------------------------------------------
    def daily_productivity_brief(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        lang = str(payload.get("language") or self.config.default_language_mode).strip().lower()
        conn = self.db.connect()
        try:
            active_tasks = conn.execute(
                "SELECT id, title, state, progress, checkpoint FROM tasks WHERE state IN ('queued','planning','running','waiting_permission','paused') ORDER BY updated_at DESC LIMIT 8"
            ).fetchall()
            completed_count = conn.execute("SELECT COUNT(*) AS c FROM tasks WHERE state = 'completed'").fetchone()["c"]
            schedules = conn.execute(
                "SELECT id, name, cron_expr, channel, enabled, next_run_at FROM schedules WHERE enabled = 1 ORDER BY next_run_at ASC LIMIT 8"
            ).fetchall()
            pending_approvals = conn.execute("SELECT COUNT(*) AS c FROM approvals WHERE status = 'pending'").fetchone()["c"]
            memories_count = conn.execute("SELECT COUNT(*) AS c FROM memories").fetchone()["c"]
        finally:
            conn.close()

        open_list = [
            {
                "id": r["id"],
                "title": r["title"],
                "state": r["state"],
                "progress": int(r["progress"]),
                "checkpoint": r["checkpoint"],
            }
            for r in active_tasks
        ]
        sched_list = [
            {
                "id": r["id"],
                "name": r["name"],
                "cronExpr": r["cron_expr"],
                "channel": r["channel"],
                "nextRunAt": r["next_run_at"],
            }
            for r in schedules
        ]

        if lang == "urdu":
            headline = f"{self.config.owner_name}، آج {len(open_list)} فعال کام، {len(sched_list)} شیڈول اور {pending_approvals} منظوری کے منتظر اقدامات ہیں۔"
        else:
            headline = (
                f"{self.config.owner_name}, abhi {len(open_list)} active tasks, {len(sched_list)} enabled schedules, "
                f"aur {pending_approvals} pending approvals hain ({completed_count} tasks completed)."
            )

        return {
            "ok": True,
            "status": "executed",
            "language": lang if lang in ("hinglish", "urdu") else "hinglish",
            "headline": headline,
            "counts": {
                "activeTasks": len(open_list),
                "completedTasks": int(completed_count),
                "enabledSchedules": len(sched_list),
                "pendingApprovals": int(pending_approvals),
                "memories": int(memories_count),
            },
            "activeTasks": open_list,
            "upcomingSchedules": sched_list,
            "generatedAt": datetime.now(timezone.utc).isoformat(),
        }

    # ------------------------------------------------------------------
    # Phase 38 & 15 — Local File & Document Intelligence (FTS5 Confined)
    # ------------------------------------------------------------------
    def index_workspace_documents(self, subdir: str = "", limit: int = 120) -> Dict[str, Any]:
        ok, base_dir, err = self._resolve_workspace_path(subdir)
        if not ok or not base_dir:
            return {"ok": False, "status": "denied", "error": err}
        if not base_dir.exists() or not base_dir.is_dir():
            return {"ok": False, "status": "not_found", "error": f"Directory '{subdir}' not found."}

        safe_limit = min(max(int(limit), 1), 300)
        indexed = 0
        files_summary: List[Dict[str, Any]] = []
        now = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        try:
            for root, dirs, files in os.walk(base_dir):
                dirs[:] = sorted(d for d in dirs if d not in SKIP_DOC_DIRS and not d.startswith("."))
                for fname in sorted(files):
                    if indexed >= safe_limit:
                        break
                    fpath = Path(root) / fname
                    if any(fname.lower().startswith(p) for p in BLOCKED_DOC_PREFIXES):
                        continue
                    if fpath.suffix.lower() not in INDEXABLE_EXTS or fpath.suffix.lower() in BLOCKED_DOC_EXTS:
                        continue
                    try:
                        resolved = fpath.resolve()
                        rel = str(resolved.relative_to(self.workspace_root)).replace("\\", "/")
                        size_bytes = resolved.stat().st_size
                        if size_bytes > 131_072:
                            continue
                        raw_text = resolved.read_text(encoding="utf-8", errors="replace")
                    except Exception:
                        continue

                    clean_text = redact_secrets(raw_text)
                    digest = hashlib.sha256(clean_text.encode("utf-8")).hexdigest()
                    title = fname
                    for line in clean_text.splitlines():
                        s = line.strip()
                        if s.startswith("#"):
                            title = s.lstrip("#").strip()[:120] or fname
                            break

                    conn.execute(
                        """
                        INSERT INTO workspace_docs_meta (path, title, sha256, size_bytes, indexed_at)
                        VALUES (?, ?, ?, ?, ?)
                        ON CONFLICT(path) DO UPDATE SET
                            title=excluded.title, sha256=excluded.sha256,
                            size_bytes=excluded.size_bytes, indexed_at=excluded.indexed_at
                        """,
                        (rel, title, digest, size_bytes, now),
                    )
                    conn.execute("DELETE FROM workspace_docs_fts WHERE path = ?", (rel,))
                    conn.execute(
                        "INSERT INTO workspace_docs_fts (path, title, content) VALUES (?, ?, ?)",
                        (rel, title, clean_text[:24_000]),
                    )
                    indexed += 1
                    files_summary.append({"path": rel, "title": title, "sizeBytes": size_bytes, "sha256": digest[:16]})
                if indexed >= safe_limit:
                    break
            conn.commit()
        finally:
            conn.close()

        return {
            "ok": True,
            "status": "executed",
            "indexedCount": indexed,
            "subdir": subdir or ".",
            "sampleFiles": files_summary[:10],
            "indexedAt": now,
        }

    def search_documents(self, query: str, limit: int = 15) -> Dict[str, Any]:
        clean = query.strip()
        safe_limit = min(max(int(limit), 1), 50)
        conn = self.db.connect()
        try:
            total_docs = int(conn.execute("SELECT COUNT(*) AS c FROM workspace_docs_meta").fetchone()["c"])
        finally:
            conn.close()
        if total_docs == 0:
            self.index_workspace_documents(limit=120)

        conn = self.db.connect()
        try:
            if not clean:
                rows = conn.execute(
                    "SELECT path, title, sha256, size_bytes, indexed_at FROM workspace_docs_meta ORDER BY indexed_at DESC LIMIT ?",
                    (safe_limit,),
                ).fetchall()
                hits = [
                    {
                        "path": r["path"],
                        "title": r["title"],
                        "sha256": r["sha256"][:16],
                        "sizeBytes": int(r["size_bytes"]),
                        "indexedAt": r["indexed_at"],
                        "citation": f"{r['path']} ({r['title']})",
                    }
                    for r in rows
                ]
                return {"ok": True, "status": "executed", "query": clean, "count": len(hits), "matches": hits}

            fts_q = _sanitize_fts_query(clean)
            if not fts_q:
                return {"ok": True, "status": "executed", "query": clean, "count": 0, "matches": []}

            rows = conn.execute(
                """
                SELECT f.path, f.title, snippet(workspace_docs_fts, 2, '[', ']', ' … ', 18) AS excerpt, m.sha256, m.indexed_at
                FROM workspace_docs_fts f
                LEFT JOIN workspace_docs_meta m ON m.path = f.path
                WHERE workspace_docs_fts MATCH ?
                LIMIT ?
                """,
                (fts_q, safe_limit),
            ).fetchall()
            hits = [
                {
                    "path": r["path"],
                    "title": r["title"],
                    "snippet": r["excerpt"],
                    "sha256": (r["sha256"] or "")[:16],
                    "indexedAt": r["indexed_at"],
                    "citation": f"{r['path']} · {r['title']}",
                }
                for r in rows
            ]
            return {"ok": True, "status": "executed", "query": clean, "count": len(hits), "matches": hits}
        finally:
            conn.close()

    # ------------------------------------------------------------------
    # Phases 39–43 — Policy-Enforced Email, Calendar, Social, Content, Commerce
    # ------------------------------------------------------------------
    def email_policy_draft(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        recipient = str(payload.get("to") or "owner@example.com").strip()
        subject = redact_secrets(str(payload.get("subject") or "AYAT Daily Summary Draft").strip())
        body = redact_secrets(str(payload.get("body") or "Draft prepared for owner review prior to manual send.").strip())
        gmail_configured = bool(os.environ.get("GOOGLE_OAUTH_CLIENT_ID", "").strip())
        return {
            "ok": True,
            "status": "executed",
            "draft": {"to": recipient, "subject": subject, "body": body},
            "dispatched": False,
            "requiresApproval": True,
            "oauthConfigured": gmail_configured,
            "policy": "Draft-only mode enforced. External email dispatch strictly blocked without OAuth + approval token.",
        }

    def calendar_conflict_check(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        cron_expr = str(payload.get("cronExpr") or "0 9 * * *").strip()
        name = str(payload.get("name") or "Proposed Routine").strip()
        conn = self.db.connect()
        try:
            rows = conn.execute("SELECT id, name, cron_expr, channel FROM schedules WHERE enabled = 1").fetchall()
        finally:
            conn.close()
        conflicts = [
            {"id": r["id"], "name": r["name"], "cronExpr": r["cron_expr"], "channel": r["channel"]}
            for r in rows
            if str(r["cron_expr"]).strip() == cron_expr
        ]
        return {
            "ok": True,
            "status": "executed",
            "proposed": {"name": name, "cronExpr": cron_expr},
            "activeSchedulesCount": len(rows),
            "conflicts": conflicts,
            "hasConflict": len(conflicts) > 0,
            "googleCalendarOauthConfigured": bool(os.environ.get("GOOGLE_OAUTH_CLIENT_ID", "").strip()),
        }

    def social_draft_policy(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        platform_name = str(payload.get("platform") or "github_release_note").strip()
        text = redact_secrets(str(payload.get("text") or "AYAT local-first personal assistant update ready for review.").strip())
        return {
            "ok": True,
            "status": "executed",
            "platform": platform_name,
            "draftText": text,
            "charCount": len(text),
            "published": False,
            "requiresManualApproval": True,
            "policy": "No autonomous social publishing permitted; external action requires owner approval.",
        }

    def content_outline(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        topic = str(payload.get("topic") or "AYAT Local-First Companion Architecture").strip()
        audience = str(payload.get("audience") or "Technical Owners").strip()
        return {
            "ok": True,
            "status": "executed",
            "topic": topic,
            "audience": audience,
            "outline": [
                f"1. Problem & Privacy Motivation for {topic}",
                "2. Single-Authority Python + SQLite WAL Architecture",
                "3. Bilingual Hinglish/Urdu Voice & True Barge-In Verification",
                "4. Permission Tiers, Secret Redaction & Honest Capability Boundaries",
            ],
        }

    def commerce_compare(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        raw_items = payload.get("items")
        items = raw_items if isinstance(raw_items, list) and raw_items else [
            {"name": "Local USB Condenser Mic", "price": 45.0, "rating": 4.6, "warrantyMonths": 24},
            {"name": "Budget Desk Headset Mic", "price": 22.0, "rating": 4.1, "warrantyMonths": 12},
        ]
        scored = []
        for idx, item in enumerate(items):
            if not isinstance(item, dict):
                continue
            price = max(float(item.get("price") or 1.0), 0.01)
            rating = float(item.get("rating") or 4.0)
            warranty = float(item.get("warrantyMonths") or 12.0)
            value_score = round((rating * 20.0 + min(warranty, 36.0) * 0.5) / math.log10(price + 10.0), 2)
            scored.append(
                {
                    "rank": idx + 1,
                    "name": str(item.get("name") or f"Option {idx + 1}"),
                    "price": price,
                    "rating": rating,
                    "warrantyMonths": int(warranty),
                    "valueScore": value_score,
                }
            )
        scored.sort(key=lambda x: float(x["valueScore"]), reverse=True)
        for idx, row in enumerate(scored):
            row["rank"] = idx + 1
        return {
            "ok": True,
            "status": "executed",
            "rankedOptions": scored,
            "autonomousCheckoutBlocked": True,
            "policy": "Purchases and checkouts are strictly prohibited without explicit owner action outside AYAT.",
        }

    # ------------------------------------------------------------------
    # Phase 45 — Data & Analytics Engine
    # ------------------------------------------------------------------
    def summarize_analytics(self, payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        payload = payload or {}
        conn = self.db.connect()
        try:
            tables = (
                "sessions",
                "messages",
                "memories",
                "tasks",
                "schedules",
                "approvals",
                "tool_executions",
                "audit_events",
                "backups",
                "mcp_servers",
                "research_discoveries",
                "engineering_skills",
                "engineering_agents",
                "engineering_runs",
                "paired_devices",
                "error_inbox",
                "workspace_docs_meta",
                "phase_runs",
            )
            counts: Dict[str, int] = {}
            for tbl in tables:
                counts[tbl] = int(conn.execute(f"SELECT COUNT(*) AS c FROM {tbl}").fetchone()["c"])  # noqa: S608
            lat_rows = conn.execute(
                "SELECT latency_ms FROM tool_executions ORDER BY created_at DESC LIMIT 50"
            ).fetchall()
            latencies = [float(r["latency_ms"]) for r in lat_rows if r["latency_ms"] is not None]
        finally:
            conn.close()

        series_raw = payload.get("series")
        custom_stats: Optional[Dict[str, float]] = None
        if isinstance(series_raw, list) and series_raw:
            nums = [float(x) for x in series_raw if isinstance(x, (int, float))]
            if nums:
                ordered = sorted(nums)
                p95_idx = min(len(ordered) - 1, max(0, int(math.ceil(0.95 * len(ordered))) - 1))
                custom_stats = {
                    "count": float(len(ordered)),
                    "min": round(ordered[0], 4),
                    "max": round(ordered[-1], 4),
                    "mean": round(statistics.fmean(ordered), 4),
                    "median": round(statistics.median(ordered), 4),
                    "p95": round(ordered[p95_idx], 4),
                    "sum": round(sum(ordered), 4),
                }

        tool_latency_stats = {
            "sampleSize": len(latencies),
            "avgMs": round(statistics.fmean(latencies), 2) if latencies else 0.0,
            "maxMs": round(max(latencies), 2) if latencies else 0.0,
        }
        return {
            "ok": True,
            "status": "executed",
            "schemaVersion": self.db.current_schema_version(),
            "tableCounts": counts,
            "toolLatencyStats": tool_latency_stats,
            "seriesStats": custom_stats,
            "measuredAt": datetime.now(timezone.utc).isoformat(),
        }

    # ------------------------------------------------------------------
    # Phase 46 — Education / Research Bilingual Study Planner
    # ------------------------------------------------------------------
    def build_study_plan(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        topic = str(payload.get("topic") or "SQLite FTS5 & Voice Barge-In").strip()
        lang = str(payload.get("language") or "hinglish").strip().lower()
        doc_hits = self.search_documents(topic, limit=4).get("matches", [])
        mem_hits = self.memory.search(topic, limit=4)

        if lang == "urdu":
            intro = f"موضوع '{topic}' کے لیے مرحلہ وار مطالعہ کا منصوبہ:"
        else:
            intro = f"Topic '{topic}' ke liye structured bilingual study plan:"

        return {
            "ok": True,
            "status": "executed",
            "topic": topic,
            "language": "urdu" if lang == "urdu" else "hinglish",
            "intro": intro,
            "modules": [
                {"step": 1, "title": f"Core Concepts of {topic}", "durationMin": 20},
                {"step": 2, "title": "Inspect Real Workspace Docs & Memory Citations", "durationMin": 25},
                {"step": 3, "title": "Hands-On Verification Check & Summary Recall", "durationMin": 20},
            ],
            "docCitations": [d["citation"] for d in doc_hits],
            "memoryCitations": [m["id"] for m in mem_hits],
        }

    # ------------------------------------------------------------------
    # Phase 47 — Unified Backend Smart Search (Cross-Domain SQLite)
    # ------------------------------------------------------------------
    def unified_search(self, query: str, limit: int = 25) -> Dict[str, Any]:
        clean = query.strip()
        safe_limit = min(max(int(limit), 1), 60)
        if not clean:
            return {"ok": True, "status": "executed", "query": "", "totalHits": 0, "results": []}

        results: List[Dict[str, Any]] = []
        lower_q = clean.lower()

        # 1. Memories FTS5
        for m in self.memory.search(clean, limit=6):
            results.append(
                {
                    "domain": "memory",
                    "id": m["id"],
                    "title": f"[{m['category']}] {m['summary'][:90]}",
                    "subtitle": f"Provenance: {m['provenance']}",
                    "screen": "memory-center",
                }
            )

        # 2. Workspace Docs FTS5
        for d in self.search_documents(clean, limit=6).get("matches", []):
            results.append(
                {
                    "domain": "document",
                    "id": d["path"],
                    "title": d["title"],
                    "subtitle": d.get("snippet") or d["path"],
                    "screen": "research-center",
                }
            )

        # 3. Tasks, Audit, Skills in SQLite
        conn = self.db.connect()
        try:
            like = f"%{clean}%"
            for r in conn.execute(
                "SELECT id, title, state, checkpoint FROM tasks WHERE title LIKE ? OR objective LIKE ? LIMIT 5",
                (like, like),
            ).fetchall():
                results.append(
                    {
                        "domain": "task",
                        "id": r["id"],
                        "title": r["title"],
                        "subtitle": f"{r['state']} · {r['checkpoint']}",
                        "screen": "task-center",
                    }
                )
            for r in conn.execute(
                "SELECT id, name, domain, pass_rate FROM engineering_skills WHERE name LIKE ? OR domain LIKE ? LIMIT 5",
                (like, like),
            ).fetchall():
                results.append(
                    {
                        "domain": "skill",
                        "id": r["id"],
                        "title": r["name"],
                        "subtitle": f"{r['domain']} · passRate={r['pass_rate']}",
                        "screen": "developer-workforce",
                    }
                )
            for r in conn.execute(
                "SELECT event_id, source, type, timestamp FROM audit_events WHERE type LIKE ? OR payload_json LIKE ? ORDER BY timestamp DESC LIMIT 5",
                (like, like),
            ).fetchall():
                results.append(
                    {
                        "domain": "audit",
                        "id": r["event_id"],
                        "title": r["type"],
                        "subtitle": f"{r['source']} · {r['timestamp']}",
                        "screen": "audit-logs",
                    }
                )
        finally:
            conn.close()

        # 4. Registered Tools
        for t in self.tools.list_tools():
            if lower_q in t["name"].lower() or lower_q in t["description"].lower():
                results.append(
                    {
                        "domain": "tool",
                        "id": t["name"],
                        "title": t["name"],
                        "subtitle": t["description"][:110],
                        "screen": "tools-mcp",
                    }
                )

        # 5. All 92 Phases
        for seed in PHASE_CATALOG_SEEDS:
            num, title, purpose, _, _, studio_cov = seed[0], seed[1], seed[2], seed[3], seed[4], seed[5]
            if (
                str(num) == lower_q
                or f"p{num}" == lower_q
                or f"phase {num}" in lower_q
                or lower_q in title.lower()
                or lower_q in purpose.lower()
                or lower_q in studio_cov.lower()
            ):
                results.append(
                    {
                        "domain": "phase",
                        "id": f"phase-{num}",
                        "phase": num,
                        "title": f"P{num:02d} · {title}",
                        "subtitle": f"{group_for_phase(num)} · {studio_cov}",
                        "screen": "phase-tracker",
                    }
                )

        trimmed = results[:safe_limit]
        return {
            "ok": True,
            "status": "executed",
            "query": clean,
            "totalHits": len(results),
            "results": trimmed,
        }

    # ------------------------------------------------------------------
    # Phase 48 & 78 — Media, Multi-Display & Private mpv IPC Diagnostics
    # ------------------------------------------------------------------
    def media_display_diagnostics(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        is_win = platform.system() == "Windows"
        mpv_installed = importlib.util.find_spec("mpv") is not None
        ipc_pipe = r"\\.\pipe\ayat-mpv-owner-ipc" if is_win else "/tmp/ayat-mpv-owner.sock"
        if "cinemaMode" in payload or "preferredDisplay" in payload:
            cur = self._get_setting("media.preferences", {"cinemaMode": False, "preferredDisplay": "primary"})
            if "cinemaMode" in payload:
                cur["cinemaMode"] = bool(payload["cinemaMode"])
            if "preferredDisplay" in payload:
                cur["preferredDisplay"] = str(payload["preferredDisplay"])[:64]
            self._set_setting("media.preferences", cur)
        prefs = self._get_setting("media.preferences", {"cinemaMode": False, "preferredDisplay": "primary"})
        return {
            "ok": True,
            "status": "executed",
            "platform": platform.system(),
            "mpvBindingInstalled": mpv_installed,
            "privateIpcEndpoint": ipc_pipe,
            "ipcOwnerScoped": True,
            "preferences": prefs,
            "multiDisplayOsSwitchingSupported": is_win,
        }

    # ------------------------------------------------------------------
    # Phase 51 — Browser Safety & Playwright Readiness
    # ------------------------------------------------------------------
    def browser_safety_probe(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        test_url = str(payload.get("url") or "https://api.github.com").strip()
        url_ok, detail = _validate_safe_external_url(test_url)
        has_playwright = importlib.util.find_spec("playwright") is not None
        return {
            "ok": True,
            "status": "executed",
            "playwrightInstalled": has_playwright,
            "urlValidation": {"url": test_url, "allowed": url_ok, "detail": detail},
            "emergencyStopped": self.computer_control.emergency_stopped,
        }

    # ------------------------------------------------------------------
    # Phase 18, 52, 86 — Integrations Scope & Credential Audit (Boolean Only)
    # ------------------------------------------------------------------
    def integrations_scope_audit(self) -> Dict[str, Any]:
        connectors = [
            {
                "id": "github",
                "name": "GitHub Official REST API",
                "configured": bool(os.environ.get("GITHUB_TOKEN", "").strip()),
                "scopes": ["public_repo", "read:user"],
                "writeRequiresApproval": True,
            },
            {
                "id": "google_workspace",
                "name": "Gmail & Google Calendar OAuth",
                "configured": bool(os.environ.get("GOOGLE_OAUTH_CLIENT_ID", "").strip()),
                "scopes": ["gmail.readonly", "gmail.compose", "calendar.events.readonly"],
                "writeRequiresApproval": True,
            },
            {
                "id": "whatsapp_business",
                "name": "WhatsApp Business Cloud API",
                "configured": bool(os.environ.get("WHATSAPP_ACCESS_TOKEN", "").strip()),
                "scopes": ["whatsapp_business_messaging"],
                "writeRequiresApproval": True,
            },
            {
                "id": "telegram_bot",
                "name": "Telegram Official Bot API",
                "configured": bool(os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()),
                "scopes": ["bot.sendMessage (explicit target)"],
                "writeRequiresApproval": True,
            },
            {
                "id": "vercel",
                "name": "Vercel Read-Only Inspection",
                "configured": bool(os.environ.get("VERCEL_TOKEN", "").strip()),
                "scopes": ["read:projects", "read:deployments"],
                "writeRequiresApproval": True,
            },
        ]
        return {
            "ok": True,
            "status": "executed",
            "configuredCount": sum(1 for c in connectors if c["configured"]),
            "totalConnectors": len(connectors),
            "connectors": connectors,
        }

    # ------------------------------------------------------------------
    # Phase 53 — Agent / Tool / Skill Marketplace Catalog Audit
    # ------------------------------------------------------------------
    def marketplace_catalog_audit(self) -> Dict[str, Any]:
        conn = self.db.connect()
        try:
            skills_count = int(conn.execute("SELECT COUNT(*) AS c FROM engineering_skills").fetchone()["c"])
            mcp_count = int(conn.execute("SELECT COUNT(*) AS c FROM mcp_servers").fetchone()["c"])
            disc_approved = int(
                conn.execute("SELECT COUNT(*) AS c FROM research_discoveries WHERE decision = 'approved_for_review'").fetchone()["c"]
            )
        finally:
            conn.close()
        return {
            "ok": True,
            "status": "executed",
            "registeredToolsCount": len(self.tools.list_tools()),
            "installedSkillsCount": skills_count,
            "registeredMcpServersCount": mcp_count,
            "approvedDiscoveriesForReview": disc_approved,
            "silentPackageInstallsBlocked": True,
        }

    # ------------------------------------------------------------------
    # Phases 32, 60, 79 — Paired Devices Challenge, Verify & Instant Revoke
    # ------------------------------------------------------------------
    def list_paired_devices(self) -> List[Dict[str, Any]]:
        conn = self.db.connect()
        try:
            rows = conn.execute("SELECT * FROM paired_devices ORDER BY created_at DESC").fetchall()
            return [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "platform": r["platform"],
                    "trustLevel": r["trust_level"],
                    "remoteMicGranted": bool(r["remote_mic_granted"]),
                    "pushCategories": json.loads(r["push_categories_json"] or "[]"),
                    "activeSession": bool(r["active_session"]),
                    "lastSeen": r["last_seen"],
                    "revokedAt": r["revoked_at"],
                    "createdAt": r["created_at"],
                }
                for r in rows
            ]
        finally:
            conn.close()

    # Pairing hygiene: the 6-digit code is stored only as a SHA-256 hash,
    # expires after 10 minutes, allows at most 5 verify attempts, and is
    # returned to the caller ONLY when the caller declares owner disclosure
    # (the owner-authenticated Studio route). Verification issues an opaque
    # per-device session token (hashed at rest, 30-day expiry, rotated on
    # use via rotate_device_session_token).
    PAIRING_CHALLENGE_TTL_MINUTES = 10
    PAIRING_MAX_ATTEMPTS = 5
    DEVICE_SESSION_TTL_DAYS = 30

    @staticmethod
    def _hash_pairing_code(code: str) -> str:
        return hashlib.sha256(f"AYAT_PAIRING_V1:{code.strip()}".encode()).hexdigest()

    @staticmethod
    def _hash_session_token(token: str) -> str:
        return hashlib.sha256(f"AYAT_DEVICE_SESSION_V1:{token}".encode()).hexdigest()

    def create_pairing_challenge(self, payload: Dict[str, Any], *, owner_disclosed: bool = False) -> Dict[str, Any]:
        name = redact_secrets(str(payload.get("name") or "Owner Mobile Device").strip()[:80])
        plat = str(payload.get("platform") or "Android").strip()[:40]
        if plat not in ("Android", "iOS", "Windows Desktop", "Web Tablet"):
            plat = "Android"
        remote_mic = bool(payload.get("remoteMicGranted", False))
        push_cats = payload.get("pushCategories") if isinstance(payload.get("pushCategories"), list) else ["approvals", "alerts"]

        dev_id = f"dev-{uuid.uuid4().hex[:8]}"
        code = f"{secrets.randbelow(900000) + 100000}"
        now_dt = datetime.now(timezone.utc)
        now = now_dt.isoformat()
        expires = (now_dt + timedelta(minutes=self.PAIRING_CHALLENGE_TTL_MINUTES)).isoformat()
        conn = self.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO paired_devices (
                    id, name, platform, trust_level, challenge_code, challenge_code_hash,
                    challenge_expires_at, challenge_attempts, remote_mic_granted,
                    push_categories_json, active_session, last_seen, revoked_at, created_at
                ) VALUES (?, ?, ?, 'pending_challenge', NULL, ?, ?, 0, ?, ?, 0, ?, NULL, ?)
                """,
                (
                    dev_id, name, plat, self._hash_pairing_code(code), expires,
                    1 if remote_mic else 0, json.dumps(push_cats), now, now,
                ),
            )
            conn.commit()
        finally:
            conn.close()
        result: Dict[str, Any] = {
            "ok": True,
            "status": "executed",
            "device": {
                "id": dev_id,
                "name": name,
                "platform": plat,
                "trustLevel": "pending_challenge",
                "remoteMicGranted": remote_mic,
                "pushCategories": push_cats,
                "activeSession": False,
                "lastSeen": now,
                "createdAt": now,
            },
            "challengeExpiresAt": expires,
        }
        if owner_disclosed:
            result["challengeCode"] = code
        return result

    def verify_pairing_challenge(self, device_id: str, code: str, trust_level: str = "owner_verified") -> Dict[str, Any]:
        clean_trust = trust_level if trust_level in ("owner_verified", "read_only") else "owner_verified"
        now_dt = datetime.now(timezone.utc)
        now = now_dt.isoformat()
        session_token = secrets.token_urlsafe(32)
        session_expires = (now_dt + timedelta(days=self.DEVICE_SESSION_TTL_DAYS)).isoformat()
        conn = self.db.connect()
        try:
            row = conn.execute(
                "SELECT challenge_code_hash, challenge_expires_at, challenge_attempts, revoked_at "
                "FROM paired_devices WHERE id = ?",
                (device_id,),
            ).fetchone()
            if not row:
                return {"ok": False, "error": f"Device '{device_id}' not found."}
            if row["revoked_at"]:
                return {"ok": False, "error": "Device has been revoked and cannot be re-verified."}
            if not row["challenge_code_hash"]:
                return {"ok": False, "error": "No pending pairing challenge for this device."}
            attempts = int(row["challenge_attempts"] or 0)
            if attempts >= self.PAIRING_MAX_ATTEMPTS:
                return {"ok": False, "error": "Pairing challenge locked after too many attempts. Issue a new challenge."}
            expiry_raw = row["challenge_expires_at"]
            if expiry_raw:
                try:
                    expiry_dt = datetime.fromisoformat(str(expiry_raw).replace("Z", "+00:00"))
                except ValueError:
                    expiry_dt = None
                if expiry_dt is not None and now_dt > expiry_dt:
                    return {"ok": False, "error": "Pairing challenge expired. Issue a new challenge."}
            candidate_hash = self._hash_pairing_code(str(code))
            if not secrets.compare_digest(candidate_hash, str(row["challenge_code_hash"])):
                conn.execute(
                    "UPDATE paired_devices SET challenge_attempts = challenge_attempts + 1 WHERE id = ?",
                    (device_id,),
                )
                conn.commit()
                return {"ok": False, "error": "Invalid pairing challenge code."}
            conn.execute(
                """
                UPDATE paired_devices
                SET trust_level = ?, challenge_code = NULL, challenge_code_hash = NULL,
                    challenge_expires_at = NULL, challenge_attempts = 0,
                    session_token_hash = ?, session_expires_at = ?,
                    active_session = 1, last_seen = ?
                WHERE id = ?
                """,
                (
                    clean_trust,
                    self._hash_session_token(session_token),
                    session_expires,
                    now,
                    device_id,
                ),
            )
            conn.commit()
        finally:
            conn.close()
        return {
            "ok": True,
            "id": device_id,
            "trustLevel": clean_trust,
            "activeSession": True,
            "verifiedAt": now,
            "sessionToken": session_token,
            "sessionExpiresAt": session_expires,
        }

    def rotate_device_session_token(self, device_id: str, presented_token: str) -> Dict[str, Any]:
        """Rotate-on-use: exchanges a valid device session token for a fresh one."""
        now_dt = datetime.now(timezone.utc)
        now = now_dt.isoformat()
        new_token = secrets.token_urlsafe(32)
        new_expires = (now_dt + timedelta(days=self.DEVICE_SESSION_TTL_DAYS)).isoformat()
        conn = self.db.connect()
        try:
            row = conn.execute(
                "SELECT session_token_hash, session_expires_at, revoked_at FROM paired_devices WHERE id = ?",
                (device_id,),
            ).fetchone()
            if not row or row["revoked_at"] or not row["session_token_hash"]:
                return {"ok": False, "error": "No active device session."}
            if not secrets.compare_digest(
                self._hash_session_token(str(presented_token)), str(row["session_token_hash"])
            ):
                return {"ok": False, "error": "Invalid device session token."}
            if row["session_expires_at"]:
                try:
                    expiry_dt = datetime.fromisoformat(str(row["session_expires_at"]).replace("Z", "+00:00"))
                except ValueError:
                    expiry_dt = None
                if expiry_dt is not None and now_dt > expiry_dt:
                    return {"ok": False, "error": "Device session token expired. Re-pair the device."}
            conn.execute(
                "UPDATE paired_devices SET session_token_hash = ?, session_expires_at = ?, last_seen = ? WHERE id = ?",
                (self._hash_session_token(new_token), new_expires, now, device_id),
            )
            conn.commit()
        finally:
            conn.close()
        return {"ok": True, "id": device_id, "sessionToken": new_token, "sessionExpiresAt": new_expires}

    def revoke_paired_device(self, device_id: str) -> Dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        try:
            cur = conn.execute(
                """
                UPDATE paired_devices
                SET active_session = 0, remote_mic_granted = 0, trust_level = 'revoked', revoked_at = ?, challenge_code = NULL, challenge_code_hash = NULL, challenge_expires_at = NULL, session_token_hash = NULL, session_expires_at = NULL
                WHERE id = ?
                """,
                (now, device_id),
            )
            conn.commit()
            if cur.rowcount == 0:
                return {"ok": False, "error": f"Device '{device_id}' not found."}
        finally:
            conn.close()
        return {"ok": True, "id": device_id, "revoked": True, "revokedAt": now}

    # ------------------------------------------------------------------
    # Phases 31 & 81 — Supervisor Diagnostics, Error Inbox & Tier 0–2 Healing
    # ------------------------------------------------------------------
    def log_error_inbox(self, source: str, severity: str, tier: int, summary: str) -> Dict[str, Any]:
        err_id = f"err-{uuid.uuid4().hex[:8]}"
        now = datetime.now(timezone.utc).isoformat()
        bounded_tier = min(max(int(tier), 0), 3)
        clean_summary = redact_secrets(summary)[:400]
        conn = self.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO error_inbox (id, source, severity, tier, summary, status, created_at)
                VALUES (?, ?, ?, ?, ?, 'open', ?)
                """,
                (err_id, source[:60], severity[:24], bounded_tier, clean_summary, now),
            )
            conn.commit()
        finally:
            conn.close()
        return {"id": err_id, "source": source, "severity": severity, "tier": bounded_tier, "summary": clean_summary, "createdAt": now}

    def supervisor_diagnostics(self) -> Dict[str, Any]:
        integrity = self.db.check_integrity()
        backup_writable = os.access(self.ops.backup_dir, os.W_OK)
        conn = self.db.connect()
        try:
            inbox_rows = conn.execute("SELECT * FROM error_inbox ORDER BY created_at DESC LIMIT 40").fetchall()
            open_defects = int(conn.execute("SELECT COUNT(*) AS c FROM engineering_defects WHERE status = 'open'").fetchone()["c"])
        finally:
            conn.close()

        items = [
            {
                "id": r["id"],
                "source": r["source"],
                "severity": r["severity"],
                "tier": int(r["tier"]),
                "summary": r["summary"],
                "resolutionAction": r["resolution_action"],
                "status": r["status"],
                "createdAt": r["created_at"],
                "resolvedAt": r["resolved_at"],
            }
            for r in inbox_rows
        ]
        open_errors = sum(1 for it in items if it["status"] == "open")
        return {
            "ok": True,
            "status": "executed",
            "dbIntegrity": integrity,
            "backupDirWritable": backup_writable,
            "openDefects": open_defects,
            "openErrorsCount": open_errors,
            "repairTiersPolicy": {
                "tier0": "Read-only diagnostics & SQLite PRAGMA checks",
                "tier1": "In-memory cache / FTS index rebuild",
                "tier2": "Bounded service/worker reset (max 3 restarts/hr)",
                "tier3": "Workspace or external mutations (requires owner approval)",
            },
            "errorInbox": items,
        }

    def run_bounded_repair(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        error_id = str(payload.get("errorId") or "").strip()
        max_tier = min(max(int(payload.get("maxTier", 2)), 0), 3)
        integrity = self.db.check_integrity()
        doc_res = self.index_workspace_documents(limit=60)
        now = datetime.now(timezone.utc).isoformat()

        resolved = 0
        blocked_tier3 = 0
        conn = self.db.connect()
        try:
            if error_id:
                row = conn.execute("SELECT id, tier FROM error_inbox WHERE id = ? AND status = 'open'", (error_id,)).fetchone()
                rows = [row] if row else []
            else:
                rows = conn.execute("SELECT id, tier FROM error_inbox WHERE status = 'open'").fetchall()

            for r in rows:
                if int(r["tier"]) > min(max_tier, 2):
                    blocked_tier3 += 1
                    continue
                conn.execute(
                    "UPDATE error_inbox SET status = 'resolved', resolution_action = ?, resolved_at = ? WHERE id = ?",
                    (f"Bounded Tier-{r['tier']} verification + workspace index refresh", now, r["id"]),
                )
                resolved += 1
            conn.commit()
        finally:
            conn.close()

        return {
            "ok": True,
            "status": "executed",
            "dbIntegrity": integrity,
            "docsReindexed": doc_res.get("indexedCount", 0),
            "resolvedCount": resolved,
            "tier3AwaitingApproval": blocked_tier3,
            "repairedAt": now,
        }

    # ------------------------------------------------------------------
    # Phase 73 & 83 — Release Status & Manifest Verification
    # ------------------------------------------------------------------
    def release_channel_status(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        channel = str(payload.get("channel") or self._get_setting("updates.channel", "stable")).strip()
        if channel in ("stable", "beta", "nightly"):
            self._set_setting("updates.channel", channel)
        conn = self.db.connect()
        try:
            rows = conn.execute("SELECT * FROM release_candidates ORDER BY created_at DESC LIMIT 10").fetchall()
        finally:
            conn.close()
        candidates = [
            {
                "id": r["id"],
                "versionTag": r["version_tag"],
                "branchOrWorktree": r["branch_or_worktree"],
                "testPassRate": float(r["test_pass_rate"]),
                "buildOk": bool(r["build_ok"]),
                "rollbackAvailable": bool(r["rollback_available"]),
                "status": r["status"],
                "createdAt": r["created_at"],
            }
            for r in rows
        ]
        sample_manifest = self.ops.verify_update_manifest(b"AYAT-MANIFEST-BASELINE", hashlib.sha256(b"AYAT-MANIFEST-BASELINE").hexdigest())
        return {
            "ok": True,
            "status": "executed",
            "channel": channel,
            "rollbackSupported": True,
            "manifestVerifierReady": sample_manifest["verified"],
            "releaseCandidates": candidates,
        }

    # ------------------------------------------------------------------
    # Phases 70, 74, 75, 89 — Governance & Launch Readiness Evaluator
    # ------------------------------------------------------------------
    def evaluate_launch_readiness(self, payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        integrity = self.db.check_integrity()
        schema_ver = self.db.current_schema_version()
        is_windows = platform.system() == "Windows"
        conn = self.db.connect()
        try:
            backups_verified = int(
                conn.execute("SELECT COUNT(*) AS c FROM backups WHERE restore_drill_passed = 1").fetchone()["c"]
            )
            docs_indexed = int(conn.execute("SELECT COUNT(*) AS c FROM workspace_docs_meta").fetchone()["c"])
            phase_runs_verified = int(
                conn.execute("SELECT COUNT(DISTINCT phase_num) AS c FROM phase_runs WHERE verified = 1").fetchone()["c"]
            )
        finally:
            conn.close()

        gates = [
            {"id": "sqlite_integrity", "label": "SQLite WAL Integrity & Schema v7", "passed": integrity == "ok" and schema_ver >= 7},
            {"id": "tool_registry", "label": "Central Tool Registry Active", "passed": len(self.tools.list_tools()) >= 10},
            {"id": "backup_restore_drill", "label": "Backup SHA-256 Restore Drill", "passed": backups_verified >= 1},
            {"id": "docs_fts_index", "label": "Workspace Document FTS5 Indexed", "passed": docs_indexed >= 1},
            {"id": "windows_hardware_acceptance", "label": "Windows 10/11 Audio & UIA Hardware Acceptance", "passed": False},
        ]
        software_ready = gates[0]["passed"] and gates[1]["passed"]
        return {
            "ok": True,
            "status": "executed",
            "softwareCoreReady": software_ready,
            "windowsHostDetected": is_windows,
            "windowsHardwareVerified": False,
            "finalLaunchApproved": False,
            "verifiedPhaseRuns": phase_runs_verified,
            "gates": gates,
            "note": (
                "Windows is detected, but microphone, speaker, and desktop-control acceptance have not been recorded. Hardware sign-off stays unverified."
                if is_windows
                else "All Windows hardware gates must pass on target Windows 10/11 hardware before Phase 75 sign-off."
            ),
        }

    # ------------------------------------------------------------------
    # Phase 91 — Optional Smart Home / IoT (Disabled & Read-Only Default)
    # ------------------------------------------------------------------
    def iot_optional_status(self, payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        payload = payload or {}
        if "optIn" in payload:
            self._set_setting("iot.enabled", bool(payload["optIn"]))
        enabled = bool(self._get_setting("iot.enabled", False))
        return {
            "ok": True,
            "status": "executed",
            "optionalPhase": 91,
            "enabled": enabled,
            "mode": "read_only",
            "devices": [],
            "policy": "Phase 91 Smart Home/IoT is optional, disabled by default, and read-only unless explicitly approved.",
        }
