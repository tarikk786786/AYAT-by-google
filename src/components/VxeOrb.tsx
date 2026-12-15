import { useEffect, useRef } from 'react';
import { useAyatStore } from '../store/useAyatStore.ts';
import type { AppearanceConfig, VoiceState } from '../types/ayat.ts';

interface VxeOrbProps {
  voiceState: VoiceState;
  audioLevel?: number;
  appearance: AppearanceConfig;
  size?: number;
  companionMood?: string;
  telemetry?: { cpuPercent?: number; ramPercent?: number };
}

const ACCENT_RGB: Record<AppearanceConfig['accent'], [number, number, number]> = {
  gold: [197, 164, 109], // Champagne Gold #C5A46D — AYAT brand default
  emerald: [45, 140, 120], // Deep Emerald family
  ivory: [247, 242, 231], // Ivory Warm #F7F2E7
  cyan: [45, 140, 120], // legacy persisted value (rendered emerald)
  violet: [197, 164, 109], // legacy persisted value (rendered gold)
  blue: [52, 211, 153], // legacy persisted value (rendered mint)
};

const MOOD_RGB_TINTS: Record<string, [number, number, number]> = {
  happy: [45, 140, 120],
  excited: [197, 164, 109],
  affectionate: [212, 165, 141],
  caring: [42, 125, 108],
  curious: [76, 163, 141],
  playful: [52, 211, 153],
  shy: [184, 150, 104],
  empathetic: [45, 140, 120],
  concerned: [245, 158, 11],
  comforting: [16, 185, 129],
  calm: [16, 59, 54],
  focused: [25, 94, 84],
  thoughtful: [42, 125, 108],
  proud: [197, 164, 109],
  disappointed: [148, 163, 184],
  apologetic: [217, 119, 6],
  surprised: [247, 242, 231],
  romantic: [217, 155, 130],
  reassuring: [52, 211, 153],
  neutral: [30, 107, 94],
};

const STATE_MODIFIERS: Record<
  VoiceState,
  { speed: number; pulse: number; overrideRgb?: [number, number, number]; label: string }
> = {
  idle: { speed: 0.65, pulse: 0.04, label: 'IDLE' },
  listening: { speed: 1.8, pulse: 0.14, overrideRgb: [52, 211, 153], label: 'LISTENING' },
  thinking: { speed: 2.1, pulse: 0.09, overrideRgb: [197, 164, 109], label: 'THINKING' },
  speaking: { speed: 2.4, pulse: 0.16, overrideRgb: [45, 140, 120], label: 'SPEAKING' },
  interrupting: { speed: 3.1, pulse: 0.22, overrideRgb: [245, 158, 11], label: 'BARGE-IN' },
  executing: { speed: 1.9, pulse: 0.11, overrideRgb: [52, 211, 153], label: 'EXECUTING' },
  completed: { speed: 0.85, pulse: 0.05, overrideRgb: [52, 211, 153], label: 'COMPLETED' },
  recovering: { speed: 1.5, pulse: 0.09, overrideRgb: [245, 158, 11], label: 'RECOVERING' },
  error: { speed: 0.4, pulse: 0.06, overrideRgb: [244, 63, 94], label: 'ERROR' },
  offline: { speed: 0.2, pulse: 0.01, overrideRgb: [100, 116, 139], label: 'OFFLINE' },
  reconnecting: { speed: 1.4, pulse: 0.08, overrideRgb: [197, 164, 109], label: 'RECONNECTING' },
};

export function VxeOrb({
  voiceState,
  audioLevel,
  appearance,
  size = 220,
  companionMood,
  telemetry,
}: VxeOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioLevelRef = useRef<number | undefined>(audioLevel);
  audioLevelRef.current = audioLevel;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, appearance.lowPowerMode ? 1 : 1.5);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const mod = STATE_MODIFIERS[voiceState];
    const moodRgb = companionMood ? MOOD_RGB_TINTS[companionMood] : undefined;
    const [r, g, b] =
      mod.overrideRgb ?? (voiceState === 'idle' && moodRgb ? moodRgb : ACCENT_RGB[appearance.accent]);
    const glowFactor =
      appearance.glowIntensity === 'low' ? 0.45 : appearance.glowIntensity === 'high' ? 1.05 : 0.72;

    let rafId = 0;
    let phase = 0;
    let lastTs = performance.now();

    const drawFrame = (now: number) => {
      const active = voiceState === 'listening' || voiceState === 'speaking' || voiceState === 'interrupting';
      const frameInterval = 1000 / (appearance.lowPowerMode ? 15 : active ? 30 : 20);
      if (!appearance.reducedMotion && now - lastTs < frameInterval - 1) {
        if (document.visibilityState === 'visible') {
          rafId = requestAnimationFrame(drawFrame);
        }
        return;
      }
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      if (!appearance.reducedMotion) {
        phase += dt * mod.speed;
      }

      const liveLevel = audioLevelRef.current ?? useAyatStore.getState().audioLevel;
      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;
      const reactive = appearance.audioReactive ? Math.min(liveLevel, 1) * 0.24 : 0;
      const baseRadius = size * (appearance.orbLayout === 'compact_orb' ? 0.25 : 0.27);
      const dynamicRadius = baseRadius * (1 + Math.sin(phase * 2.2) * mod.pulse + reactive);

      const halo = ctx.createRadialGradient(cx, cy, dynamicRadius * 0.35, cx, cy, size * 0.48);
      halo.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.32 * glowFactor})`);
      halo.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${0.1 * glowFactor})`);
      halo.addColorStop(1, 'rgba(14, 19, 21, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.48, 0, Math.PI * 2);
      ctx.fill();

      // Draw telemetry bezel arcs strictly when live CPU/RAM metrics are provided (no fabricated fallbacks)
      if (
        (appearance.orbLayout === 'command_hud' || appearance.orbLayout === 'avatar_core') &&
        telemetry?.cpuPercent !== undefined
      ) {
        const ringR = size * 0.41;
        ctx.strokeStyle = 'rgba(247, 242, 231, 0.09)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();

        const cpuArc = (Math.min(Math.max(telemetry.cpuPercent, 0), 100) / 100) * Math.PI * 0.85;
        ctx.strokeStyle = 'rgba(197, 164, 109, 0.78)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, -Math.PI * 0.75, -Math.PI * 0.75 + cpuArc);
        ctx.stroke();

        if (telemetry.ramPercent !== undefined) {
          const ramArc = (Math.min(Math.max(telemetry.ramPercent, 0), 100) / 100) * Math.PI * 0.85;
          ctx.strokeStyle = 'rgba(52, 211, 153, 0.65)';
          ctx.beginPath();
          ctx.arc(cx, cy, ringR, Math.PI * 0.2, Math.PI * 0.2 + ramArc);
          ctx.stroke();
        }
      }

      if (appearance.orbLayout !== 'minimal') {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(phase * 0.55);
        ctx.strokeStyle = 'rgba(197, 164, 109, 0.55)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.ellipse(0, 0, dynamicRadius * 1.28, dynamicRadius * 0.88, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const coreGrad = ctx.createRadialGradient(
        cx - dynamicRadius * 0.28,
        cy - dynamicRadius * 0.28,
        dynamicRadius * 0.1,
        cx,
        cy,
        dynamicRadius,
      );
      coreGrad.addColorStop(0, 'rgba(247, 242, 231, 0.92)');
      coreGrad.addColorStop(0.4, `rgba(${r}, ${g}, ${b}, 0.88)`);
      coreGrad.addColorStop(1, 'rgba(16, 22, 24, 0.96)');

      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, dynamicRadius, 0, Math.PI * 2);
      ctx.fill();

      if (appearance.orbLayout === 'avatar_core') {
        ctx.fillStyle = 'rgba(14, 19, 21, 0.45)';
        ctx.beginPath();
        ctx.ellipse(cx - dynamicRadius * 0.28, cy - 2, 4, 5.5, 0, 0, Math.PI * 2);
        ctx.ellipse(cx + dynamicRadius * 0.28, cy - 2, 4, 5.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      if (appearance.particlesEnabled && appearance.orbLayout !== 'minimal') {
        const count = 8;
        for (let i = 0; i < count; i += 1) {
          const angle = phase * (0.55 + (i % 3) * 0.18) + (i * Math.PI * 2) / count;
          const dist = dynamicRadius * (1.22 + (i % 2) * 0.16);
          const px = cx + Math.cos(angle) * dist;
          const py = cy + Math.sin(angle) * dist;
          ctx.fillStyle = `rgba(197, 164, 109, ${0.42 + (i % 3) * 0.18})`;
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
  }, [voiceState, appearance, size, companionMood, telemetry?.cpuPercent, telemetry?.ramPercent]);

  const meta = STATE_MODIFIERS[voiceState];

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      <canvas
        ref={canvasRef}
        style={{ width: size, height: size }}
        aria-label={`AYAT visual core status ${meta.label}${companionMood ? ` · ${companionMood}` : ''}`}
        className="block"
      />
      <div className="mt-1 text-xs font-mono tracking-wider text-gold-champagne">
        VXE · {meta.label}
        {companionMood ? ` · ${companionMood.toUpperCase()}` : ''}
      </div>
    </div>
  );
}
