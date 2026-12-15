import { useEffect, useRef } from 'react';
import { useAyatStore } from '../../store/useAyatStore.ts';
import type { VoiceState } from '../../types/ayat.ts';

interface HUDStageProps {
  reducedMotion?: boolean;
  lowPower?: boolean;
  className?: string;
}

const STATE_COLOR: Record<VoiceState, string> = {
  idle: '#c5a46d',
  listening: '#34d399',
  thinking: '#c5a46d',
  speaking: '#10b981',
  interrupting: '#fbbf24',
  executing: '#34d399',
  completed: '#34d399',
  recovering: '#f59e0b',
  error: '#f43f5e',
  offline: '#64748b',
  reconnecting: '#c5a46d',
};

export function HUDStage({
  reducedMotion = false,
  lowPower = false,
  className,
}: HUDStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number>(0);
  const phaseRef = useRef(0);
  const widthRef = useRef(0);
  const heightRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let lastTs = performance.now();
    const dpr = Math.min(window.devicePixelRatio || 1, lowPower ? 1 : 1.5);

    const resize = () => {
      const w = canvas.parentElement?.clientWidth ?? window.innerWidth;
      const h = canvas.parentElement?.clientHeight ?? window.innerHeight;
      widthRef.current = w;
      heightRef.current = h;
      canvas.width = Math.ceil(w * dpr);
      canvas.height = Math.ceil(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const onResize = () => {
      resize();
      if (reducedMotion && !document.hidden) draw(performance.now());
    };
    const ro = new ResizeObserver(onResize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);
    window.addEventListener('resize', onResize);

    const draw = (now: number) => {
      if (document.hidden) return;
      const { audioLevel, voiceState } = useAyatStore.getState();
      const active = voiceState === 'listening' || voiceState === 'speaking';
      const frameInterval = 1000 / (lowPower ? 15 : active ? 30 : 20);
      if (!reducedMotion && now - lastTs < frameInterval - 1) {
        rafRef.current = requestAnimationFrame(draw);
        return;
      }
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      if (!reducedMotion) phaseRef.current += dt * 0.6;
      const [red, green, blue] = hexToRgb(STATE_COLOR[voiceState]);

      const cx = widthRef.current / 2;
      const cy = heightRef.current / 2;
      const r = Math.max(1, Math.min(widthRef.current, heightRef.current) * 0.42);
      const r2 = r * 0.62;
      const r3 = r * 0.34;

      ctx.clearRect(0, 0, widthRef.current, heightRef.current);

      // Outer orbital rings — two counter-rotating rings of points
      const count = 40;
      for (let i = 0; i < count; i++) {
        const a1 = (i / count) * Math.PI * 2 + phaseRef.current * 0.4;
        const a2 = (i / count) * Math.PI * 2 - phaseRef.current * 0.25 + Math.PI;
        const px1 = cx + Math.cos(a1) * r;
        const py1 = cy + Math.sin(a1) * r;
        const px2 = cx + Math.cos(a2) * r2;
        const py2 = cy + Math.sin(a2) * r2;
        ctx.beginPath();
        ctx.arc(px1, py1, 1.4, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(197, 164, 109, ${0.12 + 0.08 * Math.sin(phaseRef.current + i)})`;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px2, py2, 1.4, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(16, 59, 54, ${0.1 + 0.06 * Math.cos(phaseRef.current + i)})`;
        ctx.fill();
      }

      // Reactive core pulse
      const reactive = Math.min(audioLevel, 1);
      const pulse = 1 + Math.sin(phaseRef.current * 2.5) * 0.08 + reactive * 0.14;
      const coreR = r3 * pulse;

      // Core glow
      const glow = ctx.createRadialGradient(cx, cy, coreR * 0.25, cx, cy, coreR * 2.4);
      glow.addColorStop(0, `rgba(247, 242, 231, 0.95)`);
      glow.addColorStop(0.35, `rgba(${red}, ${green}, ${blue}, 0.75)`);
      glow.addColorStop(0.72, `rgba(${red}, ${green}, ${blue}, 0.18)`);
      glow.addColorStop(1, 'rgba(10, 13, 15, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * 2.4, 0, Math.PI * 2);
      ctx.fill();

      // Core disk
      const coreGrad = ctx.createRadialGradient(
        cx - coreR * 0.28, cy - coreR * 0.28, coreR * 0.1,
        cx, cy, coreR,
      );
      coreGrad.addColorStop(0, 'rgba(247, 242, 231, 0.92)');
      coreGrad.addColorStop(0.42, `rgba(${red}, ${green}, ${blue}, 0.9)`);
      coreGrad.addColorStop(1, 'rgba(10, 13, 15, 0.96)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fill();

      // Inner spinning rings
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(phaseRef.current * 1.1);
      ctx.strokeStyle = `rgba(197, 164, 109, 0.5)`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, coreR * 1.55, coreR * 0.9, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-phaseRef.current * 0.7);
      ctx.strokeStyle = `rgba(16, 59, 54, 0.45)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 0, coreR * 1.15, coreR * 0.62, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Scan lines
      ctx.strokeStyle = `rgba(247, 242, 231, 0.035)`;
      ctx.lineWidth = 1;
      const scanY = (cy + Math.sin(phaseRef.current * 1.6) * r * 0.95);
      ctx.beginPath();
      ctx.moveTo(0, scanY);
      ctx.lineTo(widthRef.current, scanY);
      ctx.stroke();

      // Crosshair reticle
      const crossR = r * 0.92;
      ctx.strokeStyle = `rgba(197, 164, 109, ${0.15 + reactive * 0.25})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, crossR, 0, Math.PI * 2);
      ctx.stroke();
      // Cardinal ticks
      for (const ang of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        const tx = cx + Math.cos(ang) * crossR;
        const ty = cy + Math.sin(ang) * crossR;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx + Math.cos(ang) * 14, ty + Math.sin(ang) * 14);
        ctx.stroke();
      }

      // Top/bottom HUD brackets
      ctx.strokeStyle = `rgba(197, 164, 109, 0.35)`;
      ctx.lineWidth = 1.5;
      const bracketY = 70;
      const bracketW = 120;
      const bracketH = 14;
      const brackets: [number, number][] = [
        [widthRef.current * 0.12, bracketY],
        [widthRef.current * 0.88 - bracketW, bracketY],
        [widthRef.current * 0.12, heightRef.current - bracketY - bracketH],
        [widthRef.current * 0.88 - bracketW, heightRef.current - bracketY - bracketH],
      ];
      for (const [bx, by] of brackets) {
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + bracketW, by);
        ctx.moveTo(bx, by);
        ctx.lineTo(bx, by + bracketH);
        ctx.stroke();
      }

      // Subtle vignette
      const vignette = ctx.createRadialGradient(cx, cy, widthRef.current * 0.2, cx, cy, widthRef.current * 0.9);
      vignette.addColorStop(0, 'rgba(10, 13, 15, 0)');
      vignette.addColorStop(1, 'rgba(10, 13, 15, 0.55)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, widthRef.current, heightRef.current);

      if (!reducedMotion) rafRef.current = requestAnimationFrame(draw);
    };

    resize();
    draw(performance.now());

    const onVis = () => {
      cancelAnimationFrame(rafRef.current);
      if (!document.hidden) {
        lastTs = performance.now();
        draw(lastTs);
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelAnimationFrame(rafRef.current);
      ro.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [lowPower, reducedMotion]);

  return (
    <div
      className={className}
      style={{ position: 'fixed', inset: 0, zIndex: 0, overflow: 'hidden', background: '#050709' }}
    >
      <canvas ref={canvasRef} className="inset-0 w-full h-full block" aria-hidden="true" />
    </div>
  );
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const big = parseInt(h, 16);
  return [(big >> 16) & 255, (big >> 8) & 255, big & 255];
}
