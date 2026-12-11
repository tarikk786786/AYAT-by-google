# AYAT Design System — Obsidian, Deep Emerald & Champagne Gold

## 1. Visual Identity & Aesthetic Direction

AYAT Studio embodies a **refined, dark-first private luxury technical console** tailored for a personal AI companion and autonomous engineering operating environment. Generic developer blues, neon cyan glows, and unanchored violet SaaS gradients were replaced across every shell frame, card, modal, 3D scene, chart, and topology canvas.

### Core Color Tokens (`src/index.css` & `src/components/ui/Primitives.tsx`)

| Token Role | Hex / Tailwind Token | Usage |
|---|---|---|
| Primary Canvas | `#0E1315` (Obsidian Ink) | Root background, recessed telemetry wells, terminal frames, code blocks |
| Elevated Surface | `#141A1D` (Deep Charcoal Slate) | Panels, sidebar, top header bar, modals, dropdown drawers |
| Architectural Primary | `#103B36` (Deep Emerald) | Primary selected states, active tabs, companion identity surfaces, 3D core aura |
| Luxury Accent | `#C5A46D` (Champagne Gold) | Primary call-to-action buttons, active orbital accents, key metrics, highlights |
| Typography Primary | `#F7F2E7` (Warm Ivory) | Headings, primary copy, active tab labels, high-contrast UI foreground |
| Semantic Signal | `emerald-300`, `amber-300`, `rose-300` | Live runtime health, explicit approval gates, emergency stop / rollback states |

---

## 2. Typography & Multilingual BiDi System (`index.html`, `src/index.css`, `src/components/BidiText.tsx`)

- **Display Headings**: `Cormorant Garamond` (applied to screen titles via `.font-display` and `TopBar.tsx` headings).
- **UI Body & Controls**: `Plus Jakarta Sans` (clean geometric legibility across dense multi-column workspaces).
- **Monospace Telemetry & Metrics**: `JetBrains Mono` with `tabular-nums` on counters, latencies, memory metrics, SHA-256 digests, and SQLite row counts.
- **Arabic Script (`.font-arabic`)**: `Noto Naskh Arabic` with `dir="rtl"` and `lang="ar"`.
- **Urdu Script (`.font-urdu`)**: `Noto Nastaliq Urdu` with `dir="rtl"` and `lang="ur"` and generous line height (`2.0`).
- **BiDi Isolation**: `BidiText.tsx` and `src/lib/bidiScript.ts` isolate inline Latin/brand/numeric tokens inside `<bdi dir="ltr">` so mixed RTL/LTR strings preserve punctuation and reading order without flipping.
- **Spoken Language Lock**: Written Arabic Naskh and Urdu Nastaliq display never alter the spoken TTS/STT contract, which remains strictly locked to **Hinglish** and **Urdu** across `ayat_runtime/ayat/config.py`, `src/lib/ayatClient.ts`, and `VoiceLabScreen.tsx`.

---

## 3. Spatial Architecture & Anti-Slop Discipline

- **3D Companion Core (`src/components/VxeCore3D.tsx`)**: Interactive Three.js WebGL optical core combining an emerald emissive inner sphere, translucent geometric cage, and champagne gold orbital rings that respond cleanly to `voiceState` and `audioLevel` with drag-orbit controls and zero fabricated fallback metrics.
- **2D Fallback / Orb (`src/components/VxeOrb.tsx`)**: Clean SVG/CSS state visualizer displaying live system telemetry only when genuinely reported.
- **Zero Pill Overload & Zero Fake States**: Status indicators use crisp `StatusToneText` and restrained bordered rectangles (`rounded-md` / `rounded-lg` / `rounded-xl`) with 1px translucent hairline dividers (`border-white/[0.08]`), removing floating telemetry clutter and placeholder data.
