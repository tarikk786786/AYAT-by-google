# AYAT Visual & Multi-Viewport Validation Report

## 1. Live Browser Inspection Summary (`playwright-cli`, Headless Chromium)

All visual and interactive checks were executed directly against the restarted production-parity Express + Vite + Python 3.11 server at `http://localhost:3000`.

### Viewport & Overflow Matrix

| Viewport | Screens Tested | Horizontal Overflow (`scrollWidth > innerWidth`) | Console Errors / Warnings | Result |
|---|---|---|---|---|
| `1920x1080` | Command Center & Navigation Shell | `false` (`sw: 1920, iw: 1920`) | `0 errors / 0 warnings` | PASS |
| `1440x900` | Command Center, Engineering Center (all tabs + Launch + Rollback), Conversation RTL Deck | `false` (`sw: 1440, iw: 1440`) | `0 errors / 0 warnings` | PASS |
| `1280x800` | Voice Laboratory & Conversation | `false` (`sw: 1280, iw: 1280`) | `0 errors / 0 warnings` | PASS |
| `390x844` | Mobile Responsive Command Center + Drawer Menu | `false` (`sw: 390, iw: 390`) | `0 errors / 0 warnings` | PASS |

---

## 2. Observed Visual & Functional Verifications

1. **Command Center (`1440x900` & `390x844`)**:
   - `VxeCore3D` Three.js WebGL scene rendered cleanly with emerald core sphere and champagne gold orbital rings (`canvases: 2`).
   - Status cards (`Provider Hub 1/14`, `92-Phase Spec 60/92`, `Task Worker 6 ticks -> 43 ticks`, `Gateway Host 1% CPU`) displayed live runtime values without synthetic fallbacks.
   - Mobile `390x844` cleanly collapsed the sidebar into the drawer toggle button and stacked the 3D core and Live Voice Session Dock with zero clipping or horizontal scroll.
2. **Engineering Center (`1440x900`)**:
   - Verified Architecture Brain metrics: `10 screens · 16 ui`, `86 active routes`, `22 files` Python runtime, `27 live WAL` SQLite tables, `20 active` coding agents, `26 versioned` disk skills, `$0 Free OSS` cost policy, `0` open AST/import defects.
   - Executed live `Scan Architecture & AST`, clicked `Execute Level 3 Cycle`, verified `Runs & Rollback (1)` increment, inspected `20 Agents (20)` and `Skill Library (26)` (`Evaluate` action), and clicked `Rollback` to confirm verified transition to `rolled_back`.
3. **Conversation RTL Deck & Multilingual Typography (`1440x900` & `1280x800`)**:
   - Opened the RTL Deck and verified `Noto Naskh Arabic` (`.font-arabic`, 2 elements) and `Noto Nastaliq Urdu` (`.font-urdu`, 3 elements) rendering along with `<bdi dir="ltr">` (`2` isolated Latin spans in mixed Arabic/Urdu phrases).
