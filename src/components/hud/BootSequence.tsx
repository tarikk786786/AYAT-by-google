import { useEffect, useRef, useState } from 'react';

interface BootSequenceProps {
  onComplete: () => void;
  reducedMotion?: boolean;
}

export function BootSequence({ onComplete, reducedMotion }: BootSequenceProps) {
  const [stage, setStage] = useState<number>(reducedMotion ? 7 : 0);
  const linesRef = useRef<string[]>([
    'INITIALIZING AYAT RUNTIME...',
    'LOADING PERSONA MATRIX (FEMININE INDIAN COMPANION VOICE)...',
    'VERIFYING HINGLISH / URDU SPEECH CONTRACT...',
    'BOOTING VISUAL CORE (ORBITAL STAGE)...',
    'ESTABLISHING PYTHON DAEMON LINK...',
    'SYNCING SQLITE MEMORY (SCHEMA V13)...',
    'ARMING PERMISSION GATE...',
    'ALL SYSTEMS NOMINAL. AYAT ONLINE.',
  ]);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const totalStages = linesRef.current.length;
    if (reducedMotion) {
      setStage(totalStages - 1);
      const t = window.setTimeout(() => onCompleteRef.current(), 250);
      return () => window.clearTimeout(t);
    }

    const start = performance.now();
    let rafId = 0;
    let finished = false;
    let completeTimer: number | undefined;

    const tick = (now: number) => {
      const elapsed = now - start;
      const nextStage = Math.min(totalStages - 1, Math.floor(elapsed / 260));
      setStage((prev) => (prev === nextStage ? prev : nextStage));

      if (nextStage >= totalStages - 1 && elapsed >= (totalStages - 1) * 260 + 250 && !finished) {
        finished = true;
        completeTimer = window.setTimeout(() => onCompleteRef.current(), 200);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (completeTimer !== undefined) window.clearTimeout(completeTimer);
    };
  }, [reducedMotion]);

  const activeLine = linesRef.current[Math.min(stage, linesRef.current.length - 1)];
  const progress = reducedMotion ? 100 : Math.min(100, (stage / (linesRef.current.length - 1)) * 100);

  return (
    <div
      className="fixed inset-0 z-[100] bg-[#050709] flex flex-col items-center justify-center"
      aria-label="AYAT boot sequence"
    >
      <div className="relative w-[420px] max-w-[90vw] h-[260px] flex flex-col items-center justify-center">
        <div className="absolute inset-0 rounded-2xl border border-emerald-deep/40 bg-[#0a0d0f]/60 backdrop-blur-md shadow-[0_0_40px_rgba(16,59,54,0.35)]" />
        <div className="flex flex-col items-center gap-4 z-10 w-full p-8">
          <div className="h-12 w-12 rounded-full border border-gold-champagne/40 flex items-center justify-center text-gold-champagne font-editorial font-bold text-[20px] animate-pulse">
            A
          </div>
          <div className="text-[13px] font-mono text-emerald-300/90 tracking-wider font-bold">
            AYAT · BOOT
          </div>
          <div className="mt-3 w-full h-1.5 bg-[#0e1315] rounded-full overflow-hidden border border-white/[0.08]">
            <div
              className="h-full bg-gradient-to-r from-emerald-deep via-gold-champagne to-emerald-deep animate-[progress_2s_ease-in-out_infinite]"
              style={{
                width: `${progress}%`,
                boxShadow: `0 0 20px ${progress > 0 ? 'rgba(16, 59, 54, 0.6)' : 'transparent'}`,
              }}
            />
          </div>
          <div className="mt-4 text-[11px] font-mono text-[#9aa5b1] text-center leading-relaxed max-w-xs">
            {activeLine}
          </div>
          <div className="mt-2 flex gap-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className={`w-1 h-1 rounded-full transition-all duration-300 ${
                  i <= stage
                    ? 'bg-gold-champagne shadow-[0_0_8px_rgba(197,164,109,0.6)]'
                    : 'bg-[#1b2326]'
                }`}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
