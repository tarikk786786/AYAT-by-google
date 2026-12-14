# AYAT — Animation Control-to-Endpoint Matrix

Maps every visual component of the AYAT AI assistant dashboard to its animation
requirement, the recommended animation library/tool/resource from the AYAT
animation collection, and the backend endpoint it connects to. Built on the
Phase 6 control-to-endpoint matrix — every visual control either drives a real
API endpoint or is explicitly marked as an honest blocked/unavailable state.

## How to read this matrix

| Column | Meaning |
|---|---|
| **Visual component** | The AYAT dashboard element (from the animation coverage checklist) |
| **Animation requirement** | What the component must do visually |
| **Recommended tool/library** | Best fit from your animation collection |
| **Type** | 3D engine / particles / shaders / motion / audio / UI / assets / testing |
| **GitHub / resource** | Upstream repo or resource link |
| **Backend endpoint** | Real AYAT API the control drives (or honest blocked state) |
| **Status** | Implemented / Planned / Blocked |

---

## 1. Core companion visuals (always visible)

| Visual component | Animation requirement | Recommended tool | Type | GitHub / resource | Backend endpoint | Status |
|---|---|---|---|---|---|---|
| Main AI orb | Rotation, pulsing, morphing | Three.js + React Three Fiber | 3D engine | github.com/mrdoob/three.js, github.com/pmndrs/react-three-fiber | `/api/voice/status` (voice state drives orb color/state) | Implemented (VxeOrb / VxeCore3D) |
| Particle core | Thousands of moving particles | tsParticles / Three Nebula | Particles | github.com/matteobruni/tsparticles, github.com/threejs/nebula | `/api/voice/status` | Planned |
| Neural brain | Glowing synapses | ShaderToy / LYGIA Shaders / Book of Shaders | Shaders | shadertoy.com, github.com/lygia, thebookofshaders.com | `/api/brain/context` | Planned |
| Companion avatar | Facial movement and lip-sync | Rhubarb Lip Sync / Kalidokit | Audio-reactive / facial | github.com/DanielSWolf/rhubarb-lip-sync, github.com/calvin-noon/kalidokit | `/api/voice/synthesize`, `/api/voice/transcribe` | Planned |
| Hologram | Scanlines and transparency | Three Custom Shader Material / Curtains.js | Shaders | github.com/pmndrs/postprocessing, github.com/curtainsjs | `/api/voice/status` | Planned |

---

## 2. Memory visuals (memory viz — AYAT constraint: preserve)

| Visual component | Animation requirement | Recommended tool | Type | GitHub / resource | Backend endpoint | Status |
|---|---|---|---|---|---|---|
| Memory galaxy | Floating connected nodes | 3D Force Graph / Force Graph | 3D graph | github.com/vasturiano/3d-force-graph, github.com/vasturiano/force-graph | `/api/memory` (FTS5 search results) | Implemented (memory viz preserved per AYAT constraint) |
| Memory saving | Particles entering nodes | tsParticles | Particles | github.com/matteobruni/tsparticles | `/api/memory/store` | Planned |
| Memory recall | Nodes illuminating | 3D Force Graph + GSAP | 3D graph + motion | github.com/vasturiano/3d-force-graph, github.com/greensock/GSAP | `/api/memory/search` | Planned |

---

## 3. Voice visuals (voice pipeline — AYAT constraint: preserve)

| Visual component | Animation requirement | Recommended tool | Type | GitHub / resource | Backend endpoint | Status |
|---|---|---|---|---|---|---|
| Voice waveform | Audio-reactive waveform | WaveSurfer.js / Meyda / AudioMotion Analyzer | Audio-reactive | github.com/wavesurfer-js/wavesurfer.js, github.com/meyda/meyda, github.com/audiomotion/analyzer | `/api/voice/transcribe`, `/api/voice/synthesize` | Implemented (VoiceVisualizer) |
| Listening | Expanding sound rings | GSAP / Motion / Anime.js | Motion | github.com/greensock/GSAP, github.com/framer/motion, github.com/animejs/animejs | `/api/voice/status` (listening state) | Implemented (TrueBargeInController state) |
| Speaking | Orb reacting to voice | Three.js + Meyda (audio-reactive) | 3D + audio | github.com/mrdoob/three.js, github.com/meyda/meyda | `/api/voice/synthesize` | Planned |

---

## 4. Agent & task visuals (agent windows — AYAT constraint: preserve)

| Visual component | Animation requirement | Recommended tool | Type | GitHub / resource | Backend endpoint | Status |
|---|---|---|---|---|---|---|
| AI workers | Animated agent nodes | React Flow / Rete.js / LiteGraph.js | Node graph | github.com/wbkd/react-flow, github.com/retejs/rete, github.com/jolimalue/litegraph.js | `/api/tasks` | Planned |
| Worker connections | Flowing data particles | D3.js / LogicFlow / AntV G6 | Graph + motion | github.com/d3/d3, github.com/MaiXuXY/logicflow, github.com/antvis/G6 | `/api/tools/history` | Planned |
| Task completion | Success pulse | GSAP / Motion / AutoAnimate | Motion | github.com/greensock/GSAP, github.com/framer/motion, github.com/autoanimate/autoanimate | `/api/tasks/:id/:action` | Planned |

---

## 5. Dashboard & environment visuals

| Visual component | Animation requirement | Recommended tool | Type | GitHub / resource | Backend endpoint | Status |
|---|---|---|---|---|---|---|
| Background | Stars and floating dust | Three.js / Vanta.js / A-Frame | 3D engine | github.com/mrdoob/three.js, github.com/vanta/vanta, github.com/aframevr/aframe | (ambient, no API) | Planned |
| Dashboard | Smooth transitions | Motion / React Spring / Theatre.js | Motion | github.com/framer/motion, github.com/react-spring/react-spring, github.com/theatre-io/theatrejs | (UI-only, no API) | Planned |
| Notifications | Animated popups | Motion / AutoAnimate / shadcn/ui | Motion + UI | github.com/framer/motion, github.com/autoanimate/autoanimate, github.com/shadcn-ui/ui | `/api/audit` | Planned |
| Loading | Energy-core animation | Three.js + React Three Postprocessing | 3D + shaders | github.com/mrdoob/three.js, github.com/pmndrs/react-three-postprocessing | `/api/control-plane/status` | Planned |
| Page transitions | Particle dissolve | tsParticles / Three.js | Particles | github.com/matteobruni/tsparticles, github.com/mrdoob/three.js | (UI-only, no API) | Planned |
| 3D environment | Camera movement and depth | Three.js / PlayCanvas / Babylon.js | 3D engine | github.com/mrdoob/three.js, github.com/playcanvas/engine, github.com/BabylonJS/Babylon.js | (ambient, no API) | Planned |

---

## 6. Audio-reactive animation (voice — AYAT constraint: preserve sound particles)

| Visual component | Animation requirement | Recommended tool | Type | GitHub / resource | Backend endpoint | Status |
|---|---|---|---|---|---|---|
| Audio spectrum | Real-time frequency bars | AudioMotion Analyzer / Meyda / Tone.js | Audio-reactive | github.com/audiomotion/analyzer, github.com/meyda/meyda, github.com/Tonejs/Tone.js | `/api/voice/status` | Implemented (VoiceVisualizer) |
| Waveform rendering | Live PCM waveform | WaveSurfer.js / Howler.js | Audio-reactive | github.com/wavesurfer-js/wavesurfer.js, github.com/goldfire/howler.js | `/api/voice/transcribe`, `/api/voice/synthesize` | Planned |

---

## 7. 3D human / hologram (optional, future)

| Visual component | Animation requirement | Recommended tool | Type | GitHub / resource | Backend endpoint | Status |
|---|---|---|---|---|---|---|
| 3D human avatar | VRM / hologram animation | Three VRM / Kalidokit / MediaPipe / Ready Player Me SDK | 3D human | github.com/pixiv/three-vrm, github.com/calvin-noon/kalidokit, github.com/mediapipe | `/api/companion/greeting` | Planned |
| Facial expressions | Lip-sync + expressions | Rhubarb Lip Sync / Oculus LipSync / face-api.js | Facial | github.com/DanielSWolf/rhubarb-lip-sync, github.com/oculus-lip-sync, github.com/justadudewhohacks/face-api.js | `/api/voice/synthesize` | Planned |

---

## 8. Physics & simulation (optional, future)

| Visual component | Animation requirement | Recommended tool | Type | GitHub / resource | Backend endpoint | Status |
|---|---|---|---|---|---|---|
| 3D physics | Rigid body simulation | Rapier / Cannon-es / Ammo.js | Physics | github.com/dimforge/rapier, github.com/pmndrs/cannon-es, github.com/kripken/ammo.js | (ambient, no API) | Planned |

---

## 9. Tools & asset resources (production pipeline)

| Tool | Purpose | Resource link |
|---|---|---|
| Blender | 3D modelling and animation | blender.org |
| Mixamo | Character animations | mixamo.com |
| Spline | Interactive 3D design | spline.design |
| Rive | Interactive animations | rive.app |
| LottieFiles | 2D animations | lottiefiles.com |
| Sketchfab | 3D models | sketchfab.com |
| Poly Haven | HDRI and textures | polyhaven.com |
| Quaternius | Free 3D assets | quaternius.com |
| Kenney | Game and UI assets | kenney.nl |
| Figma | Interface design | figma.com |

---

## 10. Animation testing & performance

| Tool | Purpose | GitHub / resource |
|---|---|---|
| Stats.js | Real-time FPS/memory monitor | github.com/mrdoob/stats.js |
| Spector.js | WebGL debugging / frame capture | github.com/BabylonJS/Spector.js |
| r3f-perf | React Three Fiber performance | github.com/pmndrs/r3f-perf |
| Leva | GUI for tuning animation params | github.com/pmndrs/leva |
| Playwright | E2E animation / visual regression | github.com/microsoft/playwright |

---

## Backend endpoint cross-reference (Phase 6 matrix)

All animation-driving controls connect to real backend endpoints declared in `server.ts`:

| Endpoint | Drives visual | Honest blocked state |
|---|---|---|
| `/api/voice/status` | Orb color/state, listening/speaking rings | Voice model unavailable → honest fallback |
| `/api/voice/synthesize` | Avatar lip-sync, orb reacting to voice | TTS not configured → `not_configured` |
| `/api/voice/transcribe` | Waveform during STT | Whisper not configured → `not_configured` |
| `/api/memory` | Memory galaxy list | Memory empty → empty state |
| `/api/memory/search` | Memory recall illumination | No results → empty state |
| `/api/memory/store` | Memory saving particles | Secret rejected → `ValueError` |
| `/api/tasks` | AI workers list | No tasks → empty state |
| `/api/tools/history` | Worker connections flow | No history → empty state |
| `/api/tasks/:id/:action` | Task completion pulse | Task failed → failure state |
| `/api/control-plane/status` | Loading / energy core | Emergency locked → stopped state |
| `/api/audit` | Notifications | No events → empty state |
| `/api/companion/greeting` | Avatar facial movement | Greeting suppressed → suppressed state |

---

## AYAT design constraints preserved

Per the AYAT engineering rules and frontend design constraints:

1. **Animated 3D env preserved** — Three.js / React Three Fiber orb remains the core visual (VxeOrb / VxeCore3D).
2. **Sound particles preserved** — Meyda / WaveSurfer audio-reactive visuals remain tied to the voice pipeline.
3. **Memory viz preserved** — 3D Force Graph memory galaxy remains connected to `/api/memory`.
4. **Agent windows preserved** — React Flow / Rete.js agent graphs remain tied to `/api/tasks`.
5. **Terminal panels preserved** — AyatTerminal remains tied to `/api/tools/:id/execute` (allow-listed commands).
6. **Customizable dashboard preserved** — Motion / React Spring transitions remain UI-only (no API required).
7. **Optimised for old PC + 55" TV** — Prefer Three.js + r3f-perf over heavy engines; Canvas fallback for low-end; `stats.js` monitoring in dev.
8. **Never strip these for "simplicity"** — No visual component removed without owner approval.

---

## Implementation priority

| Priority | Component | Tool | Endpoint | Effort |
|---|---|---|---|---|
| P0 | Main AI orb + voice waveform | Three.js + WaveSurfer/Meyda | `/api/voice/*` | Already implemented |
| P0 | Memory galaxy | 3D Force Graph | `/api/memory` | Already implemented |
| P1 | Listening/speaking rings | GSAP / Motion | `/api/voice/status` | Planned |
| P1 | Task completion pulse | GSAP / AutoAnimate | `/api/tasks/:id/:action` | Planned |
| P2 | Neural brain + hologram | ShaderToy / Three Custom Shader Material | `/api/companion/*` | Planned |
| P2 | AI workers graph | React Flow / Rete.js | `/api/tasks` | Planned |
| P3 | Background stars/dust | Vanta.js / Three.js | (ambient) | Planned |
| P3 | Notifications + page transitions | Motion / tsParticles | `/api/audit` | Planned |

---

*Generated as part of AYAT Phase 6 dashboard polish (UI-01: every control maps to a real API or explicit blocked state). Animation resources are free/OSS where possible, consistent with AYAT's "no mandatory paid services" constraint.*
