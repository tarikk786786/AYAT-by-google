import { Mic, MicOff, Radio, Square, Volume2 } from 'lucide-react';
import type { AppearanceConfig, VoiceState, VoiceStatusPayload } from '../types/ayat.ts';
import { Button } from './ui/Primitives.tsx';
import { VoiceVisualizer } from './VoiceVisualizer.tsx';

interface AgentVoiceDockProps {
  voiceState: VoiceState;
  audioLevel: number;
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
    <div className="rounded-2xl bg-surface border border-ivory-warm/[0.08] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex items-center gap-2 min-w-0">
          <Radio className="h-3.5 w-3.5 text-gold-champagne shrink-0" />
          <span className="font-medium text-ivory-warm">Voice session</span>
          <span className="text-gold-champagne">/</span>
          <span className="font-mono text-gold-champagne">{voiceState}</span>
        </div>
        <div className="flex items-center gap-2 text-[12px] text-[#9AA5B1]">
          <span>Wake {v?.wakeWordEnabled ? v.wakeWordPhrase || 'Hey Ayat' : 'off'}</span>
          <span className="text-gold-champagne">/</span>
          <span>Audio {hwStatus.replace(/_/g, ' ')}</span>
        </div>
      </div>

      <VoiceVisualizer
        voiceState={voiceState}
        audioLevel={audioLevel}
        appearance={appearance}
        frequencyData={frequencyData}
        height={72}
        bars={40}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1" aria-label="Live voice state">
          {VOICE_TRACK_STATES.map((st) => {
            const active = voiceState === st;
            return (
              <span
                key={st}
                aria-current={active ? 'step' : undefined}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] whitespace-nowrap ${
                  active
                    ? 'bg-emerald-deep/70 text-ivory-warm border border-gold-champagne/60'
                    : 'bg-[#101618] text-[#7E8B97] border border-ivory-warm/[0.06]'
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
              size="sm"
              onClick={onToggleMic}
            >
              {micActive ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              <span>{micActive ? 'Stop Voice' : 'Start Voice'}</span>
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onTriggerBargeIn}>
            <Square className="h-3 w-3 text-amber-300" />
            <span>Interrupt TTS</span>
          </Button>
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono text-slate-500 tabular-nums">
            <Volume2 className="h-3.5 w-3.5" />
            {Math.round(audioLevel * 100)}%
          </span>
        </div>
      </div>
    </div>
  );
}
