import { useEffect, useRef } from 'react';
import { useAyatStore } from '../store/useAyatStore.ts';
import type { AppearanceConfig, VoiceState } from '../types/ayat.ts';

interface VoiceVisualizerProps {
  voiceState: VoiceState;
  audioLevel?: number;
  appearance: AppearanceConfig;
  frequencyData?: Uint8Array | null;
  height?: number;
  bars?: number;
}

const STATE_COLOR: Record<VoiceState, string> = {
  idle: '#C5A46D',
  listening: '#34d399',
  thinking: '#C5A46D',
  speaking: '#10b981',
  interrupting: '#fbbf24',
  executing: '#C5A46D',
  completed: '#34d399',
  recovering: '#f59e0b',
  error: '#f43f5e',
  offline: '#64748b',
  reconnecting: '#C5A46D',
};

const ACCENT_HEX: Record<AppearanceConfig['accent'], string> = {
  gold: '#C5A46D', // Champagne Gold — AYAT brand default
  emerald: '#2D8C78',
  ivory: '#F7F2E7',
  cyan: '#C5A46D', // legacy persisted value (rendered gold)
  violet: '#34d399', // legacy persisted value
  blue: '#E5C98B', // legacy persisted value
};

export function VoiceVisualizer({
  voiceState,
  audioLevel,
  appearance,
  frequencyData = null,
  height = 84,
  bars = 44,
}: VoiceVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ voiceState, audioLevel, appearance, frequencyData, bars });
  propsRef.current = { voiceState, audioLevel, appearance, frequencyData, bars };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    let lastTs = performance.now();

    const resize = () => {
      const parent = canvas.parentElement;
      let innerWidth = 320;
      if (parent) {
        const cs = getComputedStyle(parent);
        const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
        innerWidth = parent.clientWidth - padX;
      }
      const w = Math.max(Math.floor(innerWidth), 160);
      const dpr = Math.min(window.devicePixelRatio || 1, propsRef.current.appearance.lowPowerMode ? 1 : 1.5);
      canvas.width = w * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const draw = (now: number) => {
      const { voiceState: st, audioLevel: propLvl, appearance: app, frequencyData: freq, bars: barCount } =
        propsRef.current;
      const active = st === 'listening' || st === 'speaking' || st === 'interrupting';
      const frameInterval = 1000 / (app.lowPowerMode ? 15 : active ? 30 : 18);
      if (!app.reducedMotion && now - lastTs < frameInterval - 1) {
        if (document.visibilityState === 'visible') {
          rafId = requestAnimationFrame(draw);
        }
        return;
      }
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      const lvl = propLvl ?? useAyatStore.getState().audioLevel;

      const width = canvas.clientWidth || 160;
      ctx.clearRect(0, 0, width, height);

      const speed =
        st === 'interrupting'
          ? 6.2
          : st === 'speaking'
            ? 4.4
            : st === 'thinking'
              ? 3.2
              : st === 'listening'
                ? 2.8
                : 1.0;

      if (!app.reducedMotion) {
        phase += dt * speed;
      }

      const color = st === 'idle' ? ACCENT_HEX[app.accent] : STATE_COLOR[st] ?? '#22d3ee';
      const gap = width < 260 ? 2 : 3;
      const effectiveBars = Math.max(12, Math.min(barCount, Math.floor((width + gap) / (2 + gap))));
      const barWidth = Math.max(1.5, (width - gap * (effectiveBars - 1)) / effectiveBars);
      const centerY = height / 2;

      for (let i = 0; i < effectiveBars; i += 1) {
        let energy = st === 'offline' ? 0.05 : 0.08;
        if (freq && freq.length > 0) {
          const bin = Math.min(freq.length - 1, Math.floor((i / effectiveBars) * (freq.length * 0.65)));
          energy = Math.max(0.08, freq[bin] / 255);
        } else if (st !== 'offline' && st !== 'idle' && lvl > 0.01) {
          const norm = i / Math.max(effectiveBars - 1, 1);
          const windowBell = Math.sin(norm * Math.PI);
          energy = Math.min(1, Math.max(0.08, (0.1 + lvl * 0.85) * (0.45 + 0.55 * windowBell)));
        }

        const barHeight = Math.max(4, energy * (height - 14));
        const x = i * (barWidth + gap);
        const y = centerY - barHeight / 2;

        ctx.fillStyle = color;
        ctx.globalAlpha = 0.35 + energy * 0.65;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, Math.min(barWidth / 2, 3));
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (!app.reducedMotion && document.visibilityState === 'visible') {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw(performance.now());

    const onVis = () => {
      if (document.visibilityState === 'visible' && !propsRef.current.appearance.reducedMotion) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(draw);
      } else {
        cancelAnimationFrame(rafId);
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [height]);

  return (
    <div
      className="w-full overflow-hidden rounded-lg bg-[#0E1315] border border-white/[0.08] px-3 py-2"
      data-testid="voice-visualizer-wrap"
    >
      <canvas
        ref={canvasRef}
        aria-label={`Live voice spectrum visualizer (${voiceState})`}
        className="w-full block"
      />
    </div>
  );
}
