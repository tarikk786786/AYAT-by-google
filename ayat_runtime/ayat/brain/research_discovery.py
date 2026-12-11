"""AYAT Autonomous Open-Source Research Discovery Service (Strict OSS License & SSRF Policy)."""

from __future__ import annotations

import ipaddress
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from ayat.db.database import AyatDatabase
from ayat.security.permissions import redact_secrets

ALLOWED_RESEARCH_HOSTS = ("api.github.com", "hn.algolia.com")
ALLOWED_OSS_LICENSES = {
    "MIT",
    "Apache-2.0",
    "BSD-2-Clause",
    "BSD-3-Clause",
    "ISC",
    "MPL-2.0",
    "Unlicense",
    "Zlib",
}
PAID_OR_PROPRIETARY_MARKERS = ("paid only", "enterprise license", "commercial subscription", "saas pricing")
VALID_DECISIONS = ("pending", "approved_for_review", "deferred", "rejected")


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req: Any, fp: Any, code: int, msg: str, headers: Any, newurl: str) -> Any:
        raise urllib.error.HTTPError(newurl, code, "HTTP redirects blocked on research requests (SSRF policy)", headers, fp)


def validate_research_url(url: str) -> Tuple[bool, str]:
    try:
        parsed = urllib.parse.urlparse(url.strip())
    except ValueError:
        return False, "Malformed research URL."
    if parsed.scheme != "https":
        return False, "Research API requests must strictly use HTTPS."
    host = (parsed.hostname or "").lower()
    if host not in ALLOWED_RESEARCH_HOSTS:
        return False, f"Blocked research host outside allowlist: {host}"
    try:
        ip_obj = ipaddress.ip_address(host)
        if ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local or ip_obj.is_reserved:
            return False, f"Blocked non-public IP: {host}"
    except ValueError:
        pass
    return True, url.strip()


class ResearchDiscoveryService:
    """Discovers verified open-source tools/repos from GitHub & HackerNews and persists in SQLite."""

    def __init__(self, db: AyatDatabase) -> None:
        self.db = db
        self._opener = urllib.request.build_opener(_NoRedirectHandler)

    def _fetch_json(self, url: str, headers: Dict[str, str], timeout_s: float = 8.0) -> Dict[str, Any]:
        ok, clean = validate_research_url(url)
        if not ok:
            raise PermissionError(clean)
        req = urllib.request.Request(clean, headers=headers, method="GET")
        with self._opener.open(req, timeout=timeout_s) as resp:
            return dict(json.loads(resp.read().decode("utf-8")))

    def list_discoveries(self, limit: int = 30) -> List[Dict[str, Any]]:
        safe_limit = min(max(int(limit), 1), 100)
        conn = self.db.connect()
        try:
            rows = conn.execute(
                "SELECT * FROM research_discoveries ORDER BY created_at DESC LIMIT ?",
                (safe_limit,),
            ).fetchall()
            return [
                {
                    "id": r["id"],
                    "title": r["title"],
                    "category": r["category"],
                    "sourceUrl": r["source_url"],
                    "score": int(r["score"]),
                    "license": r["license"],
                    "costPolicy": r["cost_policy"],
                    "summary": r["summary"],
                    "benchmarkNote": r["benchmark_note"],
                    "decision": r["decision"],
                    "topic": r["topic"],
                    "createdAt": r["created_at"],
                    "updatedAt": r["updated_at"],
                }
                for r in rows
            ]
        finally:
            conn.close()

    def decide_discovery(self, discovery_id: str, decision: str) -> Dict[str, Any]:
        clean = str(decision).strip().lower()
        if clean not in VALID_DECISIONS:
            return {"ok": False, "error": f"Invalid decision '{decision}'. Allowed: {', '.join(VALID_DECISIONS)}"}
        now = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        try:
            cur = conn.execute(
                "UPDATE research_discoveries SET decision = ?, updated_at = ? WHERE id = ?",
                (clean, now, discovery_id),
            )
            conn.commit()
            if cur.rowcount == 0:
                return {"ok": False, "error": f"Discovery '{discovery_id}' not found."}
            return {"ok": True, "id": discovery_id, "decision": clean, "updatedAt": now}
        finally:
            conn.close()

    def _score_and_filter_repo(self, repo: Dict[str, Any], topic: str) -> Optional[Dict[str, Any]]:
        license_info = repo.get("license") or {}
        spdx = str(license_info.get("spdx_id") or "").strip()
        if spdx not in ALLOWED_OSS_LICENSES:
            return None
        if bool(repo.get("archived")) or bool(repo.get("private")):
            return None

        desc = str(repo.get("description") or "").strip()
        lower_desc = desc.lower()
        if any(marker in lower_desc for marker in PAID_OR_PROPRIETARY_MARKERS):
            return None

        html_url = str(repo.get("html_url") or "")
        try:
            parsed_url = urllib.parse.urlparse(html_url)
        except ValueError:
            return None
        if (
            parsed_url.scheme != "https"
            or parsed_url.hostname != "github.com"
            or parsed_url.username
            or parsed_url.password
            or parsed_url.query
            or parsed_url.fragment
        ):
            return None

        stars = int(repo.get("stargazers_count") or 0)
        activity_bonus = 0
        activity_note = "GitHub activity date unavailable"
        pushed_at = str(repo.get("pushed_at") or "").strip()
        if pushed_at:
            try:
                pushed_dt = datetime.fromisoformat(pushed_at.replace("Z", "+00:00"))
                if pushed_dt.tzinfo is None:
                    pushed_dt = pushed_dt.replace(tzinfo=timezone.utc)
                days_since_push = max(0, (datetime.now(timezone.utc) - pushed_dt.astimezone(timezone.utc)).days)
                activity_note = f"Last push {pushed_dt.date().isoformat()}"
                if days_since_push <= 365:
                    activity_bonus = 6
                elif days_since_push <= 730:
                    activity_bonus = 2
                else:
                    activity_bonus = -5
            except ValueError:
                activity_note = "GitHub activity date could not be parsed"

        score = min(
            99,
            max(
                55,
                68
                + min(25, stars // 250)
                + (6 if spdx in ("MIT", "Apache-2.0") else 3)
                + activity_bonus,
            ),
        )
        full_name = str(repo.get("full_name") or repo.get("name") or "unknown/repo")
        lang = str(repo.get("language") or "Multi-language")
        now = datetime.now(timezone.utc).isoformat()

        return {
            "id": f"disc-gh-{repo.get('id', uuid.uuid4().hex[:8])}",
            "title": full_name,
            "category": "repository",
            "sourceUrl": html_url,
            "score": score,
            "license": spdx,
            "costPolicy": "free_open_source",
            "summary": desc or f"GitHub repository matching topic '{topic}'. SPDX license verified: {spdx}.",
            "benchmarkNote": (
                f"GitHub ★ {stars:,} · Language: {lang} · SPDX verified: {spdx} · {activity_note}. "
                "Repository license does not certify the cost or license of hosted services, model weights, "
                "datasets, or transitive dependencies."
            ),
            "decision": "pending",
            "topic": topic,
            "createdAt": now,
            "updatedAt": now,
        }

    def discover(self, topic: str = "silero vad piper tts fast mcp python") -> Dict[str, Any]:
        """Queries GitHub Search & HN Algolia, applies OSS license & free-cost filters, persists in SQLite."""
        clean_topic = topic.strip()[:140] or "local voice assistant python mcp"
        now = datetime.now(timezone.utc).isoformat()
        items: List[Dict[str, Any]] = []
        source_errors: List[str] = []

        gh_headers: Dict[str, str] = {
            "Accept": "application/vnd.github+json",
            "User-Agent": "AYAT-Discovery/1.0",
        }
        gh_token = os.environ.get("GITHUB_TOKEN", "").strip()
        if gh_token:
            gh_headers["Authorization"] = f"Bearer {gh_token}"

        try:
            q = urllib.parse.quote(f"{clean_topic} is:public archived:false")
            gh_data = self._fetch_json(
                f"https://api.github.com/search/repositories?q={q}&sort=stars&order=desc&per_page=6",
                headers=gh_headers,
            )
            for repo in gh_data.get("items") or []:
                if isinstance(repo, dict):
                    filtered = self._score_and_filter_repo(repo, clean_topic)
                    if filtered:
                        items.append(filtered)
        except Exception as exc:  # noqa: BLE001
            source_errors.append(f"GitHub Search: {redact_secrets(str(exc))}")

        try:
            hq = urllib.parse.quote(clean_topic)
            hn_data = self._fetch_json(
                f"https://hn.algolia.com/api/v1/search?query={hq}&tags=story&hitsPerPage=5",
                headers={"User-Agent": "AYAT-Discovery/1.0"},
            )
            known_ids = {str(item["id"]) for item in items}
            for hit in hn_data.get("hits") or []:
                if not isinstance(hit, dict):
                    continue
                url = str(hit.get("url") or "")
                title = str(hit.get("title") or "").strip()
                if not title:
                    continue

                try:
                    parsed = urllib.parse.urlparse(url)
                    path_parts = [part for part in parsed.path.strip("/").split("/") if part]
                except ValueError:
                    continue
                if (
                    parsed.scheme != "https"
                    or parsed.hostname != "github.com"
                    or parsed.username
                    or parsed.password
                    or parsed.query
                    or parsed.fragment
                    or len(path_parts) < 2
                    or not re.fullmatch(r"[A-Za-z0-9_.-]+", path_parts[0])
                    or not re.fullmatch(r"[A-Za-z0-9_.-]+", path_parts[1].removesuffix(".git"))
                    or path_parts[0] in (".", "..")
                    or path_parts[1] in (".", "..")
                ):
                    continue

                owner = path_parts[0]
                repository = path_parts[1].removesuffix(".git")
                repo_api_url = (
                    "https://api.github.com/repos/"
                    + urllib.parse.quote(owner, safe="")
                    + "/"
                    + urllib.parse.quote(repository, safe="")
                )
                try:
                    repo_data = self._fetch_json(repo_api_url, headers=gh_headers)
                except Exception as exc:  # noqa: BLE001
                    source_errors.append(
                        f"Skipped HN GitHub candidate {owner}/{repository}: "
                        f"repository metadata/license check failed ({redact_secrets(str(exc))})."
                    )
                    continue

                # HN is only a discovery signal. The real GitHub repository record must
                # independently pass the same SPDX, public, non-archived and cost-marker filters.
                verified = self._score_and_filter_repo(repo_data, clean_topic)
                if not verified:
                    source_errors.append(
                        f"Skipped HN GitHub candidate {owner}/{repository}: "
                        "repository is private/archived, has no approved SPDX license, or failed the free-code filter."
                    )
                    continue

                points = int(hit.get("points") or 0)
                verified["benchmarkNote"] += (
                    f" · HN signal: {points} points / {int(hit.get('num_comments') or 0)} comments. "
                    "HN popularity is not a substitute for license or maintenance verification."
                )
                if verified["id"] in known_ids:
                    for existing in items:
                        if existing["id"] == verified["id"]:
                            existing["benchmarkNote"] = verified["benchmarkNote"]
                            existing["score"] = max(int(existing["score"]), int(verified["score"]))
                            break
                    continue

                items.append(verified)
                known_ids.add(verified["id"])
        except Exception as exc:  # noqa: BLE001
            source_errors.append(f"HN Algolia: {redact_secrets(str(exc))}")

        if items:
            conn = self.db.connect()
            try:
                for it in items:
                    conn.execute(
                        """
                        INSERT INTO research_discoveries (
                            id, title, category, source_url, score, license, cost_policy,
                            summary, benchmark_note, decision, topic, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
                        ON CONFLICT(id) DO UPDATE SET
                            score=excluded.score,
                            summary=excluded.summary,
                            benchmark_note=excluded.benchmark_note,
                            topic=excluded.topic,
                            updated_at=excluded.updated_at
                        """,
                        (
                            it["id"],
                            it["title"],
                            it["category"],
                            it["sourceUrl"],
                            it["score"],
                            it["license"],
                            it["costPolicy"],
                            it["summary"],
                            it["benchmarkNote"],
                            it["topic"],
                            it["createdAt"],
                            it["updatedAt"],
                        ),
                    )
                conn.commit()
            finally:
                conn.close()

        persisted = self.list_discoveries(limit=30)
        if not items and source_errors:
            return {
                "ok": False,
                "status": "unavailable",
                "error": "; ".join(source_errors),
                "newDiscoveries": [],
                "discoveries": persisted,
            }

        return {
            "ok": True,
            "status": "completed",
            "topic": clean_topic,
            "discoveredCount": len(items),
            "warnings": source_errors,
            "newDiscoveries": items,
            "discoveries": persisted,
        }
