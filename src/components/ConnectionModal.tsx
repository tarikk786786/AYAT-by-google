import { Globe, Laptop, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import { probeAyatRuntime } from '../lib/ayatClient.ts';
import type { ConnectionMode, ConnectionStatus } from '../types/ayat.ts';

interface ConnectionModalProps {
  open: boolean;
  onClose: () => void;
  connectionMode: ConnectionMode;
  connectionStatus: ConnectionStatus;
  localUrl: string;
  pairedUrl: string;
  sampleDataEnabled: boolean;
  runtimeNotice: string;
  onUpdateConnection: (update: {
    mode: ConnectionMode;
    status: ConnectionStatus;
    localUrl?: string;
    pairedUrl?: string;
    sampleDataEnabled?: boolean;
    message?: string;
  }) => void;
}

export function ConnectionModal({
  open,
  onClose,
  connectionMode,
  connectionStatus,
  localUrl,
  pairedUrl,
  sampleDataEnabled,
  runtimeNotice,
  onUpdateConnection,
}: ConnectionModalProps) {
  const [draftLocalUrl, setDraftLocalUrl] = useState(localUrl);
  const [draftPairedUrl, setDraftPairedUrl] = useState(pairedUrl);
  const [probing, setProbing] = useState(false);
  const [probeFeedback, setProbeFeedback] = useState<string | null>(null);

  if (!open) return null;

  const handleProbe = async (mode: 'local' | 'paired_remote') => {
    setProbing(true);
    setProbeFeedback(null);
    try {
      const target = mode === 'local' ? draftLocalUrl : draftPairedUrl;
      const result = await probeAyatRuntime(target, mode);
      setProbeFeedback(result.message);
      onUpdateConnection({
        mode,
        status: result.status,
        localUrl: draftLocalUrl,
        pairedUrl: draftPairedUrl,
        message: result.message,
      });
    } catch (err) {
      setProbeFeedback(err instanceof Error ? err.message : 'Probe failed');
    } finally {
      setProbing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="AYAT Connection Modes"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl bg-[#141923] border border-white/[0.12] shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              AYAT Runtime Connection Modes
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              AYAT Python remains the single authoritative engine. Choose how Studio connects.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close connection settings"
            className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-lg bg-[#0E1117] border border-white/[0.08] p-3 text-xs text-slate-300 leading-relaxed">
          <span className="font-mono text-cyan-300">GATEWAY NOTICE:</span> {runtimeNotice}
        </div>

        {/* Mode A */}
        <div className="rounded-lg bg-[#0E1117] border border-white/[0.08] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Laptop className="h-4 w-4 text-cyan-400" />
              <span className="text-sm font-medium text-slate-100">
                Mode A — Local AYAT (Loopback Primary)
              </span>
            </div>
            <span className="text-[11px] font-mono text-slate-400">127.0.0.1 only</span>
          </div>
          <p className="text-xs text-slate-400">
            Authenticated loopback bridge to your running Windows/desktop AYAT Python daemon.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={draftLocalUrl}
              onChange={(e) => setDraftLocalUrl(e.target.value)}
              aria-label="Local AYAT Loopback URL"
              className="flex-1 rounded-md bg-[#141923] border border-white/[0.1] px-3 py-1.5 text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="button"
              disabled={probing}
              onClick={() => handleProbe('local')}
              className="inline-flex items-center justify-center gap-1.5 rounded-md bg-cyan-500 px-3.5 py-1.5 text-xs font-semibold text-[#090B10] hover:bg-cyan-400 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${probing ? 'animate-spin' : ''}`} />
              <span>Probe Local Host</span>
            </button>
          </div>
        </div>

        {/* Mode B */}
        <div className="rounded-lg bg-[#0E1117] border border-white/[0.08] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-violet-400" />
              <span className="text-sm font-medium text-slate-100">
                Mode B — Secure Paired Remote Access
              </span>
            </div>
            <span className="text-[11px] font-mono text-slate-400">HTTPS/WSS Relay</span>
          </div>
          <p className="text-xs text-slate-400">
            Outbound paired relay with short-lived tokens, device revocation, and audit logging.
            Never expose raw desktop control directly on the public internet.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={draftPairedUrl}
              onChange={(e) => setDraftPairedUrl(e.target.value)}
              placeholder="https://relay.your-ayat-domain.example"
              aria-label="Paired Remote Relay URL"
              className="flex-1 rounded-md bg-[#141923] border border-white/[0.1] px-3 py-1.5 text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-violet-400"
            />
            <button
              type="button"
              disabled={probing || !draftPairedUrl.trim()}
              onClick={() => handleProbe('paired_remote')}
              className="inline-flex items-center justify-center gap-1.5 rounded-md bg-white/[0.08] px-3.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-white/[0.14] disabled:opacity-40 cursor-pointer"
            >
              <span>Probe Relay</span>
            </button>
          </div>
        </div>

        {/* Mode C */}
        <div className="rounded-lg bg-[#0E1117] border border-white/[0.08] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-amber-300" />
              <span className="text-sm font-medium text-slate-100">
                Mode C — Preview / Disconnected Mode
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Clearly labelled DISCONNECTED state with optional SAMPLE preview fixtures. No sample
              action executes real OS or external account commands.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateConnection({
                mode: 'preview',
                status: 'disconnected',
                sampleDataEnabled: !sampleDataEnabled,
              })
            }
            className="shrink-0 rounded-md px-3 py-1.5 text-xs font-mono bg-amber-500/15 text-amber-200 ring-1 ring-amber-400/30 hover:bg-amber-500/25 cursor-pointer"
          >
            {sampleDataEnabled ? 'Disable SAMPLE Data' : 'Enable SAMPLE Data'}
          </button>
        </div>

        {probeFeedback && (
          <div className="rounded-lg bg-white/[0.04] border border-white/[0.1] px-3.5 py-2.5 text-xs font-mono text-slate-200">
            {probeFeedback}
          </div>
        )}

        <div className="flex items-center justify-between pt-1 text-xs text-slate-500">
          <span>
            Current: <strong className="text-slate-200 font-mono">{connectionMode.toUpperCase()}</strong> ({connectionStatus})
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-white/[0.08] px-3 py-1.5 text-xs text-slate-200 hover:bg-white/[0.14] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
