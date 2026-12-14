import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import type { CanonicalEventEnvelope } from '../types/ayat.ts';

export interface ToastItem {
  id: string;
  kind: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message?: string;
}

export function eventToToast(evt: CanonicalEventEnvelope): ToastItem | null {
  const type = String(evt.type || '');
  if (type === 'approval.created' || type === 'security.approval_required') {
    return {
      id: evt.eventId,
      kind: 'warning',
      title: 'Approval Required',
      message: String(evt.payload?.action || evt.payload?.reason || 'Owner confirmation needed'),
    };
  }
  if (type === 'task.completed' || type === 'workflow.updated') {
    return {
      id: evt.eventId,
      kind: 'success',
      title: type === 'workflow.updated' ? 'Workflow Updated' : 'Task Completed',
      message: String(evt.payload?.name || evt.payload?.title || evt.source || ''),
    };
  }
  if (type.endsWith('.failed') || type === 'error') {
    return {
      id: evt.eventId,
      kind: 'error',
      title: 'AYAT Alert',
      message: String(evt.payload?.error || type),
    };
  }
  return null;
}

export function ToastCenter({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
      {toasts.slice(0, 4).map((t) => {
        const border =
          t.kind === 'error'
            ? 'border-rose-500/40 bg-[#1a0d11]/95'
            : t.kind === 'warning'
              ? 'border-amber-400/40 bg-[#19140a]/95'
              : t.kind === 'success'
                ? 'border-emerald-400/40 bg-[#0b1915]/95'
                : 'border-gold-champagne/30 bg-[#0d1216]/95';
        return (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-xl border ${border} px-3.5 py-2.5 shadow-xl backdrop-blur-md flex items-start gap-2.5`}
          >
            {t.kind === 'error' || t.kind === 'warning' ? (
              <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
            ) : t.kind === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0 mt-0.5" />
            ) : (
              <Info className="h-4 w-4 text-gold-champagne shrink-0 mt-0.5" />
            )}
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-ivory-warm">{t.title}</div>
              {t.message && <div className="text-[11px] text-[#9aa5b1] truncate">{t.message}</div>}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="text-[#7c8a96] hover:text-ivory-warm"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
