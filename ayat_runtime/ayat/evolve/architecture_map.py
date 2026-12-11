"""AYAT Autonomous Engineering Brain — Continuous Architecture Map & Real Defect Scanner."""

from __future__ import annotations

import ast
import json
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from ayat.db.database import AyatDatabase

EXPRESS_ROUTE_RE = re.compile(r"""app\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]""")
TS_LOCAL_IMPORT_RE = re.compile(r"""from\s+['"](\.[^'"]+)['"]""")
TODO_MARKER_RE = re.compile(r"\b(TODO_FAKE|MOCK_ONLY|FIXME_CRITICAL|STUB_UNWIRED)\b")

SKIP_DIRS = {"node_modules", "dist", ".git", "__pycache__", ".venv", "venv", "data", "backups", "worktrees"}


class ArchitectureBrain:
    """Indexes the entire AYAT repository, maps boundaries, and detects verifiable code defects."""

    def __init__(self, db: AyatDatabase, workspace_root: Path) -> None:
        self.db = db
        self.workspace_root = Path(workspace_root).resolve()

    def _safe_rel(self, path: Path) -> str:
        try:
            return path.resolve().relative_to(self.workspace_root).as_posix()
        except ValueError:
            return path.name

    def _iter_source_files(self, subdir: str, exts: tuple[str, ...]) -> List[Path]:
        base = (self.workspace_root / subdir).resolve()
        if not base.exists() or not base.is_dir():
            return []
        found: List[Path] = []
        for path in base.rglob("*"):
            if any(part in SKIP_DIRS for part in path.parts):
                continue
            if path.is_file() and path.suffix in exts:
                found.append(path)
        return sorted(found)

    def build_architecture_map(self) -> Dict[str, Any]:
        """Scans frontend, gateway, Python runtime, SQLite schema, dependencies, skills, and git status."""
        src_screens = [self._safe_rel(p) for p in self._iter_source_files("src/screens", (".tsx", ".ts"))]
        src_components = [self._safe_rel(p) for p in self._iter_source_files("src/components", (".tsx", ".ts"))]
        src_libs = [self._safe_rel(p) for p in self._iter_source_files("src/lib", (".tsx", ".ts"))]
        py_modules = [self._safe_rel(p) for p in self._iter_source_files("ayat_runtime/ayat", (".py",))]
        py_tests = [self._safe_rel(p) for p in self._iter_source_files("ayat_runtime/tests", (".py",))]

        routes: List[Dict[str, str]] = []
        server_path = self.workspace_root / "server.ts"
        if server_path.exists():
            server_text = server_path.read_text(encoding="utf-8", errors="ignore")
            for match in EXPRESS_ROUTE_RE.finditer(server_text):
                routes.append({"method": match.group(1).upper(), "path": match.group(2)})

        deps: Dict[str, int] = {"dependencies": 0, "devDependencies": 0}
        pkg_names: List[str] = []
        pkg_path = self.workspace_root / "package.json"
        if pkg_path.exists():
            try:
                pkg = json.loads(pkg_path.read_text(encoding="utf-8"))
                d = pkg.get("dependencies") or {}
                dd = pkg.get("devDependencies") or {}
                deps = {"dependencies": len(d), "devDependencies": len(dd)}
                pkg_names = sorted(list(d.keys()))[:20]
            except json.JSONDecodeError:
                pass

        conn = self.db.connect()
        try:
            tables = [
                str(r["name"])
                for r in conn.execute(
                    "SELECT name FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY name"
                ).fetchall()
            ]
        finally:
            conn.close()

        skills_dir = self.workspace_root / ".agents" / "skills"
        disk_skills = sorted([p.name for p in skills_dir.iterdir() if p.is_dir()]) if skills_dir.exists() else []

        return {
            "workspaceRoot": str(self.workspace_root),
            "gitPresent": (self.workspace_root / ".git").exists(),
            "schemaVersion": self.db.current_schema_version(),
            "sqliteTables": tables,
            "frontend": {
                "screens": src_screens,
                "components": src_components,
                "libs": src_libs,
            },
            "gateway": {
                "entry": "server.ts" if server_path.exists() else None,
                "routeCount": len(routes),
                "routes": routes[:80],
            },
            "pythonRuntime": {
                "moduleCount": len(py_modules),
                "modules": py_modules,
                "tests": py_tests,
            },
            "dependencies": deps,
            "topPackages": pkg_names,
            "installedDiskSkills": disk_skills,
            "scannedAt": datetime.now(timezone.utc).isoformat(),
        }

    def scan_defects(self) -> Dict[str, Any]:
        """Runs real static verification across Python AST, local TS imports, and structural anti-patterns."""
        findings: List[Dict[str, Any]] = []

        # 1. Python syntax AST verification
        for py_file in self._iter_source_files("ayat_runtime", (".py",)):
            rel = self._safe_rel(py_file)
            try:
                source = py_file.read_text(encoding="utf-8")
                ast.parse(source, filename=rel)
            except SyntaxError as exc:
                findings.append(
                    {
                        "category": "python_syntax_error",
                        "severity": "critical",
                        "filePath": rel,
                        "lineNum": exc.lineno or 1,
                        "summary": f"Python SyntaxError: {exc.msg}",
                    }
                )

        # 2. Local TypeScript / TSX import resolution verification
        for ts_file in self._iter_source_files("src", (".ts", ".tsx")):
            rel = self._safe_rel(ts_file)
            lines = ts_file.read_text(encoding="utf-8", errors="ignore").splitlines()
            for idx, line in enumerate(lines, start=1):
                for m in TS_LOCAL_IMPORT_RE.finditer(line):
                    target = m.group(1)
                    resolved = (ts_file.parent / target).resolve()
                    candidates = [
                        resolved,
                        resolved.with_suffix(".ts"),
                        resolved.with_suffix(".tsx"),
                        resolved / "index.ts",
                        resolved / "index.tsx",
                    ]
                    if not any(c.exists() for c in candidates):
                        findings.append(
                            {
                                "category": "broken_local_import",
                                "severity": "high",
                                "filePath": rel,
                                "lineNum": idx,
                                "summary": f"Unresolved local import '{target}'",
                            }
                        )
                if TODO_MARKER_RE.search(line):
                    findings.append(
                        {
                            "category": "stub_marker",
                            "severity": "medium",
                            "filePath": rel,
                            "lineNum": idx,
                            "summary": f"Incomplete marker detected in source: {line.strip()[:90]}",
                        }
                    )

        # 3. Check telemetry fallback anti-patterns in VxeOrb.tsx specifically
        orb_file = self.workspace_root / "src" / "components" / "VxeOrb.tsx"
        if orb_file.exists():
            orb_text = orb_file.read_text(encoding="utf-8", errors="ignore")
            if "?? 18" in orb_text or "?? 42" in orb_text:
                findings.append(
                    {
                        "category": "synthetic_telemetry_fallback",
                        "severity": "high",
                        "filePath": "src/components/VxeOrb.tsx",
                        "lineNum": 125,
                        "summary": "VxeOrb fabricates CPU/RAM percentages when live telemetry is unavailable.",
                    }
                )

        # 4. Check SQLite integrity
        integrity = self.db.check_integrity()
        if integrity != "ok":
            findings.append(
                {
                    "category": "sqlite_integrity",
                    "severity": "critical",
                    "filePath": "ayat_runtime/data/ayat.sqlite3",
                    "lineNum": 1,
                    "summary": f"SQLite integrity returned '{integrity}'",
                }
            )

        # Persist findings idempotently into engineering_defects
        now = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        try:
            active_keys = {(f["category"], f["filePath"], f["lineNum"]) for f in findings}
            existing_open = conn.execute(
                "SELECT id, category, file_path, line_num FROM engineering_defects WHERE status = 'open'"
            ).fetchall()

            for row in existing_open:
                key = (row["category"], row["file_path"], row["line_num"])
                if key not in active_keys:
                    conn.execute(
                        "UPDATE engineering_defects SET status = 'resolved', resolved_at = ? WHERE id = ?",
                        (now, row["id"]),
                    )

            existing_open_keys = {
                (r["category"], r["file_path"], r["line_num"]): r["id"]
                for r in conn.execute(
                    "SELECT id, category, file_path, line_num FROM engineering_defects WHERE status = 'open'"
                ).fetchall()
            }

            for f in findings:
                key = (f["category"], f["filePath"], f["lineNum"])
                if key not in existing_open_keys:
                    def_id = f"def-{uuid.uuid4().hex[:8]}"
                    conn.execute(
                        """
                        INSERT INTO engineering_defects (id, category, severity, file_path, line_num, summary, status, run_id, detected_at, resolved_at)
                        VALUES (?, ?, ?, ?, ?, ?, 'open', NULL, ?, NULL)
                        """,
                        (def_id, f["category"], f["severity"], f["filePath"], f["lineNum"], f["summary"], now),
                    )
            conn.commit()
        finally:
            conn.close()

        return {
            "ok": True,
            "openDefectsCount": len(findings),
            "defects": self.list_defects(),
            "scannedAt": now,
        }

    def list_defects(self, limit: int = 80) -> List[Dict[str, Any]]:
        conn = self.db.connect()
        try:
            rows = conn.execute(
                "SELECT * FROM engineering_defects ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END, detected_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [
                {
                    "id": r["id"],
                    "category": r["category"],
                    "severity": r["severity"],
                    "filePath": r["file_path"],
                    "lineNum": r["line_num"],
                    "summary": r["summary"],
                    "status": r["status"],
                    "runId": r["run_id"],
                    "detectedAt": r["detected_at"],
                    "resolvedAt": r["resolved_at"],
                }
                for r in rows
            ]
        finally:
            conn.close()
