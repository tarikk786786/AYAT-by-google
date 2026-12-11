---
name: frontend-design
description: Project-scoped AYAT luxury visual design and React + Vite + Three.js engineering standard pairing Deep Emerald, Champagne Gold, Warm Ivory, and Obsidian Charcoal with strict anti-slop discipline, RTL typography, and single-authority runtime data.
domain: ui-ux-design
version: 1
license: Apache-2.0
---

# AYAT Frontend Design Skill

## Design Direction & Palette
- **Primary Emerald**: `#103B36` (surface accents, active navigation highlights, Three.js optical crystal shell)
- **Deep Obsidian Canvas**: `#0B1012` / Charcoal Base `#171A1E` / Elevated Surface `#1E2328`
- **Champagne Gold**: `#C5A46D` (primary actions, key numerical focal accents, brushed anodized metallic gimbal rings)
- **Warm Ivory**: `#F7F2E7` (high-contrast editorial headings, primary text, core light highlights)
- **Muted Slate-Mist**: `#9AA5B1` (secondary labels, metadata, tabular readouts)
- **Semantic Statuses**: Emerald `#34D399` (healthy/verified), Amber `#F59E0B` (approval/caution), Crimson `#F43F5E` (error/emergency stop)

## Typography
- **Editorial Display**: `Cormorant Garamond` for `h1` titles, companion salutations, and control center mastheads.
- **UI & Structure**: `Plus Jakarta Sans` for buttons, panels, navigation, and structured forms.
- **Telemetry & Code**: `JetBrains Mono` with `tabular-nums` for latencies, token counts, ports, timestamps, and command logs.
- **Multilingual Written Scripts (RTL-ready)**: `Noto Naskh Arabic` (`.font-arabic`) and `Noto Nastaliq Urdu` (`.font-urdu`) with `<bdi dir="ltr">` isolation for embedded Latin tokens and timestamps. Spoken audio policy stays strictly Hinglish and Urdu.

## Strict Visual Discipline
1. Zero static pill badges or border-radius `9999px` tag clutter; use clean typographic metadata rows separated by `·` or `/`.
2. Zero decorative `animate-pulse` status dots or glowing gradient orbs.
3. Zero `border-l-4` accent callout strips or `//` snake-case comment section labels.
4. Zero fake or hardcoded telemetry (`?? 18`, synthetic sine waveforms when audio is silent, static health percentages).
5. Single-elevation crisp `1px` borders (`border-[#F7F2E7]/[0.08]`), `whitespace-nowrap shrink-0` buttons, clear `<= 5` metric focus cards per viewport fold.
6. Multi-viewport verified at `1920x1080`, `1440x900`, `1280x800`, and `390x844` with zero horizontal overflow.

## Validation Command
`npm run build && npm run lint`
