import { AlertTriangle, Check, ShieldAlert, X } from 'lucide-react';
import type { ApprovalRequest } from '../types/ayat.ts';

interface ApprovalModalProps {
  request: ApprovalRequest | null;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onClose: () => void;
}

export function ApprovalModal({ request, onApprove, onReject, onClose }: ApprovalModalProps) {
  if (!request) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Consequential Action Approval Required"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-[#141923] border border-amber-400/30 shadow-2xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-amber-500/15 text-amber-300 flex items-center justify-center shrink-0">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Explicit Approval Required
              </h2>
              <p className="text-xs font-mono text-amber-300 uppercase">
                Risk Tier: {request.riskTier} · Action: {request.actionType}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close approval modal"
            className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-lg bg-[#0E1117] border border-white/[0.08] p-3.5 space-y-2 text-sm">
          <div className="font-medium text-slate-100">{request.title}</div>
          <p className="text-slate-400 text-xs leading-relaxed">{request.description}</p>
          <div className="pt-2 border-t border-white/[0.06] grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-slate-500 block">Target</span>
              <span className="text-slate-200 font-mono break-all">{request.target}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Requested By</span>
              <span className="text-slate-200">{request.requestedBy}</span>
            </div>
          </div>
        </div>

        {request.isSample && (
          <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 border border-amber-400/25 px-3 py-2 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
            <span>
              SAMPLE PREVIEW MODE: Approving here records a UI audit entry only. No external email,
              message, or desktop OS command is executed while AYAT is disconnected.
            </span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => onReject(request.id)}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium bg-white/[0.06] text-slate-200 hover:bg-white/[0.1] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            <span>Reject Action</span>
          </button>
          <button
            type="button"
            onClick={() => onApprove(request.id)}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold bg-cyan-500 text-[#090B10] hover:bg-cyan-400 cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Confirm &amp; Approve</span>
          </button>
        </div>
      </div>
    </div>
  );
}
