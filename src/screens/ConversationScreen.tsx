import { Database, Send, Trash2, Wrench } from 'lucide-react';
import { useState } from 'react';
import { validateSpokenLanguage } from '../lib/ayatClient.ts';
import type { ChatMessage, ConnectionStatus, SpokenLanguage, VoiceState } from '../types/ayat.ts';

interface ConversationScreenProps {
  messages: ChatMessage[];
  connectionStatus: ConnectionStatus;
  voiceState: VoiceState;
  sampleDataEnabled: boolean;
  onSendMessage: (content: string, language: SpokenLanguage) => void;
  onClearSession: () => void;
}

export function ConversationScreen({
  messages,
  connectionStatus,
  voiceState,
  sampleDataEnabled,
  onSendMessage,
  onClearSession,
}: ConversationScreenProps) {
  const [input, setInput] = useState('');
  const [language, setLanguage] = useState<SpokenLanguage>('hinglish');
  const [policyWarning, setPolicyWarning] = useState<string | null>(null);

  const handleLanguageSwitch = (candidate: string) => {
    const check = validateSpokenLanguage(candidate);
    if (!check.valid || !check.normalized) {
      setPolicyWarning(check.error ?? 'Unsupported language');
      return;
    }
    setPolicyWarning(null);
    setLanguage(check.normalized);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    onSendMessage(trimmed, language);
    setInput('');
  };

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] min-h-[520px] rounded-xl bg-[#141923] border border-white/[0.08] overflow-hidden">
      {/* Header Bar */}
      <div className="px-4 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 bg-[#0E1117]">
        <div className="flex items-center gap-3 text-xs">
          <span className="font-medium text-slate-200">Session: Primary AYAT Thread</span>
          <span className="text-slate-500">·</span>
          <span className="font-mono text-cyan-300 uppercase">Voice: {voiceState}</span>
          {sampleDataEnabled && (
            <span className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-amber-500/15 text-amber-300">
              SAMPLE THREAD
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-md bg-[#141923] border border-white/[0.08] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => handleLanguageSwitch('hinglish')}
              className={`px-2.5 py-1 rounded text-xs cursor-pointer ${
                language === 'hinglish'
                  ? 'bg-cyan-500/20 text-cyan-200 font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Hinglish
            </button>
            <button
              type="button"
              onClick={() => handleLanguageSwitch('urdu')}
              className={`px-2.5 py-1 rounded text-xs cursor-pointer ${
                language === 'urdu'
                  ? 'bg-cyan-500/20 text-cyan-200 font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Urdu (اردو)
            </button>
          </div>
          <button
            type="button"
            onClick={onClearSession}
            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs text-slate-400 hover:text-rose-300 hover:bg-white/[0.05] cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {policyWarning && (
        <div className="px-4 py-2 bg-rose-500/15 text-rose-200 text-xs border-b border-rose-500/25">
          {policyWarning}
        </div>
      )}

      {/* Transcript Stream */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-2">
            <p className="text-sm font-medium text-slate-200">
              {connectionStatus === 'connected'
                ? 'Connected to AYAT Python Runtime'
                : 'AYAT Runtime Disconnected'}
            </p>
            <p className="text-xs text-slate-400 leading-relaxed">
              Spoken conversation strictly uses Hinglish or Urdu. Studio never replaces AYAT&apos;s
              Python brain—sending a message while disconnected logs a clear gateway notice instead
              of fabricating an AI response.
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-2xl rounded-xl px-4 py-3 text-sm leading-relaxed border ${
                  msg.role === 'user'
                    ? 'bg-cyan-500/12 border-cyan-400/25 text-slate-100'
                    : msg.role === 'system'
                      ? 'bg-amber-500/10 border-amber-400/25 text-amber-200 text-xs'
                      : 'bg-[#0E1117] border-white/[0.08] text-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-4 text-[11px] font-mono text-slate-500 mb-1.5">
                  <span className="uppercase">
                    {msg.role} · {msg.language ?? 'hinglish'}
                    {msg.isSample ? ' · SAMPLE' : ''}
                  </span>
                  <span>
                    {new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>

                <p dir={msg.language === 'urdu' ? 'auto' : 'ltr'}>{msg.content}</p>

                {msg.toolActivity && msg.toolActivity.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-white/[0.06] space-y-1">
                    {msg.toolActivity.map((tool) => (
                      <div
                        key={tool.name}
                        className="flex items-center gap-2 text-[11px] font-mono text-slate-400"
                      >
                        <Wrench className="h-3 w-3 text-cyan-400 shrink-0" />
                        <span className="text-slate-300">{tool.name}</span>
                        <span>· {tool.summary}</span>
                      </div>
                    ))}
                  </div>
                )}

                {msg.memoryRefs && msg.memoryRefs.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-white/[0.06] flex flex-wrap gap-2">
                    {msg.memoryRefs.map((ref) => (
                      <span
                        key={ref}
                        className="inline-flex items-center gap-1 text-[11px] text-violet-300 font-mono"
                      >
                        <Database className="h-3 w-3" />
                        <span>{ref}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-white/[0.08] bg-[#0E1117] flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            language === 'urdu'
              ? 'اردو یا رومن اردو میں پیغام لکھیں...'
              : 'Type a Hinglish command for AYAT runtime...'
          }
          className="flex-1 rounded-lg bg-[#141923] border border-white/[0.1] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#090B10] px-4 py-2 text-xs font-semibold cursor-pointer"
        >
          <Send className="h-3.5 w-3.5" />
          <span>Send</span>
        </button>
      </form>
    </div>
  );
}
