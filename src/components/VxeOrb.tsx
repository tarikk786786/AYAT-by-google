import { useEffect, useRef } from 'react';
import type { AppearanceConfig, VoiceState } from '../types/ayat.ts';

interface VxeOrbProps {
  voiceState: VoiceState;
  audioLevel: number;
  appearance: AppearanceConfig;
  size?: number;
  telemetry?: { cpuPercent?: number; ramPercent?: number; isSample?: boolean };
}

const ACCENT_RGB: Record<AppearanceConfig['accent'], [number, number, number]> = {
  cyan: [34, 211, 238],
  violet: [139, 92, 246],
  blue: [59, 130, 246],
};

const STATE_MODIFIERS: Record<
  VoiceState,
  { speed: number; pulse: number; overrideRgb?: [number, number, number]; label: string }
> = {
  idle: { speed: 0.7, pulse: 0.04, label: 'IDLE' },
  listening: { speed: 1.9, pulse: 0.14, overrideRgb: [34, 211, 238], label: 'LISTENING' },
  thinking: { speed: 2.3, pulse: 0.09, overrideRgb: [139, 92, 246], label: 'THINKING' },
  speaking: { speed: 2.6, pulse: 0.18, overrideRgb: [56, 189, 248], label: 'SPEAKING' },
  interrupting: { speed: 3.4, pulse: 0.24, overrideRgb: [251, 191, 36], label: 'BARGE-IN' },
  executing: { speed: 2.0, pulse: 0.11, overrideRgb: [59, 130, 246], label: 'EXECUTING' },
  completed: { speed: 0.9, pulse: 0.05, overrideRgb: [52, 211, 153], label: 'COMPLETED' },
  recovering: { speed: 1.6, pulse: 0.1, overrideRgb: [251, 191, 36], label: 'RECOVERING' },
  error: { speed: 0.4, pulse: 0.06, overrideRgb: [248, 113, 113], label: 'ERROR' },
  offline: { speed: 0.2, pulse: 0.01, overrideRgb: [100, 116, 139], label: 'OFFLINE' },
  reconnecting: { speed: 1.5, pulse: 0.08, overrideRgb: [251, 191, 36], label: 'RECONNECTING' },
};

export function VxeOrb({
  voiceState,
  audioLevel,
  appearance,
  size = 220,
  telemetry,
}: VxeOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const mod = STATE_MODIFIERS[voiceState];
    const [r, g, b] = mod.overrideRgb ?? ACCENT_RGB[appearance.accent];
    const glowFactor =
      appearance.glowIntensity === 'low' ? 0.45 : appearance.glowIntensity === 'high' ? 1.1 : 0.75;

    let rafId = 0;
    let phase = 0;
    let lastTs = performance.now();

    const drawFrame = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      if (!appearance.reducedMotion) {
        phase += dt * mod.speed;
      }

      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;
      const reactive = appearance.audioReactive ? Math.min(audioLevel, 1) * 0.24 : 0;
      const baseRadius = size * (appearance.orbLayout === 'compact_orb' ? 0.25 : 0.27);
      const dynamicRadius =
        baseRadius * (1 + Math.sin(phase * 2.2) * mod.pulse + reactive);

      // Restrained atmospheric radial glow
      const halo = ctx.createRadialGradient(cx, cy, dynamicRadius * 0.35, cx, cy, size * 0.48);
      halo.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.32 * glowFactor})`);
      halo.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${0.1 * glowFactor})`);
      halo.addColorStop(1, 'rgba(9, 11, 16, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.48, 0, Math.PI * 2);
      ctx.fill();

      // Command HUD telemetry ring arcs (subtle, non-minimal)
      if (appearance.orbLayout === 'command_hud' || appearance.orbLayout === 'avatar_core') {
        const ringR = size * 0.41;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();

        const cpuArc = ((telemetry?.cpuPercent ?? 18) / 100) * Math.PI * 0.85;
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.65)`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, -Math.PI * 0.75, -Math.PI * 0.75 + cpuArc);
        ctx.stroke();

        const ramArc = ((telemetry?.ramPercent ?? 42) / 100) * Math.PI * 0.85;
        ctx.strokeStyle = 'rgba(139, 92, 246, 0.55)';
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, Math.PI * 0.2, Math.PI * 0.2 + ramArc);
        ctx.stroke();
      }

      // Rotating inner harmonic ellipse
      if (appearance.orbLayout !== 'minimal') {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(phase * 0.6);
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.45)`;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.ellipse(0, 0, dynamicRadius * 1.28, dynamicRadius * 0.88, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Core orb sphere
      const coreGrad = ctx.createRadialGradient(
        cx - dynamicRadius * 0.28,
        cy - dynamicRadius * 0.28,
        dynamicRadius * 0.1,
        cx,
        cy,
        dynamicRadius,
      );
      coreGrad.addColorStop(0, `rgba(240, 249, 255, 0.92)`);
      coreGrad.addColorStop(0.38, `rgba(${r}, ${g}, ${b}, 0.85)`);
      coreGrad.addColorStop(1, `rgba(15, 23, 42, 0.95)`);

      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, dynamicRadius, 0, Math.PI * 2);
      ctx.fill();

      // Subtle avatar eye-band cue in avatar_core layout
      if (appearance.orbLayout === 'avatar_core') {
        ctx.fillStyle = 'rgba(9, 11, 16, 0.42)';
        ctx.beginPath();
        ctx.ellipse(cx - dynamicRadius * 0.28, cy - 2, 4, 5.5, 0, 0, Math.PI * 2);
        ctx.ellipse(cx + dynamicRadius * 0.28, cy - 2, 4, 5.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Orbiting particles (respecting toggle & reduced motion)
      if (appearance.particlesEnabled && appearance.orbLayout !== 'minimal') {
        const count = 8;
        for (let i = 0; i < count; i += 1) {
          const angle = phase * (0.55 + (i % 3) * 0.18) + (i * Math.PI * 2) / count;
          const dist = dynamicRadius * (1.22 + (i % 2) * 0.16);
          const px = cx + Math.cos(angle) * dist;
          const py = cy + Math.sin(angle) * dist;
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.35 + (i % 3) * 0.18})`;
          ctx.beginPath();
          ctx.arc(px, py, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!appearance.reducedMotion && document.visibilityState === 'visible') {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame(performance.now());

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !appearance.reducedMotion) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(drawFrame);
      } else {
        cancelAnimationFrame(rafId);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [voiceState, audioLevel, appearance, size, telemetry?.cpuPercent, telemetry?.ramPercent]);

  const meta = STATE_MODIFIERS[voiceState];

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      <canvas
        ref={canvasRef}
        style={{ width: size, height: size }}
        aria-label={`AYAT visual core status ${meta.label}`}
        className="block"
      />
      <div className="mt-1 flex items-center gap-2 text-xs font-mono tracking-wider text-slate-300">
        <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
        <span>VXE · {meta.label}</span>
      </div>
    </div>
  );
}
