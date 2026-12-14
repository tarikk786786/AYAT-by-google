import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Bot,
  Cpu,
  Database,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { BidiText } from './BidiText.tsx';
import { Button, StatusToneText, TextInput } from './ui/Primitives.tsx';
import { streamChatMessage } from '../lib/ayatClient.ts';
import type {
  ApprovalRequest,
  ChatMessage,
  SystemHealthPayload,
  WorkerStatusPayload,
  WrittenLanguage,
} from '../types/ayat.ts';

interface CopilotDrawerProps {
  open: boolean;
  onClose: () => void;
  reducedMotion?: boolean;
  activeScreenLabel: string;
  systemHealth: SystemHealthPayload | null;
  workerStatus: WorkerStatusPayload | null;
  pendingApprovals: ApprovalRequest[];
  onRefreshRuntime: () => void;
  onReviewApproval: (req: ApprovalRequest) => void;
  onSyncConversation?: () => void;
}

export function CopilotDrawer({
  open,
  onClose,
  reducedMotion = false,
  activeScreenLabel,
  systemHealth,
  workerStatus,
  pendingApprovals,
  onRefreshRuntime,
  onReviewApproval,
  onSyncConversation,
}: CopilotDrawerProps) {
  const [prompt, setPrompt] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [turns, setTurns] = useState<ChatMessage[]>([]);
  const [language, setLanguage] = useState<WrittenLanguage>('hinglish');

  const sendCopilotTurn = async (textOverride?: string) => {
    const text = (textOverride ?? prompt).trim();
    if (!text || streaming) return;
    if (!textOverride) setPrompt('');

    const userId = `cop-u-${Date.now()}`;
    const asstId = `cop-a-${Date.now() + 1}`;
    const now = new Date().toISOString();

    setTurns((prev) => [
      ...prev,
      { id: userId, sessionId: 'copilot', role: 'user', content: text, language, timestamp: now },
      {
        id: asstId,
        sessionId: 'copilot',
        role: 'assistant',
        content: '',
        language,
        timestamp: now,
        providerUsed: 'Streaming...',
      },
    ]);
    setStreaming(true);

    let accumulated = '';
    try {
      await streamChatMessage(
        { message: `[Context Screen: ${activeScreenLabel}] ${text}`, language, sessionId: 'copilot' },
        {
          onDelta: (delta) => {
            accumulated += delta.text;
            setTurns((prev) =>
              prev.map((m) =>
                m.id === asstId
                  ? {
                      ...m,
                      content: accumulated,
                      providerUsed: delta.providerId
                        ? `${delta.providerId} (${delta.model ?? ''})`
                        : 'Python AI Brain',
                    }
                  : m,
              ),
            );
          },
          onDone: (done) => {
            setTurns((prev) =>
              prev.map((m) =>
                m.id === asstId
                  ? { ...done.assistantMessage, memoryRefs: done.memoryRefs }
                  : m,
              ),
            );
            onSyncConversation?.();
          },
          onError: (errMsg) => {
            setTurns((prev) =>
              prev.map((m) =>
                m.id === asstId
                  ? {
                      ...m,
                      role: 'system',
                      content: `Runtime response error: ${errMsg}`,
                      providerUsed: 'Gateway',
                    }
                  : m,
              ),
            );
          },
        },
      );
    } finally {
      setStreaming(false);
    }
  };

  const worker = workerStatus?.worker;

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.16 }}
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={onClose}
            aria-hidden="true"
          />

          <motion.aside
            initial={reducedMotion ? { opacity: 1 } : { x: 380, opacity: 0.9 }}
            animate={{ x: 0, opacity: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { x: 380, opacity: 0.9 }}
            transition={{ duration: reducedMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            role="dialog"
            aria-modal="true"
            aria-label="AYAT Live Copilot & Runtime Inspector"
            className="relative z-10 w-full max-w-md h-full bg-obsidian border-s border-ivory-warm/[0.1] flex flex-col shadow-2xl"
          >
            <div className="h-14 px-4 border-b border-ivory-warm/[0.08] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="h-4 w-4 text-gold-champagne shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ivory-warm truncate">
                    Copilot inspector
                  </div>
                  <div className="text-[11px] text-[#7E8B97] truncate">
                    {activeScreenLabel}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={onRefreshRuntime}
                  aria-label="Refresh runtime snapshot"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
                <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close Copilot">
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {/* Live Runtime & Worker Telemetry Strip */}
            <div className="p-3.5 border-b border-white/[0.08] bg-[#141A1D] space-y-2.5 text-xs shrink-0">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-2.5">
                  <div className="text-[10px] font-mono text-slate-500 uppercase flex items-center gap-1">
                    <Cpu className="h-3 w-3 text-gold-champagne" />
                    <span>Python PID</span>
                  </div>
                  <div className="mt-1 font-mono text-ivory-warm tabular-nums">
                    {systemHealth?.components?.pythonRuntime?.pid ?? '--'}
                  </div>
                  <StatusToneText tone={systemHealth?.pythonRuntimeOk ? 'healthy' : 'warning'}>
                    {systemHealth?.pythonRuntimeOk ? 'ONLINE' : 'PROBING'}
                  </StatusToneText>
                </div>

                <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-2.5">
                  <div className="text-[10px] font-mono text-slate-500 uppercase flex items-center gap-1">
                    <Activity className="h-3 w-3 text-gold-champagne" />
                    <span>Worker</span>
                  </div>
                  <div className="mt-1 font-mono text-ivory-warm tabular-nums">
                    {worker?.ticks ?? 0} ticks
                  </div>
                  <StatusToneText tone={worker?.running ? 'healthy' : 'muted'}>
                    {worker?.running ? 'ACTIVE' : 'IDLE'}
                  </StatusToneText>
                </div>

                <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-2.5">
                  <div className="text-[10px] font-mono text-slate-500 uppercase flex items-center gap-1">
                    <Database className="h-3 w-3 text-emerald-400" />
                    <span>SQLite DB</span>
                  </div>
                  <div className="mt-1 font-mono text-ivory-warm tabular-nums">
                    v{systemHealth?.schemaVersion ?? '--'}
                  </div>
                  <StatusToneText
                    tone={systemHealth?.dbIntegrity === 'ok' ? 'healthy' : 'warning'}
                  >
                    {systemHealth?.dbIntegrity ?? 'CHECKING'}
                  </StatusToneText>
                </div>
              </div>

              {pendingApprovals.length > 0 && (
                <div className="rounded-lg bg-amber-500/10 border border-amber-400/25 px-3 py-2 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] text-amber-200">
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                    <span>{pendingApprovals.length} pending approval gate(s)</span>
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onReviewApproval(pendingApprovals[0])}
                  >
                    Review
                  </Button>
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                {[
                  'Summarize current system health in Hinglish',
                  'What active tasks or approvals exist?',
                ].map((quick) => (
                  <button
                    key={quick}
                    type="button"
                    disabled={streaming}
                    onClick={() => void sendCopilotTurn(quick)}
                    className="rounded-md bg-[#0E1315] hover:bg-white/[0.06] border border-white/[0.08] px-2.5 py-1 text-[11px] text-slate-300 cursor-pointer text-start"
                  >
                    {quick}
                  </button>
                ))}
              </div>
            </div>

            {/* Thread */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
              {turns.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-2">
                  <Bot className="h-7 w-7 text-gold-champagne/80" />
                  <div className="text-xs font-medium text-ivory-warm">
                    Contextual AYAT Runtime Copilot
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Streams directly from the Python AI Brain with SQLite FTS5 memory context on the{' '}
                    <span className="text-gold-champagne font-mono">copilot</span> session thread.
                  </p>
                </div>
              ) : (
                turns.map((turn) => (
                  <div
                    key={turn.id}
                    className={`rounded-lg p-3 text-xs border ${
                      turn.role === 'user'
                        ? 'bg-emerald-deep/45 border-gold-champagne/35 text-ivory-warm ms-6'
                        : turn.role === 'system'
                          ? 'bg-amber-500/10 border-amber-400/25 text-amber-200'
                          : 'bg-[#141A1D] border-white/[0.08] text-slate-200 me-6'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 mb-1 uppercase">
                      <span>{turn.role}</span>
                      <span>{turn.providerUsed ?? 'Python AI Brain'}</span>
                    </div>
                    <BidiText text={turn.content || '...'} languageHint={turn.language} />
                  </div>
                ))
              )}
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendCopilotTurn();
              }}
              className="p-3 border-t border-white/[0.08] bg-[#141A1D] space-y-2 shrink-0"
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500 font-mono">Copilot Session · Live SSE</span>
                <div className="flex items-center gap-1">
                  {(['hinglish', 'urdu', 'arabic'] as WrittenLanguage[]).map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setLanguage(l)}
                      className={`px-2 py-0.5 rounded font-mono uppercase cursor-pointer ${
                        language === l
                          ? 'bg-emerald-deep text-ivory-warm'
                          : 'text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <TextInput
                  dir="auto"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Ask AYAT Copilot about runtime state..."
                />
                <Button type="submit" variant="primary" disabled={streaming || !prompt.trim()}>
                  <Send className="h-3.5 w-3.5" />
                </Button>
              </div>
            </form>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
