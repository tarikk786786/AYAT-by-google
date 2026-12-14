# Licence & secrets rules

- AYAT-by-google is the only canonical repo. `docs/ONE_PROJECT.md` and
  `docs/UNIFICATION_PLAN.md` govern unification.
- Mark-LVIII upstream is **CC BY-NC 4.0**: reference/isolated only; clean-room
  behaviour-only ports; never copy code into AYAT-by-google. The stray
  `Mark-LVIII/` folder inside this repo is gitignored quarantine — never commit.
- Quarantined branch `feat/mark-lviii-blueprint-merge-2026-12-13` (@ebe6c4c):
  DO NOT MERGE, DO NOT PUSH. Its history contains `config/certs/jarvis.key`
  (compromised) — owner must rotate/revoke; never reuse that key.
- Never print, commit, or paste secrets/tokens. `.env` placeholders only.
  A GitHub PAT was pasted into chat on 2026-12-13 — owner action: revoke it.
- Secrets at runtime: Windows Credential Manager/DPAPI or `secrets_store`;
  DB holds references only; redact in logs/UI/reports.
- Push only to AYAT-by-google branches → PR. Never push to FatihMakes upstream.
