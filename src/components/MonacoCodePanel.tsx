import { Code2 } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Panel, PanelHeader } from './ui/Primitives.tsx';

/**
 * Monaco is heavy (workers + language modes). It must NEVER join the startup
 * bundle: the operations screens import this component eagerly, so the editor
 * itself is lazy-loaded here and configured from the local package (zero CDN).
 * Until it arrives — or if it fails — a lightweight textarea shows the same
 * value and accepts the same edits, so the panel is never broken or blank.
 */
const LazyEditor = lazy(async () => {
  const [{ default: Editor, loader }, monaco] = await Promise.all([
    import('@monaco-editor/react'),
    import('monaco-editor'),
  ]);
  loader.config({ monaco });
  return { default: Editor };
});

interface MonacoCodePanelProps {
  title: string;
  subtitle?: string;
  value: string;
  onChange?: (next: string) => void;
  language?: 'json' | 'typescript' | 'python' | 'markdown';
  readOnly?: boolean;
  height?: number;
  headerAction?: React.ReactNode;
}

function TextFallback({
  value,
  onChange,
  readOnly,
  height,
  language,
}: Required<Pick<MonacoCodePanelProps, 'value' | 'height' | 'language'>> &
  Pick<MonacoCodePanelProps, 'onChange' | 'readOnly'>) {
  return (
    <textarea
      value={value}
      readOnly={readOnly}
      spellCheck={false}
      aria-label={`Code editor (${language})`}
      onChange={(e) => onChange?.(e.target.value)}
      className="h-full w-full resize-none bg-[#0E1315] p-3 font-mono text-xs leading-5 text-ivory-warm outline-none"
      style={{ height }}
    />
  );
}

export function MonacoCodePanel({
  title,
  subtitle,
  value,
  onChange,
  language = 'json',
  readOnly = false,
  height = 280,
  headerAction,
}: MonacoCodePanelProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [language]);

  return (
    <Panel className="overflow-hidden">
      <PanelHeader
        title={
          <span className="inline-flex items-center gap-2">
            <Code2 className="h-4 w-4 text-gold-champagne" />
            <span>{title}</span>
          </span>
        }
        subtitle={subtitle}
        action={headerAction}
      />
      <div className="bg-[#0E1315]" style={{ height }}>
        {failed ? (
          <TextFallback value={value} onChange={onChange} readOnly={readOnly} height={height} language={language} />
        ) : (
          <Suspense
            fallback={
              <TextFallback value={value} onChange={onChange} readOnly={readOnly} height={height} language={language} />
            }
          >
            <LazyEditor
              height={`${height}px`}
              language={language}
              value={value}
              theme="vs-dark"
              loading={
                <TextFallback value={value} onChange={onChange} readOnly={readOnly} height={height} language={language} />
              }
              onChange={(v) => onChange?.(v ?? '')}
              options={{
                readOnly,
                minimap: { enabled: false },
                fontSize: 12,
                fontFamily: '"JetBrains Mono", ui-monospace, monospace',
                lineNumbersMinChars: 3,
                scrollBeyondLastLine: false,
                wordWrap: 'on',
                padding: { top: 10, bottom: 10 },
                automaticLayout: true,
              }}
            />
          </Suspense>
        )}
      </div>
    </Panel>
  );
}
