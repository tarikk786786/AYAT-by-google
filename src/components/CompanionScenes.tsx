import { useEffect, useRef, useState } from 'react';
import { useAyatStore } from '../store/useAyatStore.ts';
import type { VoiceState } from '../types/ayat.ts';
import './companion-scenes.css';

const SCENES = [
  ['circuit', 'Circuit Board'],
  ['radial', 'Radial Spectrum'],
  ['glyph', 'Glyph Portrait'],
  ['neural', 'Neural Map'],
] as const;
type Scene = typeof SCENES[number][0];

const CIRCUITS = Array.from({ length: 15 }, (_, index) => {
  const y = 44 + index * 23;
  const turn = 81 + (index % 4) * 35;
  const end = 152 + index * 8;
  return `M18 ${y} H${turn} L${turn + 36} ${end} H330`;
});
const NODES = [
  [107, 103], [238, 65], [400, 79], [577, 64], [699, 121],
  [172, 304], [310, 337], [502, 326], [666, 275],
];
const GLYPHS = '010110·AYAT·010001';

function SceneArtwork({ scene, title }: { scene: Scene; title: string }) {
  return (
    <svg viewBox="0 0 800 400" className="ayat-scene__art" role="img" aria-label={title}>
      <defs>
        <radialGradient id="ayat-scene-halo">
          <stop stopColor="#236753" stopOpacity=".65" />
          <stop offset="1" stopColor="#071012" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="400" cy="200" rx="335" ry="188" fill="url(#ayat-scene-halo)" />
      {scene === 'circuit' && (
        <>
          <g className="ayat-scene__traces">
            {CIRCUITS.map((d) => <path key={d} d={d} />)}
            {CIRCUITS.map((d) => <path key={d} d={d} transform="translate(800 400) rotate(180)" />)}
          </g>
          <rect x="330" y="147" width="140" height="106" rx="12" fill="#101d1b" stroke="currentColor" strokeWidth="2" />
          <text x="400" y="209" className="ayat-scene__name">AYAT</text>
        </>
      )}
      {scene === 'radial' && (
        <>
          {[61, 93, 164].map((radius) => <circle key={radius} cx="400" cy="200" r={radius} fill="none" stroke="currentColor" opacity=".24" />)}
          <g className="ayat-scene__spectrum">
            {Array.from({ length: 64 }, (_, i) => (
              <line key={i} x1="400" y1="100" x2="400" y2={91 - (i * 17 % 42)}
                transform={`rotate(${i * 360 / 64} 400 200)`} opacity={.38 + (i % 5) * .12} />
            ))}
          </g>
          <text x="400" y="207" className="ayat-scene__name">AYAT</text>
        </>
      )}
      {scene === 'glyph' && (
        <>
          <g className="ayat-scene__glyphs">
            {Array.from({ length: 17 }, (_, column) => (
              <text key={column} x={56 + column * 43} y="38" opacity={.17 + (column % 4) * .09}>
                {Array.from({ length: 13 }, (_, row) => (
                  <tspan key={row} x={56 + column * 43} dy={24}>{GLYPHS[(row * 3 + column * 7) % GLYPHS.length]}</tspan>
                ))}
              </text>
            ))}
          </g>
          <g transform="translate(400 200)" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M-89-36 0-110 88-36 76 42 0 101-76 42Z" />
            <path d="M-54-15h29m50 0h29M0-7l-8 27h14" strokeLinecap="round" />
            <ellipse className="ayat-scene__mouth" cx="0" cy="51" rx="22" ry="4" />
          </g>
        </>
      )}
      {scene === 'neural' && (
        <>
          <g className="ayat-scene__traces">
            {NODES.map(([x, y]) => <path key={x} d={`M400 200 Q${400 + (x - 400) * .35} ${y} ${x} ${y}`} />)}
            {NODES.map(([x, y], i) => <path key={`edge-${x}`} d={`M${x} ${y} L${NODES[(i + 1) % NODES.length].join(' ')}`} opacity=".27" />)}
          </g>
          {NODES.map(([x, y], i) => <circle key={x} cx={x} cy={y} r={8 + i % 4} fill="currentColor" opacity={.4 + (i % 3) * .2} />)}
          <circle cx="400" cy="200" r="53" fill="#122522" stroke="currentColor" strokeWidth="2" />
          <text x="400" y="208" className="ayat-scene__name">AYAT</text>
        </>
      )}
    </svg>
  );
}

interface CompanionScenesProps {
  state: VoiceState;
  readAudioLevel: () => number | undefined;
  reducedMotion: boolean;
  lowPower: boolean;
}

export default function CompanionScenes({ state, readAudioLevel, reducedMotion, lowPower }: CompanionScenesProps) {
  const [scene, setScene] = useState<Scene>(() => {
    try {
      const saved = localStorage.getItem('ayat-companion-scene');
      return SCENES.find(([id]) => id === saved)?.[0] ?? 'circuit';
    } catch {
      return 'circuit';
    }
  });
  const [expanded, setExpanded] = useState(false);
  const canvas = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const readLevel = useRef(readAudioLevel);
  readLevel.current = readAudioLevel;
  const title = SCENES.find(([id]) => id === scene)?.[1] ?? 'Circuit Board';
  const audioActive = state === 'listening' || state === 'speaking';

  useEffect(() => {
    if (expanded) dialog.current?.showModal();
  }, [expanded]);

  useEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    if (!audioActive || reducedMotion) {
      surface.style.setProperty('--ayat-scene-level', '0');
      return;
    }
    let frame = 0;
    let last = 0;
    let visible = true;
    const stop = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
    const sample = (now: number) => {
      if (now - last >= (lowPower ? 65 : 32)) {
        const level = readLevel.current() ?? useAyatStore.getState().audioLevel;
        surface.style.setProperty('--ayat-scene-level', Math.min(1, Math.max(0, level)).toFixed(3));
        last = now;
      }
      frame = requestAnimationFrame(sample);
    };
    const refresh = () => {
      stop();
      if (visible && !document.hidden) frame = requestAnimationFrame(sample);
    };
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      refresh();
    });
    observer?.observe(surface);
    document.addEventListener('visibilitychange', refresh);
    refresh();
    return () => {
      stop();
      observer?.disconnect();
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [audioActive, expanded, lowPower, reducedMotion]);

  const gallery = (
    <div className="ayat-scene" data-state={state} data-motion={reducedMotion ? 'off' : lowPower ? 'low' : 'normal'} ref={canvas}>
      <div className="ayat-scene__toolbar">
        <label>
          <span>Scene</span>
          <select aria-label="Scene" value={scene} onChange={(event) => {
            const selected = SCENES.find(([id]) => id === event.target.value);
            if (!selected) return;
            setScene(selected[0]);
            try {
              localStorage.setItem('ayat-companion-scene', selected[0]);
            } catch {
              // The selected scene remains available for the current session.
            }
          }}>
            {SCENES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <button type="button" ref={expanded ? undefined : expandButton} onClick={() => {
          if (expanded) dialog.current?.close();
          else setExpanded(true);
        }}>{expanded ? 'Exit cinema' : 'Cinema mode'}</button>
      </div>
      <SceneArtwork scene={scene} title={title} />
      <div className="ayat-scene__status"><span aria-hidden="true" />{state}</div>
    </div>
  );
  return expanded ? (
    <dialog ref={dialog} className="ayat-scene-dialog" aria-label="AYAT cinema view" onClose={() => {
      setExpanded(false);
      requestAnimationFrame(() => expandButton.current?.focus());
    }}>{gallery}</dialog>
  ) : gallery;
}
