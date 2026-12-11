"""AYAT Self-Creating, Versioned & Isolated Skill Engine."""

from __future__ import annotations

import json
import re
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from ayat.db.database import AyatDatabase
from ayat.evolve.skill_catalog import BUILTIN_AYAT_SKILLS

SAFE_SKILL_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{2,56}$")
FORBIDDEN_SKILL_PATTERNS = (
    "rm -rf",
    "curl | sh",
    "wget | sh",
    "api_key=",
    "openai_api_key",
    "stripe",
    "paid_tier",
)


def _render_skill_markdown(spec: Dict[str, Any], version: int) -> str:
    name = str(spec["name"])
    domain = str(spec.get("domain", "general"))
    desc = str(spec.get("description", ""))
    activation = ", ".join(str(x) for x in spec.get("activation", []))
    context = str(spec.get("context", ""))
    permitted = "\n".join(f"- {x}" for x in spec.get("permitted", []))
    forbidden = "\n".join(f"- {x}" for x in spec.get("forbidden", []))
    expected_files = "\n".join(f"- `{x}`" for x in spec.get("expected_files", []))
    instructions = str(spec.get("instructions", ""))
    validation_cmd = str(spec.get("validation_cmd", ""))
    recovery = str(spec.get("recovery", ""))

    return "\n".join(
        [
            "---",
            f"name: {name}",
            f"description: {desc}",
            f"domain: {domain}",
            f"version: {version}",
            "license: Apache-2.0",
            "---",
            "",
            f"# {name} (v{version})",
            "",
            "## Activation Criteria",
            f"{activation or name}",
            "",
            "## Required Context",
            f"{context}",
            "",
            "## Permitted Operations",
            permitted or "- Read scoped files and verify locally",
            "",
            "## Forbidden Operations",
            forbidden or "- No paid external services or secret exfiltration",
            "",
            "## Expected Target Files",
            expected_files or "- `ayat_runtime/`",
            "",
            "## Execution Instructions",
            instructions,
            "",
            "## Validation Command",
            f"`{validation_cmd}`",
            "",
            "## Failure Recovery Procedure",
            recovery,
            "",
        ]
    )


class SkillCreationEngine:
    """Manages .agents/skills/ on disk + SQLite engineering_skills registry with versioning & isolated eval."""

    def __init__(self, db: AyatDatabase, workspace_root: Path, skills_root: Optional[Path] = None) -> None:
        self.db = db
        self.workspace_root = Path(workspace_root).resolve()
        self.skills_root = Path(skills_root).resolve() if skills_root else (self.workspace_root / ".agents" / "skills").resolve()
        self.skills_root.mkdir(parents=True, exist_ok=True)
        self.bootstrap_builtin_skills()

    def _safe_skill_dir(self, name: str) -> Path:
        clean = name.strip().lower()
        if not SAFE_SKILL_SLUG_RE.match(clean):
            raise ValueError(f"Invalid skill slug '{name}'. Must match ^[a-z0-9][a-z0-9-]{{2,56}}$.")
        candidate = (self.skills_root / clean).resolve()
        candidate.relative_to(self.skills_root)
        return candidate

    def bootstrap_builtin_skills(self) -> None:
        now = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        try:
            # Materialize all 25 AYAT native skills if missing on disk and sync SQLite
            for spec in BUILTIN_AYAT_SKILLS:
                name = str(spec["name"])
                sdir = self._safe_skill_dir(name)
                sdir.mkdir(parents=True, exist_ok=True)
                (sdir / "versions").mkdir(exist_ok=True)
                (sdir / "tests").mkdir(exist_ok=True)

                skill_md = sdir / "SKILL.md"
                v1_md = sdir / "versions" / "v1.md"
                spec_json = sdir / "tests" / "spec.json"

                if not skill_md.exists():
                    rendered = _render_skill_markdown(spec, version=1)
                    skill_md.write_text(rendered, encoding="utf-8")
                    if not v1_md.exists():
                        v1_md.write_text(rendered, encoding="utf-8")
                elif not v1_md.exists():
                    v1_md.write_text(skill_md.read_text(encoding="utf-8"), encoding="utf-8")

                if not spec_json.exists():
                    spec_json.write_text(
                        json.dumps(
                            {
                                "name": name,
                                "requiredSections": [
                                    "## Activation Criteria",
                                    "## Permitted Operations",
                                    "## Forbidden Operations",
                                    "## Execution Instructions",
                                    "## Validation Command",
                                    "## Failure Recovery Procedure",
                                ],
                                "expectedFiles": spec.get("expected_files", []),
                                "requireValidationCmd": True,
                            },
                            indent=2,
                        ),
                        encoding="utf-8",
                    )

                existing = conn.execute("SELECT id FROM engineering_skills WHERE name = ?", (name,)).fetchone()
                if not existing:
                    conn.execute(
                        """
                        INSERT INTO engineering_skills
                        (id, name, version, domain, path, activation_json, validation_cmd, pass_rate, run_count, status, updated_at)
                        VALUES (?, ?, 1, ?, ?, ?, ?, 1.0, 0, 'active', ?)
                        """,
                        (
                            f"skl-{uuid.uuid4().hex[:8]}",
                            name,
                            spec["domain"],
                            f".agents/skills/{name}/SKILL.md",
                            json.dumps(spec["activation"]),
                            spec["validation_cmd"],
                            now,
                        ),
                    )

            # Sync existing project-scoped frontend-design skill if present
            fe_md = self.skills_root / "frontend-design" / "SKILL.md"
            if fe_md.exists():
                existing_fe = conn.execute("SELECT id FROM engineering_skills WHERE name = 'frontend-design'").fetchone()
                if not existing_fe:
                    conn.execute(
                        """
                        INSERT INTO engineering_skills
                        (id, name, version, domain, path, activation_json, validation_cmd, pass_rate, run_count, status, updated_at)
                        VALUES (?, 'frontend-design', 1, 'ui-ux-design', '.agents/skills/frontend-design/SKILL.md', ?, 'npm run build && npm run lint', 1.0, 0, 'active', ?)
                        """,
                        (
                            f"skl-{uuid.uuid4().hex[:8]}",
                            json.dumps(["frontend-design", "emerald", "champagne gold", "anti-slop", "rtl"]),
                            now,
                        ),
                    )
            conn.commit()
        finally:
            conn.close()

    def list_skills(self) -> List[Dict[str, Any]]:
        conn = self.db.connect()
        try:
            rows = conn.execute(
                "SELECT * FROM engineering_skills ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, name ASC"
            ).fetchall()
            out: List[Dict[str, Any]] = []
            for r in rows:
                sdir = self.skills_root / str(r["name"])
                versions_dir = sdir / "versions"
                versions = sorted([p.stem for p in versions_dir.glob("v*.md")]) if versions_dir.exists() else ["v1"]
                out.append(
                    {
                        "id": r["id"],
                        "name": r["name"],
                        "version": int(r["version"]),
                        "versions": versions or [f"v{r['version']}"],
                        "domain": r["domain"],
                        "path": r["path"],
                        "activationKeywords": json.loads(r["activation_json"] or "[]"),
                        "validationCmd": r["validation_cmd"],
                        "passRate": round(float(r["pass_rate"]), 3),
                        "runCount": int(r["run_count"]),
                        "status": r["status"],
                        "updatedAt": r["updated_at"],
                    }
                )
            return out
        finally:
            conn.close()

    def get_skill_detail(self, name: str) -> Dict[str, Any]:
        sdir = self._safe_skill_dir(name)
        skill_md = sdir / "SKILL.md"
        if not skill_md.exists():
            return {"ok": False, "error": f"Skill '{name}' not found."}
        return {
            "ok": True,
            "name": name,
            "markdown": skill_md.read_text(encoding="utf-8"),
        }

    def select_skills_for_task(self, task_text: str, domain_hint: str = "", limit: int = 4) -> List[str]:
        tokens = set(re.findall(r"[a-z0-9-]+", f"{task_text} {domain_hint}".lower()))
        skills = self.list_skills()
        scored: List[tuple[float, str]] = []
        for sk in skills:
            if sk["status"] != "active":
                continue
            score = 0.0
            if sk["domain"] in tokens or any(part in tokens for part in sk["domain"].split("-")):
                score += 3.0
            for kw in sk["activationKeywords"]:
                kw_low = str(kw).lower()
                if kw_low in task_text.lower():
                    score += 2.5
                elif any(part in tokens for part in kw_low.split()):
                    score += 1.0
            if score > 0:
                score += float(sk["passRate"]) * 0.5
                scored.append((score, str(sk["name"])))

        scored.sort(key=lambda item: (-item[0], item[1]))
        chosen = [name for _score, name in scored[:limit]]
        if not chosen:
            chosen = ["ayat-self-coding", "ayat-test-automation"]
        elif "ayat-test-automation" not in chosen and len(chosen) < limit:
            chosen.append("ayat-test-automation")
        return chosen

    def create_custom_skill(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        name = str(payload.get("name", "")).strip().lower()
        domain = str(payload.get("domain", "custom")).strip().lower() or "custom"
        description = str(payload.get("description", "")).strip()
        instructions = str(payload.get("instructions", "")).strip()
        validation_cmd = str(payload.get("validationCmd") or "npm run test:unit").strip()
        activation = payload.get("activationKeywords") or [name, domain]
        if isinstance(activation, str):
            activation = [k.strip() for k in activation.split(",") if k.strip()]

        if not description or not instructions:
            return {"ok": False, "error": "Skill description and execution instructions are required."}

        combined_lower = f"{description} {instructions} {validation_cmd}".lower()
        for bad in FORBIDDEN_SKILL_PATTERNS:
            if bad in combined_lower:
                return {"ok": False, "error": f"Blocked unsafe or paid pattern in skill definition: '{bad}'."}

        sdir = self._safe_skill_dir(name)
        if (sdir / "SKILL.md").exists():
            return {"ok": False, "error": f"Skill '{name}' already exists. Use evolve instead."}

        sdir.mkdir(parents=True, exist_ok=True)
        (sdir / "versions").mkdir(exist_ok=True)
        (sdir / "tests").mkdir(exist_ok=True)

        spec = {
            "name": name,
            "domain": domain,
            "description": description,
            "activation": activation,
            "context": str(payload.get("context") or "Workspace root and targeted module files"),
            "permitted": list(payload.get("permitted") or ["inspect workspace", "patch staging sandbox", "run tests"]),
            "forbidden": list(payload.get("forbidden") or ["use paid APIs", "bypass auth", "hardcode fake results"]),
            "expected_files": list(payload.get("expectedFiles") or ["ayat_runtime/"]),
            "instructions": instructions,
            "validation_cmd": validation_cmd,
            "recovery": str(payload.get("recovery") or "Restore pre-patch snapshot and log failure lesson."),
        }

        rendered = _render_skill_markdown(spec, version=1)
        (sdir / "SKILL.md").write_text(rendered, encoding="utf-8")
        (sdir / "versions" / "v1.md").write_text(rendered, encoding="utf-8")
        (sdir / "tests" / "spec.json").write_text(
            json.dumps(
                {
                    "name": name,
                    "requiredSections": [
                        "## Activation Criteria",
                        "## Permitted Operations",
                        "## Forbidden Operations",
                        "## Execution Instructions",
                        "## Validation Command",
                        "## Failure Recovery Procedure",
                    ],
                    "expectedFiles": spec["expected_files"],
                    "requireValidationCmd": True,
                },
                indent=2,
            ),
            encoding="utf-8",
        )

        now = datetime.now(timezone.utc).isoformat()
        skill_id = f"skl-{uuid.uuid4().hex[:8]}"
        conn = self.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO engineering_skills
                (id, name, version, domain, path, activation_json, validation_cmd, pass_rate, run_count, status, updated_at)
                VALUES (?, ?, 1, ?, ?, ?, ?, 1.0, 0, 'active', ?)
                """,
                (
                    skill_id,
                    name,
                    domain,
                    f".agents/skills/{name}/SKILL.md",
                    json.dumps(activation),
                    validation_cmd,
                    now,
                ),
            )
            conn.commit()
        finally:
            conn.close()

        eval_res = self.evaluate_skill(name)
        return {"ok": True, "skill": eval_res.get("skill"), "evaluation": eval_res}

    def evaluate_skill(self, name: str) -> Dict[str, Any]:
        """Evaluates SKILL.md structure, safety boundaries, and isolated fixture spec on disk."""
        t0 = time.perf_counter()
        sdir = self._safe_skill_dir(name)
        skill_md = sdir / "SKILL.md"
        if not skill_md.exists():
            return {"ok": False, "error": f"Skill '{name}' not found."}

        md_text = skill_md.read_text(encoding="utf-8")
        spec_file = sdir / "tests" / "spec.json"
        spec = (
            json.loads(spec_file.read_text(encoding="utf-8"))
            if spec_file.exists()
            else {
                "requiredSections": ["## Design Direction", "## Strict Visual Discipline"],
                "expectedFiles": ["src/"],
                "requireValidationCmd": True,
            }
        )

        checks: List[Dict[str, Any]] = []
        has_frontmatter = md_text.startswith("---") and f"name: {name}" in md_text
        checks.append({"check": "yaml_frontmatter", "passed": has_frontmatter})

        for section in spec.get("requiredSections", []):
            checks.append({"check": f"section:{section}", "passed": section in md_text})

        unsafe_found = any(bad in md_text.lower() for bad in FORBIDDEN_SKILL_PATTERNS)
        checks.append({"check": "zero_paid_or_unsafe_directives", "passed": not unsafe_found})

        expected = spec.get("expectedFiles", [])
        if expected:
            any_exists = any((self.workspace_root / p.rstrip("/")).exists() for p in expected)
            checks.append({"check": "workspace_targets_exist", "passed": any_exists})

        passed_count = sum(1 for c in checks if c["passed"])
        pass_rate = round(passed_count / max(1, len(checks)), 3)
        duration_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        now = datetime.now(timezone.utc).isoformat()

        conn = self.db.connect()
        try:
            conn.execute(
                """
                UPDATE engineering_skills
                SET pass_rate = ?, run_count = run_count + 1, updated_at = ?,
                    status = CASE WHEN ? < 0.7 AND status = 'active' THEN 'needs_evolution' ELSE status END
                WHERE name = ?
                """,
                (pass_rate, now, pass_rate, name),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM engineering_skills WHERE name = ?", (name,)).fetchone()
        finally:
            conn.close()

        skill_row = (
            {
                "id": row["id"],
                "name": row["name"],
                "version": int(row["version"]),
                "domain": row["domain"],
                "path": row["path"],
                "passRate": round(float(row["pass_rate"]), 3),
                "runCount": int(row["run_count"]),
                "status": row["status"],
                "updatedAt": row["updated_at"],
            }
            if row
            else None
        )

        return {
            "ok": pass_rate >= 0.7,
            "name": name,
            "passRate": pass_rate,
            "durationMs": duration_ms,
            "checks": checks,
            "skill": skill_row,
        }

    def evolve_skill(
        self,
        name: str,
        improvement_note: str,
        action: str = "upgrade",
        target_version: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Preserves vN snapshot and upgrades to vN+1 (or retires/restores safely)."""
        sdir = self._safe_skill_dir(name)
        skill_md = sdir / "SKILL.md"
        if not skill_md.exists():
            return {"ok": False, "error": f"Skill '{name}' not found."}

        now = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        try:
            row = conn.execute("SELECT * FROM engineering_skills WHERE name = ?", (name,)).fetchone()
            if not row:
                return {"ok": False, "error": f"Skill '{name}' missing from SQLite registry."}
            current_ver = int(row["version"])
            old_pass_rate = float(row["pass_rate"])
        finally:
            conn.close()

        if action == "retire":
            conn = self.db.connect()
            try:
                conn.execute("UPDATE engineering_skills SET status = 'retired', updated_at = ? WHERE name = ?", (now, name))
                conn.commit()
            finally:
                conn.close()
            return {"ok": True, "name": name, "status": "retired", "version": current_ver}

        if action == "restore" and target_version is not None:
            snap = sdir / "versions" / f"v{int(target_version)}.md"
            if not snap.exists():
                return {"ok": False, "error": f"Snapshot v{target_version} does not exist."}
            skill_md.write_text(snap.read_text(encoding="utf-8"), encoding="utf-8")
            conn = self.db.connect()
            try:
                conn.execute(
                    "UPDATE engineering_skills SET version = ?, status = 'active', updated_at = ? WHERE name = ?",
                    (int(target_version), now, name),
                )
                conn.commit()
            finally:
                conn.close()
            eval_after = self.evaluate_skill(name)
            return {
                "ok": True,
                "name": name,
                "restoredVersion": int(target_version),
                "evaluation": eval_after,
            }

        # Standard upgrade path: archive current version -> write vN+1 -> benchmark -> auto-revert if degraded
        versions_dir = sdir / "versions"
        versions_dir.mkdir(exist_ok=True)
        prev_text = skill_md.read_text(encoding="utf-8")
        (versions_dir / f"v{current_ver}.md").write_text(prev_text, encoding="utf-8")

        next_ver = current_ver + 1
        updated_text = prev_text.replace(f"version: {current_ver}", f"version: {next_ver}")
        updated_text = updated_text.replace(f"(v{current_ver})", f"(v{next_ver})")
        note = improvement_note.strip() or f"Empirical refinement cycle at {now}"
        updated_text = updated_text.rstrip() + f"\n\n### Evolution Delta (v{next_ver})\n- {note}\n"

        skill_md.write_text(updated_text, encoding="utf-8")
        (versions_dir / f"v{next_ver}.md").write_text(updated_text, encoding="utf-8")

        eval_after = self.evaluate_skill(name)
        new_pass_rate = float(eval_after.get("passRate", 0.0))

        if new_pass_rate < old_pass_rate:
            # Regression protection: restore vN immediately
            skill_md.write_text(prev_text, encoding="utf-8")
            return {
                "ok": False,
                "reverted": True,
                "reason": f"v{next_ver} scored {new_pass_rate} < v{current_ver} {old_pass_rate}; preserved v{current_ver}.",
                "previousVersion": current_ver,
            }

        conn = self.db.connect()
        try:
            conn.execute(
                "UPDATE engineering_skills SET version = ?, status = 'active', updated_at = ? WHERE name = ?",
                (next_ver, now, name),
            )
            conn.commit()
        finally:
            conn.close()

        return {
            "ok": True,
            "name": name,
            "previousVersion": current_ver,
            "newVersion": next_ver,
            "previousPassRate": old_pass_rate,
            "newPassRate": new_pass_rate,
            "note": note,
        }
