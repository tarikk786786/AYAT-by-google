import { CheckCircle2, Database, FlaskConical, Search, Send, Trash2, Wrench } from 'lucide-react';
import { useMemo, useState } from 'react';
import { BidiText } from '../components/BidiText.tsx';
import { detectScriptProfile, RTL_ACCEPTANCE_SAMPLES } from '../lib/bidiScript.ts';
import type {
  ChatMessage,
  ConnectionStatus,
  VoiceState,
  WrittenLanguage,
} from '../types/ayat.ts';

interface ConversationScreenProps {
  messages: ChatMessage[];
  connectionStatus: ConnectionStatus;
  voiceState: VoiceState;
  sampleDataEnabled: boolean;
  isStreaming?: boolean;
  onSendMessage: (content: string, language: WrittenLanguage) => void;
  onClearSession: () => void;
}

export function ConversationScreen({
  messages,
  connectionStatus,
  voiceState,
  sampleDataEnabled,
  isStreaming = false,
  onSendMessage,
  onClearSession,
}: ConversationScreenProps) {
  const [input, setInput] = useState('');
  const [language, setLanguage] = useState<WrittenLanguage>('hinglish');
  const [searchQuery, setSearchQuery] = useState('');
  const [showRtlDeck, setShowRtlDeck] = useState(false);
  const [utf8Status, setUtf8Status] = useState<string | null>(null);
  const [utf8Testing, setUtf8Testing] = useState(false);

  const composerProfile = useMemo(
    () => detectScriptProfile(input || (language === 'arabic' ? 'ا' : language === 'urdu' ? 'ا' : ''), language),
    [input, language],
  );

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return messages;
    const lower = q.toLowerCase();
    return messages.filter(
      (m) => m.content.includes(q) || m.content.toLowerCase().includes(lower),
    );
  }, [messages, searchQuery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    onSendMessage(trimmed, language);
    setInput('');
  };

  const handleLoadAllRtlSamples = () => {
    for (const sample of RTL_ACCEPTANCE_SAMPLES) {
      onSendMessage(sample.text, sample.writtenLanguage);
    }
  };

  const handleVerifyUtf8RoundTrip = async () => {
    setUtf8Testing(true);
    setUtf8Status(null);
    const probeText = `${RTL_ACCEPTANCE_SAMPLES[0].text} | ${RTL_ACCEPTANCE_SAMPLES[1].text} | مے\u200Cخانہ`;
    try {
      const res = await fetch('/api/text/echo-utf8', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ text: probeText, language }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        text?: string;
        charLength?: number;
        byteLength?: number;
        preservedZwnj?: boolean;
      };
      const exactMatch = data.ok && data.text === probeText;
      setUtf8Status(
        exactMatch
          ? `UTF-8 PASS: ${data.charLength} chars (${data.byteLength} bytes), ZWNJ preserved: ${String(data.preservedZwnj)}`
          : 'UTF-8 mismatch detected during server round-trip.',
      );
    } catch {
      setUtf8Status('UTF-8 round-trip check failed: gateway unreachable.');
    } finally {
      setUtf8Testing(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] min-h-[540px] rounded-xl bg-[#141923] border border-white/[0.08] overflow-hidden">
      {/* Header Bar */}
      <div className="px-4 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 bg-[#0E1117]">
        <div className="flex items-center gap-2.5 text-xs">
          <span className="font-medium text-slate-200">Session: Primary AYAT Thread</span>
          <span className="text-slate-500">·</span>
          <span className="font-mono text-emerald-300 uppercase">SQLite FTS5 + Live SSE</span>
          <span className="text-slate-500">·</span>
          <span className="font-mono text-cyan-300 uppercase">Voice: {voiceState}</span>
          {sampleDataEnabled && (
            <span className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-amber-500/15 text-amber-300">
              + SAMPLE
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Arabic / Urdu / Hinglish Transcript Search */}
          <div className="relative w-full sm:w-auto">
            <Search className="h-3.5 w-3.5 text-slate-500 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              dir="auto"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search / تلاش / بحث"
              aria-label="Search conversation transcript"
              className="w-full sm:w-52 rounded-md bg-[#141923] border border-white/[0.08] ps-8 pe-2.5 py-1 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>

          {/* Written Input Mode Selector (Spoken Voice remains strictly Hinglish & Urdu) */}
          <div className="inline-flex rounded-md bg-[#141923] border border-white/[0.08] p-0.5 text-xs">
            {(
              [
                ['hinglish', 'Hinglish'],
                ['urdu', 'Urdu (اردو)'],
                ['arabic', 'Arabic (العربية)'],
              ] as const
            ).map(([langId, label]) => (
              <button
                key={langId}
                type="button"
                onClick={() => setLanguage(langId)}
                className={`px-2.5 py-1 rounded text-xs cursor-pointer ${
                  language === langId
                    ? 'bg-cyan-500/20 text-cyan-200 font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowRtlDeck((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs cursor-pointer ${
              showRtlDeck
                ? 'bg-violet-500/20 text-violet-200 ring-1 ring-violet-400/35'
                : 'text-slate-300 bg-white/[0.04] hover:bg-white/[0.08]'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span>RTL Test Deck</span>
          </button>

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

      {/* Spoken vs Written Policy Note */}
      <div className="px-4 py-1.5 bg-[#0E1117]/70 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>
          Written display supports <strong className="text-slate-200">Arabic (Noto Naskh Arabic)</strong>,{' '}
          <strong className="text-slate-200">Urdu (Noto Nastaliq Urdu)</strong>, Roman Urdu &amp;
          Hinglish with <code className="text-cyan-300">&lt;bdi dir=&quot;ltr&quot;&gt;</code>{' '}
          mixed-text isolation. Spoken AYAT policy remains strictly Hinglish &amp; Urdu.
        </span>
        {utf8Status && (
          <span className="font-mono text-emerald-300 flex items-center gap-1">
            <CheckCircle2 className="h-3 w-3 shrink-0" />
            <span>{utf8Status}</span>
          </span>
        )}
      </div>

      {/* Collapsible Section 10 Arabic/Urdu/Roman-Urdu/Mixed RTL Verification Deck */}
      {showRtlDeck && (
        <div className="px-4 py-3 bg-[#101520] border-b border-white/[0.08] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-200">
              Arabic, Urdu &amp; Mixed-Direction Verification Phrases
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleVerifyUtf8RoundTrip}
                disabled={utf8Testing}
                className="rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/30 px-2.5 py-1 text-[11px] font-medium cursor-pointer disabled:opacity-50"
              >
                {utf8Testing ? 'Checking UTF-8...' : 'Verify Server UTF-8 Round-Trip'}
              </button>
              <button
                type="button"
                onClick={handleLoadAllRtlSamples}
                className="rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/30 px-2.5 py-1 text-[11px] font-medium cursor-pointer"
              >
                Render All 6 Samples in Thread
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
            {RTL_ACCEPTANCE_SAMPLES.map((sample) => (
              <button
                key={sample.id}
                type="button"
                onClick={() => onSendMessage(sample.text, sample.writtenLanguage)}
                className="rounded-lg bg-[#0E1117] hover:bg-white/[0.05] border border-white/[0.08] p-2.5 text-start space-y-1 cursor-pointer transition-colors"
              >
                <div className="text-[10px] font-mono uppercase text-cyan-300 flex items-center justify-between">
                  <span>{sample.label}</span>
                  <span className="text-slate-500">dir=&quot;{sample.expectedDir}&quot;</span>
                </div>
                <BidiText
                  text={sample.text}
                  languageHint={sample.writtenLanguage}
                  as="div"
                  className="text-xs text-slate-100"
                />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Transcript Stream */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {filteredMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-2">
            <p className="text-sm font-medium text-slate-200">
              {searchQuery.trim()
                ? 'No matching messages found'
                : connectionStatus === 'connected'
                  ? 'Connected to AYAT Python Runtime'
                  : 'AYAT Runtime Disconnected'}
            </p>
            <p className="text-xs text-slate-400 leading-relaxed">
              {searchQuery.trim()
                ? 'Try searching in Hinglish, Roman Urdu, Urdu script, or Arabic script.'
                : 'Spoken conversation strictly uses Hinglish or Urdu; written Arabic and Urdu render with dedicated Nastaliq/Naskh RTL typography. Studio never fabricates AI replies when disconnected.'}
            </p>
          </div>
        ) : (
          filteredMessages.map((msg) => {
            const profile = detectScriptProfile(msg.content, msg.language);
            const scriptBadge =
              profile.script === 'urdu' || profile.script === 'mixed-urdu'
                ? 'URDU · NASTALIQ · RTL'
                : profile.script === 'arabic' || profile.script === 'mixed-arabic'
                  ? 'ARABIC · NASKH · RTL'
                  : 'LTR';

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-2xl rounded-xl px-4 py-3 text-sm border ${
                    msg.role === 'user'
                      ? 'bg-cyan-500/12 border-cyan-400/25 text-slate-100'
                      : msg.role === 'system'
                        ? 'bg-amber-500/10 border-amber-400/25 text-amber-200 text-xs'
                        : 'bg-[#0E1117] border-white/[0.08] text-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4 text-[11px] font-mono text-slate-500 mb-1.5">
                    <span className="uppercase">
                      {msg.role} · {msg.language ?? 'hinglish'} · {scriptBadge}
                      {msg.isSample ? ' · SAMPLE' : ''}
                    </span>
                    <span className="shrink-0">
                      {new Date(msg.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  <BidiText
                    text={msg.content}
                    languageHint={msg.language}
                    className={profile.fontClass === 'font-urdu' ? 'text-[15px]' : 'text-sm'}
                  />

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
            );
          })
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-white/[0.08] bg-[#0E1117] flex items-center gap-2"
      >
        <input
          type="text"
          dir="auto"
          lang={language === 'arabic' ? 'ar' : language === 'urdu' ? 'ur' : 'en'}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            language === 'arabic'
              ? 'اكتب رسالة بالعربية أو نصاً مختلطاً...'
              : language === 'urdu'
                ? 'اردو یا رومن اردو میں پیغام لکھیں...'
                : 'Type a Hinglish command for AYAT runtime...'
          }
          className={`flex-1 rounded-lg bg-[#141923] border border-white/[0.1] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 ${
            composerProfile.fontClass
          }`}
        />
        <button
          type="submit"
          disabled={isStreaming || !input.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-[#090B10] px-4 py-2 text-xs font-semibold cursor-pointer shrink-0"
        >
          <Send className="h-3.5 w-3.5" />
          <span>{isStreaming ? 'Streaming...' : 'Send Live'}</span>
        </button>
      </form>
    </div>
  );
}
