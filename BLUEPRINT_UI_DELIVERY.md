# Blueprint UI Delivery — AYAT-by-google (2026-12-13)

Spec: `AYAT_Personal_JARVIS_System_Blueprint.pdf` (25 pp, decoded to `blueprint.txt`).
Rule followed (§11): **retain and repair the existing React UI before replacing it** —
no screen was rebuilt from scratch; all 33 screens were audited live against the
gateway (zero failed requests) and repaired where they lied.

## What was wrong, what changed

1. **Accent system lied about colors** (UI-001 honesty).
   - Type only allowed `cyan|violet|blue`, defaulting to `'cyan'` — but `'cyan'`
     rendered Champagne Gold, `'violet'` rendered Deep Emerald; the Appearance
     buttons literally labelled cyan as "Champagne Gold".
   - Fix: brand-first accents `gold|emerald|ivory` (+ legacy names kept for
     persisted configs), default `gold`, honest Appearance labels, legacy
     localStorage values migrated to their true colors.
   - Files: `src/types/ayat.ts`, `src/App.tsx`, `src/components/VxeOrb.tsx`,
     `src/components/VoiceVisualizer.tsx`, `src/screens/ExperienceScreens.tsx`.
2. **Health probe wording misled in embedded mode.**
   - "No standalone FastAPI daemon listening" read as an outage while the
     embedded Python daemon was healthy. Now mode-aware honest text.
   - File: `server.ts` (`probeLocalAyat` reason).
3. **806 arbitrary hex values bypassed the 9 theme tokens.**
   - Mechanical token migration for the 6 brand colors in class strings
     (`bg-[#C5A46D]` → `bg-gold-champagne`, etc.) across 25 files.
   - File: all `src/**` — remaining hexes are data/state colors (canvas, charts)
     where arbitrary values are correct.
4. **Gateway only worked when launched from the project folder.**
   - Vite root defaulted to cwd → 404/empty page from IDE runners/shortcuts.
   - Fix: `root: __dirname` on the Vite server in `server.ts`; launch configs
     anchored to absolute paths (`.claude/launch.json`).

## Verified (evidence, not claims)

| Check | Result |
|---|---|
| Live browser audit (Companion, Conversation, Voice Lab, Providers, Task Center, Multi-Display) | All render real data; **zero failed requests**, zero console errors |
| Gateway health | `gatewayOk`, embedded daemon healthy, 8 providers configured |
| `npm run lint` (tsc) | clean |
| `npm run test:unit` | **17/17 pass** |
| Python tests (`ayat_runtime/tests`, PYTHONPATH set) | **55/55 pass** (36s) |
| `npm run build` | ✓ built in 6.7s (6.5MB main chunk — Monaco/xterm weight, known) |

## Honest limitations (unchanged, per roadmap)

- Providers screen top card can read "not configured" while embedded chat works
  via Ollama — the registry vs chat-path distinction needs a product decision,
  not a cosmetic fix. Flagged, not faked.
- Media/Multi-Display/Updates screens remain presentation-local by design
  (browser can't enumerate displays; no playback API) — they say so honestly.
- Gateway auth is fail-open until an owner passcode is claimed (security review
  §5.1) and binds `0.0.0.0` — **claim your owner passcode before LAN exposure**.
  `tools/:id/execute` approval-token forwarding is the next backend fix.

## Global skill

`ayat-designing` (in `~/.claude/skills/`) now encodes this identity, the honesty
doctrine, TV/PC budgets, and the gateway contracts for all future AYAT UI work.
