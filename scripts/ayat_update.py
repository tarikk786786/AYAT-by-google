"""
scripts/ayat_update.py — the safe LOOP update pipeline, local half (blueprint §13).

    python scripts/ayat_update.py check     # status, branch, dirty files, tests?
    python scripts/ayat_update.py scan      # pip-audit if installed, else say so
    python scripts/ayat_update.py rollback <backup-dir>

This script NEVER merges, deploys or edits production code. It implements
the discover/assess/report stages of blueprint §13 and the file-restore
half of rollback; the approve/deploy stages stay with the owner (a diff
review and a git command), because "no silent production self-modification"
is a product rule, not a suggestion.

Rollback here restores RUNTIME STATE (memory/config from a backup made by
ayat_backup.py) — not source code. Code rollback is `git checkout <known-
good>` in the owner's own terminal, on purpose: an updater that rewrites
the tree it is running from is how installs get bricked.
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _git(*args: str) -> str:
    try:
        out = subprocess.run(["git", "-C", str(ROOT), *args],
                             capture_output=True, text=True, timeout=30)
        return (out.stdout or out.stderr or "").strip()
    except Exception as exc:
        return f"(git unavailable: {type(exc).__name__})"


def cmd_check() -> int:
    print("Repository:")
    print(f"  branch: {_git('rev-parse', '--abbrev-ref', 'HEAD')}")
    print(f"  head:   {_git('rev-parse', '--short', 'HEAD')}")
    status = _git("status", "--porcelain")
    print(f"  dirty:  {len(status.splitlines()) if status else 0} file(s)")
    if status:
        for line in status.splitlines()[:20]:
            print(f"    {line}")
    print("\nTests present:")
    found = sorted(str(p.relative_to(ROOT))
                   for p in ROOT.rglob("test_*.py")
                   if ".git" not in p.parts)
    for path in found[:20]:
        print(f"  {path}")
    if not found:
        print("  (none found — run tools/test_barge_in_performance.py style "
              "suites from the AYAT tree, or add tests/ here)")
    print("\nNext steps (owner-gated, in order): review diff -> run tests -> "
          "backup -> commit/push -> rollback point is the previous commit.")
    return 0


def cmd_scan() -> int:
    print("Dependency vulnerability scan:")
    try:
        out = subprocess.run([sys.executable, "-m", "pip_audit",
                              "-r", str(ROOT / "requirements.txt")],
                             capture_output=True, text=True, timeout=300)
        text = (out.stdout or "") + (out.stderr or "")
        print(text.strip() or "(pip-audit produced no output)")
        return 0 if out.returncode == 0 else 1
    except Exception as exc:
        print(f"  pip-audit not available ({type(exc).__name__}: {exc})")
        print("  Install for real scans: pip install pip-audit")
        print("  Also consider: OSV Scanner, Syft (SBOM), Grype (blueprint R22-R25).")
        return 0  # a report tool missing is not a failed scan


def cmd_rollback(backup: Path) -> int:
    src = backup / "memory"
    if not src.is_dir():
        print(f"No memory/ folder in {backup} — nothing to restore.",
              file=sys.stderr)
        return 1
    print("Rollback restores runtime state only (code rollback is git).")
    print("Stop AYAT first, then confirm with 'yes':")
    try:
        answer = input(f"Restore {src} -> {ROOT / 'memory'}? [y/N] ").strip().lower()
    except EOFError:
        answer = ""
    if answer not in ("y", "yes"):
        print("Aborted — nothing changed.")
        return 0
    dest = ROOT / "memory"
    dest.mkdir(parents=True, exist_ok=True)
    for item in src.iterdir():
        if item.is_file():
            shutil.copy2(item, dest / item.name)
            print(f"  restored memory/{item.name}")
    print("Done. Run scripts/ayat_doctor.py to verify the audit chain.")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("check", help="repo status + tests inventory")
    sub.add_parser("scan", help="pip-audit over requirements.txt")
    rb = sub.add_parser("rollback", help="restore runtime state from a backup")
    rb.add_argument("backup", help="directory made by ayat_backup.py")
    args = parser.parse_args(argv)
    if args.cmd == "check":
        return cmd_check()
    if args.cmd == "scan":
        return cmd_scan()
    return cmd_rollback(Path(args.backup))


if __name__ == "__main__":
    raise SystemExit(main())
