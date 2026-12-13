# Unification Plan — one AYAT (AYAT-by-google)

**Decision (2026-12-13):** `tarikk786786/AYAT-by-google` is the single project.
Mark-LVIII / `ayat-repo` is a *reference lineage*, not a merge target.
Desktop AYAT-JARVIS (:8765) is a separate app and is no longer proxied.

## Licence law (non-negotiable)

- Upstream Mark-LVIII code: **CC BY-NC 4.0** — never copied into this repo.
  Concepts are reimplemented clean-room; the look/capabilities match, code doesn't.
- Reusable with notices (done, `THIRD_PARTY/`): MediaPipe face mesh (Apache-2.0),
  YuNet (MIT), SFace + MediaPipe Hands models (Apache-2.0).
- This repo stays MIT-leaning ($0 stack, licences annotated in
  `ayat_runtime/requirements.txt`).

## Already here (do NOT rebuild)

LLM router (9 providers, SSRF guard, circuit-breaker) · HMAC approvals +
control-plane budgets/emergency-stop · leased task/schedule worker · MCP
stdio+HTTP client · FTS5 memory · companion engine · backup/restore-drill ·
92-phase engine · evolve/factory sandbox · NDJSON daemon + FastAPI :8000 ·
React 19 Studio (33 screens, 0 failed requests live) · PySide6 desktop shell.

## Gap → port order (clean-room reimplementation, each slice tested live)

| # | Capability (Mark-LVIII-class) | Current state here | Port |
|---|---|---|---|
| 1 | Real Silero VAD inference | Energy-RMS fallback; `silero_vad` has no ONNX | `voice/vad_silero.py` (onnxruntime, model beside code) |
| 2 | openWakeWord wake word | Substring match stub | `voice/wake_word.py` (lazy, privacy toggle, honest unavailable) |
| 3 | Wireframe avatar + viseme lip-sync | **DONE 2026-12-14** — `WireframeAvatar.tsx` (5th mode in Companion Home): gold wireframe over Apache mesh, VoiceState posing, amplitude-driven jaw verts, blink/breathing, pause-on-hidden, orb fallback | Extend: phoneme visemes from TTS; expression presets |
| 4 | Face/hand models wired | Assets copied, unused | Optional CV features behind flags (YuNet/SFace/MediaPipe Hands) |
| 5 | Playwright browser control | Presence-check only | Real launch/navigate/extract behind approval gate |
| 6 | pywinauto full actions | `list_windows` real; rest blocked | Click/type/focus via UIA element targeting (never raw coords first) |
| 7 | Screen vision/OCR | Missing | Capture→describe pipeline (provider-gated, kill-switch) |
| 8 | Action tools parity (24) | 19 tools | Reimplement LOW/MED contracts first; HIGH only with confirm+undo |
| 9 | Dashboard groups missing here | music/smarthome/marketplace/observability absent | Add behind existing gateway patterns, honest states |
| 10 | Vector memory | FTS5 only | Optional embeddings adapter; FTS5 stays default |

## Rules per slice (from PDF blueprint + `ayat-designing` skill)

One authoritative Python brain · approval gate before consequential actions ·
every UI state from real events · Hinglish/Urdu spoken, English UI · low-power
defaults (lazy models, one renderer, pause-on-hide) · tests before "done".
