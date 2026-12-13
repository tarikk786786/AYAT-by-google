import {
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Database,
  FlaskConical,
  MessageSquarePlus,
  RotateCcw,
  Search,
  Send,
  Square,
  Trash2,
  Volume2,
  Wrench,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { BidiText } from '../components/BidiText.tsx';
import { Button, EmptyState, Panel, StatusToneText } from '../components/ui/Primitives.tsx';
import { validateSpokenLanguage, verifyUtf8RoundTrip } from '../lib/ayatClient.ts';
import { detectScriptProfile, RTL_ACCEPTANCE_SAMPLES } from '../lib/bidiScript.ts';
import type {
  ChatMessage,
  ConnectionStatus,
  ProviderRegistryItem,
  VoiceState,
  WrittenLanguage,
} from '../types/ayat.ts';

interface ConversationScreenProps {
  messages: ChatMessage[];
  activeSessionId: string;
  sessionIds: string[];
  onSelectSession: (sessionId: string) => void;
  onCreateSession: (sessionId: string) => void;
  providers: ProviderRegistryItem[];
  selectedProviderId: string;
  onSelectProvider: (providerId: string) => Promise<void>;
  connectionStatus: ConnectionStatus;
  voiceState: VoiceState;
  isStreaming?: boolean;
  onSendMessage: (content: string, language: WrittenLanguage) => void;
  onCancelStream?: () => void;
  onClearSession: () => void;
  onPolicyNotice?: (message: string) => void;
}

export function ConversationScreen({
  messages,
  activeSessionId,
  sessionIds,
  onSelectSession,
  onCreateSession,
  providers,
  selectedProviderId,
  onSelectProvider,
  connectionStatus,
  voiceState,
  isStreaming = false,
  onSendMessage,
  onCancelStream,
  onClearSession,
  onPolicyNotice,
}: ConversationScreenProps) {
  const [input, setInput] = useState('');
  const [language, setLanguage] = useState<WrittenLanguage>('hinglish');
  const [searchQuery, setSearchQuery] = useState('');
  const [showRtlDeck, setShowRtlDeck] = useState(false);
  const [utf8Status, setUtf8Status] = useState<string | null>(null);
  const [utf8Testing, setUtf8Testing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [newThreadDraft, setNewThreadDraft] = useState('');
  const [showNewThreadInput, setShowNewThreadInput] = useState(false);
  const [switchingProvider, setSwitchingProvider] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const llmProviders = useMemo(
    () => providers.filter((p) => !p.localFirst && p.categories.includes('llm')),
    [providers],
  );

  const composerProfile = useMemo(
    () =>
      detectScriptProfile(
        input || (language === 'arabic' ? 'ا' : language === 'urdu' ? 'ا' : ''),
        language,
      ),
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

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    onSendMessage(trimmed, language);
    setInput('');
    setTimeout(() => scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
  };

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId((prev) => (prev === msg.id ? null : prev)), 1600);
    } catch {
      setUtf8Status('Clipboard access blocked in this browser context.');
    }
  };

  const handleSpeakMessage = (msg: ChatMessage) => {
    const profile = detectScriptProfile(msg.content, msg.language);
    const candidateLang =
      profile.script === 'arabic' || profile.script === 'mixed-arabic'
        ? 'arabic'
        : msg.language ?? 'hinglish';
    const check = validateSpokenLanguage(candidateLang);
    if (!check.valid) {
      const warning =
        check.error ??
        'Spoken output is strictly locked to Hinglish and Urdu. Written Arabic text is display-only.';
      setUtf8Status(warning);
      onPolicyNotice?.(warning);
      return;
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setUtf8Status('Browser SpeechSynthesis API is not available in this environment.');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(msg.content);
    utter.lang = check.normalized === 'urdu' ? 'ur-PK' : 'en-IN';
    window.speechSynthesis.speak(utter);
  };

  const handleRetryFromMessage = (idx: number) => {
    const target = filteredMessages[idx];
    if (!target || isStreaming) return;
    if (target.role === 'user') {
      onSendMessage(target.content, target.language ?? language);
      return;
    }
    const prevUser = [...filteredMessages.slice(0, idx)]
      .reverse()
      .find((m) => m.role === 'user');
    if (prevUser) {
      onSendMessage(prevUser.content, prevUser.language ?? language);
    }
  };

  const handleVerifyUtf8RoundTrip = async () => {
    setUtf8Testing(true);
    setUtf8Status(null);
    const probeText = `${RTL_ACCEPTANCE_SAMPLES[0].text} | ${RTL_ACCEPTANCE_SAMPLES[1].text} | مے\u200Cخانہ`;
    try {
      const data = await verifyUtf8RoundTrip(probeText, language);
      const exactMatch = data.ok && data.text === probeText;
      setUtf8Status(
        exactMatch
          ? `UTF-8 PASS: ${data.charLength} chars (${data.byteLength} bytes), ZWNJ preserved: ${String(data.preservedZwnj)}`
          : data.error ?? 'UTF-8 mismatch detected during server round-trip.',
      );
    } catch {
      setUtf8Status('UTF-8 round-trip check failed: gateway unreachable.');
    } finally {
      setUtf8Testing(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-[calc(100vh-8.5rem)] min-h-[560px]">
      <Panel className="lg:col-span-3 flex flex-col overflow-hidden">
        <div className="px-4 py-3.5 border-b border-ivory-warm/[0.08] bg-[#101618] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-ivory-warm">Sessions</div>
            <div className="text-[11px] text-[#7E8B97]">Local conversation threads</div>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowNewThreadInput((v) => !v)}
          >
            <MessageSquarePlus className="h-3.5 w-3.5 text-gold-champagne" />
            <span>New</span>
          </Button>
        </div>

        {showNewThreadInput && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = newThreadDraft.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-');
              if (!clean) return;
              onCreateSession(clean);
              setNewThreadDraft('');
              setShowNewThreadInput(false);
            }}
            className="p-2.5 border-b border-white/[0.08] bg-[#0E1315]/80 flex items-center gap-1.5"
          >
            <input
              type="text"
              value={newThreadDraft}
              onChange={(e) => setNewThreadDraft(e.target.value)}
              placeholder="thread-name"
              className="flex-1 min-w-0 rounded bg-[#141A1D] border border-white/[0.1] px-2 py-1 text-xs font-mono text-ivory-warm focus:outline-none focus:border-gold-champagne"
            />
            <Button size="sm" variant="primary" type="submit">
              Add
            </Button>
          </form>
        )}

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {sessionIds.map((sid) => {
            const active = sid === activeSessionId;
            return (
              <button
                key={sid}
                type="button"
                onClick={() => onSelectSession(sid)}
                className={`w-full min-h-10 rounded-lg px-3 py-2 text-start text-sm flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  active
                    ? 'bg-emerald-deep/62 text-ivory-warm shadow-[inset_2px_0_0_#C5A46D] font-medium'
                    : 'text-[#9AA5B1] hover:bg-ivory-warm/[0.04] hover:text-ivory-warm'
                }`}
              >
                <span className="truncate font-mono">{sid}</span>
                {active && (
                  <span className="text-[10px] font-mono text-gold-champagne tabular-nums">
                    {messages.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Provider / Model Selector */}
        <div className="p-3 border-t border-white/[0.08] bg-[#0E1315] space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center gap-1">
              <Cpu className="h-3 w-3 text-gold-champagne" />
              <span>Primary Brain Provider</span>
            </span>
            {switchingProvider && <span className="font-mono text-gold-champagne">Saving...</span>}
          </div>
          <select
            aria-label="Primary Brain Provider"
            value={selectedProviderId}
            disabled={switchingProvider}
            onChange={(e) => {
              const nextId = e.target.value;
              setSwitchingProvider(true);
              void onSelectProvider(nextId).finally(() => setSwitchingProvider(false));
            }}
            className="w-full rounded-md bg-[#141A1D] border border-white/[0.1] px-2.5 py-1.5 text-xs text-ivory-warm focus:outline-none focus:border-gold-champagne"
          >
            {llmProviders.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.configuredInEnv ? 'Env Active' : 'Not Configured'})
              </option>
            ))}
          </select>
        </div>
      </Panel>

      {/* Main Assistant-UI Thread Workspace */}
      <Panel className="lg:col-span-9 flex flex-col overflow-hidden">
        {/* Header Bar */}
        <div className="px-4 py-3.5 border-b border-ivory-warm/[0.08] flex flex-wrap items-center justify-between gap-2 bg-[#101618]">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium text-ivory-warm">{activeSessionId}</span>
            <span className="text-gold-champagne">/</span>
            <StatusToneText tone="healthy">Persisted thread</StatusToneText>
            <span className="text-gold-champagne">/</span>
            <StatusToneText tone="info">Voice {voiceState}</StatusToneText>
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
                className="w-full sm:w-48 rounded-md bg-[#141A1D] border border-white/[0.08] ps-8 pe-2.5 py-1 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-gold-champagne"
              />
            </div>

            {/* Written Input Mode Selector */}
            <div className="inline-flex rounded-md bg-[#141A1D] border border-white/[0.08] p-0.5 text-xs">
              {(
                [
                  ['hinglish', 'Hinglish'],
                  ['hindi', 'Hindi'],
                  ['english', 'English'],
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
                      ? 'bg-emerald-deep text-ivory-warm font-medium'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <Button
              size="sm"
              variant={showRtlDeck ? 'secondary' : 'outline'}
              onClick={() => setShowRtlDeck((v) => !v)}
            >
              <FlaskConical className="h-3.5 w-3.5 text-gold-champagne" />
              <span>RTL Deck</span>
            </Button>

            <Button size="sm" variant="ghost" onClick={onClearSession}>
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear</span>
            </Button>
          </div>
        </div>

        {/* Spoken vs Written Policy Note */}
        <div className="px-4 py-2 bg-[#101618]/80 border-b border-ivory-warm/[0.06] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#9AA5B1]">
          <span>
            Written display supports Arabic Naskh and Urdu Nastaliq. Spoken output stays Hinglish and Urdu.
          </span>
          {utf8Status && (
            <span className="font-mono text-emerald-300 flex items-center gap-1">
              <CheckCircle2 className="h-3 w-3 shrink-0" />
              <span>{utf8Status}</span>
            </span>
          )}
        </div>

        {/* Collapsible RTL Verification Deck */}
        {showRtlDeck && (
          <div className="px-4 py-3 bg-[#10181B] border-b border-white/[0.08] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-ivory-warm">
                Arabic, Urdu &amp; Mixed-Direction Verification Phrases
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleVerifyUtf8RoundTrip}
                  disabled={utf8Testing}
                >
                  {utf8Testing ? 'Checking UTF-8...' : 'Verify Server UTF-8 Round-Trip'}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    for (const sample of RTL_ACCEPTANCE_SAMPLES) {
                      onSendMessage(sample.text, sample.writtenLanguage);
                    }
                  }}
                >
                  Send 6 Samples Live
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
              {RTL_ACCEPTANCE_SAMPLES.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => onSendMessage(sample.text, sample.writtenLanguage)}
                  className="rounded-lg bg-[#0E1315] hover:bg-white/[0.05] border border-white/[0.08] p-2.5 text-start space-y-1 cursor-pointer transition-colors"
                >
                  <div className="text-[10px] font-mono uppercase text-gold-champagne flex items-center justify-between">
                    <span>{sample.label}</span>
                    <span className="text-slate-500">dir=&quot;{sample.expectedDir}&quot;</span>
                  </div>
                  <BidiText
                    text={sample.text}
                    languageHint={sample.writtenLanguage}
                    as="div"
                    className="text-xs text-ivory-warm"
                  />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Transcript Stream */}
        <div className="flex-1 overflow-y-auto px-4 py-5 space-y-4">
          {filteredMessages.length === 0 ? (
            <EmptyState
              className="h-full border-dashed bg-transparent"
              title={
                searchQuery.trim()
                  ? 'No matching messages found'
                  : `Thread "${activeSessionId}" ready`
              }
              description={
                searchQuery.trim()
                  ? 'Try searching in Hinglish, Roman Urdu, Urdu script, or Arabic script.'
                  : connectionStatus === 'connected'
                    ? 'Connected to the Mode A local runtime. Send a message to start this thread.'
                    : 'Send a prompt below to stream a live response from the Python brain.'
              }
            />
          ) : (
            filteredMessages.map((msg, idx) => {
              const profile = detectScriptProfile(msg.content, msg.language);
              const scriptLabel =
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
                    className={`max-w-[42rem] rounded-2xl px-4 py-3 text-sm border ${
                      msg.role === 'user'
                        ? 'bg-emerald-deep/50 border-gold-champagne/30 text-ivory-warm'
                        : msg.role === 'system'
                          ? 'bg-amber-500/10 border-amber-400/25 text-amber-200 text-xs'
                          : 'bg-[#101618] border-ivory-warm/[0.08] text-[#E7E1D4]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4 text-[11px] text-[#7E8B97] mb-1.5">
                      <span>
                        {msg.role === 'user' ? 'You' : msg.role === 'assistant' ? 'AYAT' : 'System'}
                        <span className="mx-1.5 text-gold-champagne">/</span>
                        <span className="font-mono">{msg.providerUsed ?? 'Python brain'}</span>
                        <span className="mx-1.5 text-gold-champagne">/</span>
                        {scriptLabel.toLowerCase()}
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {new Date(msg.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <BidiText
                      text={msg.content || (isStreaming ? '▋' : '')}
                      languageHint={msg.language}
                      className={profile.fontClass === 'font-urdu' ? 'text-[15px]' : 'text-sm leading-relaxed'}
                    />

                    {msg.toolActivity && msg.toolActivity.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-white/[0.06] space-y-1">
                        {msg.toolActivity.map((tool) => (
                          <div
                            key={tool.name}
                            className="flex items-center gap-2 text-[11px] font-mono text-slate-400"
                          >
                            <Wrench className="h-3 w-3 text-gold-champagne shrink-0" />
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
                            className="inline-flex items-center gap-1 text-[11px] text-emerald-300 font-mono"
                          >
                            <Database className="h-3 w-3" />
                            <span>{ref}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Assistant-UI message action bar */}
                    {msg.content && (
                      <div className="mt-2 pt-1.5 border-t border-white/[0.05] flex items-center gap-2 text-[11px] text-slate-500">
                        <button
                          type="button"
                          onClick={() => void handleCopyMessage(msg)}
                          className="inline-flex items-center gap-1 hover:text-slate-200 cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSpeakMessage(msg)}
                          className="inline-flex items-center gap-1 hover:text-slate-200 cursor-pointer"
                        >
                          <Volume2 className="h-3 w-3" />
                          <span>Read Aloud</span>
                        </button>
                        <button
                          type="button"
                          disabled={isStreaming}
                          onClick={() => handleRetryFromMessage(idx)}
                          className="inline-flex items-center gap-1 hover:text-slate-200 disabled:opacity-40 cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Retry</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={scrollEndRef} />
        </div>

        {/* Rich Multi-line Composer */}
        <form
          onSubmit={handleSubmit}
          className="p-3.5 border-t border-ivory-warm/[0.08] bg-[#101618] flex items-end gap-2"
        >
          <textarea
            rows={2}
            dir="auto"
            lang={language === 'arabic' ? 'ar' : language === 'urdu' ? 'ur' : 'en'}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleComposerKeyDown}
            placeholder={
              language === 'arabic'
                ? 'اكتب رسالة بالعربية أو نصاً مختلطاً... (Enter للإرسال)'
                : language === 'urdu'
                  ? 'اردو یا رومن اردو میں پیغام لکھیں... (Enter سے بھیجیں)'
                  : 'Message AYAT in Hinglish or Urdu. Enter sends, Shift+Enter adds a line.'
            }
            className={`flex-1 min-h-[72px] resize-none rounded-xl bg-obsidian border border-ivory-warm/[0.1] px-3.5 py-2.5 text-sm text-ivory-warm placeholder:text-[#65747B] focus:outline-none focus:border-gold-champagne ${composerProfile.fontClass}`}
          />
          <div className="flex items-center gap-2 shrink-0">
            {isStreaming && onCancelStream && (
              <Button type="button" variant="danger" size="lg" onClick={onCancelStream}>
                <Square className="h-4 w-4" />
                <span>Stop</span>
              </Button>
            )}
            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={isStreaming || !input.trim()}
            >
              <Send className="h-4 w-4" />
              <span>{isStreaming ? 'Streaming...' : 'Send'}</span>
            </Button>
          </div>
        </form>
      </Panel>
    </div>
  );
}
