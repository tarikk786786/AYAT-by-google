import { Mic, MicOff, Radio, Square, Volume2 } from 'lucide-react';
import { useAyatStore } from '../store/useAyatStore.ts';
import type { AppearanceConfig, VoiceState, VoiceStatusPayload } from '../types/ayat.ts';
import { Button, StatusPill } from './ui/Primitives.tsx';
import { VoiceVisualizer } from './VoiceVisualizer.tsx';

function AudioLevelBadge({ audioLevel }: { audioLevel?: number }) {
  const storePct = useAyatStore((s) => (audioLevel === undefined ? Math.round(s.audioLevel * 100) : 0));
  const pct = audioLevel === undefined ? storePct : Math.round(audioLevel * 100);
  return <>{pct}%</>;
}

interface AgentVoiceDockProps {
  voiceState: VoiceState;
  audioLevel?: number;
  appearance: AppearanceConfig;
  voiceStatus?: VoiceStatusPayload | null;
  micActive?: boolean;
  frequencyData?: Uint8Array | null;
  onToggleMic?: () => void;
  onTriggerBargeIn: () => void;
  /** @deprecated State is driven by real runtime events; this compatibility prop is intentionally ignored. */
  onSetVoiceState?: (next: VoiceState) => void;
}

const VOICE_TRACK_STATES: VoiceState[] = [
  'idle',
  'listening',
  'thinking',
  'speaking',
  'interrupting',
];

export function AgentVoiceDock({
  voiceState,
  audioLevel,
  appearance,
  voiceStatus,
  micActive = false,
  frequencyData = null,
  onToggleMic,
  onTriggerBargeIn,
}: AgentVoiceDockProps) {
  const v = voiceStatus?.voice;
  const hwStatus = v?.audioHardware?.status ?? 'probing';

  return (
    <section
      className="rounded-3xl bg-[#0A0D0F]/70 border border-ivory-warm/[0.10] p-5 backdrop-blur-xl shadow-[0_20px_60px_rgba(0,0,0,0.6)]"
    >
      {/* Voice state track */}
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2 min-w-0">
          <Radio className="h-3.5 w-3.5 text-gold-champagne shrink-0" />
          <div className="min-w-0">
            <span className="text-[10px] uppercase tracking-wider text-[#9AA5B1]">Voice session</span>
            <span className="font-medium text-ivory-warm">{voiceState}</span>
          </div>
          <StatusPill
            label="Voice"
            tone={v?.state === voiceState ? 'healthy' : 'warning'}
            value={voiceState === 'speaking' ? 'speaking' : 'ready'}
          />
        </div>
        <div className="flex items-center gap-2 text-[11px] text-[#9AA5B1]">
          <span>Wake {v?.wakeWordEnabled ? v.wakeWordPhrase || 'Hey Ayat' : 'off'}</span>
          <span className="text-gold-champagne">·</span>
          <span>Audio {hwStatus.replace(/_/g, ' ')}</span>
        </div>
      </div>

      {/* Live FFT Visualizer */}
      <div className="h-40 w-full rounded-2xl bg-[#0E1315] border border-white/[0.08] overflow-hidden flex items-center justify-center mb-4 relative">
        <VoiceVisualizer
          voiceState={voiceState}
          audioLevel={audioLevel}
          appearance={appearance}
          frequencyData={frequencyData}
          height={120}
          bars={48}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A0D0F]/90 to-transparent pointer-events-none" />
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1" aria-label="Live voice state">
          {VOICE_TRACK_STATES.map((st) => {
            const active = voiceState === st;
            return (
              <span
                key={st}
                aria-current={active ? 'step' : undefined}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] whitespace-nowrap transition-all duration-200 ${
                  active
                    ? 'bg-emerald-deep/70 text-ivory-warm border border-gold-champagne/60 shadow-[0_0_15px_rgba(52,211,153,0.35)]'
                    : 'bg-[#101618]/50 text-[#7E8B97] border border-ivory-warm/[0.06] hover:bg-ivory-warm/[0.08]'
                }`}
              >
                {st === 'interrupting' ? 'Barge-in' : st}
              </span>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {onToggleMic && (
            <Button
              variant={micActive ? 'danger' : 'primary'}
              size="lg"
              className="min-w-[150px] justify-between"
              onClick={onToggleMic}
            >
              <div className="flex items-center gap-2">
                {micActive ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                <span>{micActive ? 'Stop Voice' : 'Start Voice'}</span>
              </div>
            </Button>
          )}
          <Button variant="secondary" size="lg" className="min-w-[140px] justify-between" onClick={onTriggerBargeIn}>
            <div className="flex items-center gap-2">
              <Square className="h-3 w-3 text-amber-300" />
              <span>Interrupt TTS</span>
            </div>
          </Button>
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-500 tabular-nums">
            <Volume2 className="h-3.5 w-3.5" />
            <AudioLevelBadge audioLevel={audioLevel} />
          </span>
        </div>
      </div>
    </section>
  );
}
