# AYAT — Security & Licence Audit (2026-12-14)

## Security controls (verified in code + live)
- Default-deny tiers (read_only/reversible/external/irreversible/admin);
  consequential actions need HMAC approval tokens bound to exact arguments
  (fingerprint_arguments); emergency lock short-circuits all execution.
- SSRF: provider URLs HTTPS + host allowlist; loopback/private/metadata
  blocked; redirects rejected; Ollama loopback-only (being removed, P0-2).
- Secrets: env/keyring only, never browser; redaction on errors/audit;
  tokens moved out of URLs to Bearer headers (P0-5); owner vault currently
  `protectionActive=false` (no passcode claimed) — gateway open on LAN
  bind 0.0.0.0:3000 by design for local host; flag for owner.
- Gateway binds 0.0.0.0 with HTTPS self-signed; plain-HTTP bytes now log
  + close instead of hanging (P0-1 fix).
- Browser reads re-check control-plane URL allowlist; playwright visible,
  lock-serialized, closed after each action.

## Licence posture
- Repo law (UNIFICATION_PLAN.md): Mark-LVIII upstream CC BY-NC 4.0 —
  concepts reimplemented clean-room, code never copied. Quarantined tree
  gitignored (`Mark-LVIII/`). THIRD_PARTY/ notices for Apache/MIT assets.
- Stack licences annotated in ayat_runtime/requirements.txt (MIT/BSD core;
  PySide6 LGPL dynamic; edge-tts kept optional GPL note). No paid/mandatory
  service introduced; COST-01 violated today only by dead default (P0-2).
- Sarvam/Azure/Gemini etc. are optional bring-your-own-key providers.
