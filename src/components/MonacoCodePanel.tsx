import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import { Code2 } from 'lucide-react';
import { Panel, PanelHeader } from './ui/Primitives.tsx';

// Configure Monaco locally from installed package (zero external CDN requests)
loader.config({ monaco });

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
        <Editor
          height={`${height}px`}
          language={language}
          value={value}
          theme="vs-dark"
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
      </div>
    </Panel>
  );
}
