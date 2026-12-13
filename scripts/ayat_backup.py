"""
scripts/ayat_backup.py — consistent local backup (blueprint MEM-004, §13).

    python scripts/ayat_backup.py [--out DIR] [--include-config]

Copies the durable runtime state into a timestamped folder:
  memory/long_term.json      prompt-facing memory
  memory/ayat.db (+ -wal)    SQLite memory/conversations (if created)
  memory/audit.log.jsonl     tamper-evident audit chain (if created)
  config/api_keys.json       ONLY with --include-config (it holds secrets)

The database is copied with sqlite3's online backup API, so a backup taken
while the app runs is transactionally consistent — unlike a raw file copy
of a WAL-mode database. Restore is deliberately boring: stop the app,
copy the files back, start it. `ayat_doctor.py` then verifies the audit
chain and settings came back intact.

Backups are local files for the owner to keep where they trust. Nothing
here uploads, syncs or phones home.
"""
from __future__ import annotations

import argparse
import shutil
import sqlite3
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _backup_sqlite(src: Path, dst: Path) -> bool:
    try:
        source = sqlite3.connect(f"file:{src}?mode=ro", uri=True)
        try:
            dest = sqlite3.connect(str(dst))
            try:
                source.backup(dest)
            finally:
                dest.close()
        finally:
            source.close()
        return True
    except Exception:
        return False


def make_backup(out_root: Path, include_config: bool = False) -> Path:
    stamp = time.strftime("%Y%m%d-%H%M%S")
    dest = out_root / f"ayat-backup-{stamp}"
    (dest / "memory").mkdir(parents=True, exist_ok=True)

    copied = []
    for name in ("long_term.json", "audit.log.jsonl"):
        src = ROOT / "memory" / name
        if src.exists():
            shutil.copy2(src, dest / "memory" / name)
            copied.append(name)
    db = ROOT / "memory" / "ayat.db"
    if db.exists() and _backup_sqlite(db, dest / "memory" / "ayat.db"):
        copied.append("ayat.db (consistent snapshot)")
    if include_config:
        cfg = ROOT / "config" / "api_keys.json"
        if cfg.exists():
            (dest / "config").mkdir(parents=True, exist_ok=True)
            shutil.copy2(cfg, dest / "config" / "api_keys.json")
            copied.append("config/api_keys.json (CONTAINS SECRETS)")

    (dest / "BACKUP.txt").write_text(
        f"AYAT backup {stamp}\n"
        f"Include the app stopped when restoring; then copy memory/ back.\n"
        f"Files: {', '.join(copied) or '(none found)'}\n",
        encoding="utf-8")
    return dest


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default=str(ROOT / "backups"),
                        help="backup root (default: <app>/backups)")
    parser.add_argument("--include-config", action="store_true",
                         help="also copy config/api_keys.json (holds secrets)")
    args = parser.parse_args(argv)
    dest = make_backup(Path(args.out), include_config=args.include_config)
    print(f"Backup written: {dest}")
    print("Restore: stop AYAT, copy memory/ back over the install, restart, "
          "then run scripts/ayat_doctor.py to verify.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
