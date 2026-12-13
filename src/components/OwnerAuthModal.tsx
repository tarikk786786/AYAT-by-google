import { KeyRound, Lock, LogOut, ShieldCheck, Unlock, X } from 'lucide-react';
import { useState } from 'react';
import { Button, StatusToneText, TextInput } from './ui/Primitives.tsx';
import {
  claimOwnerPasscode,
  loginOwnerPasscode,
  logoutOwnerSession,
} from '../lib/ayatClient.ts';
import type { OwnerAuthStatusPayload } from '../types/ayat.ts';

interface OwnerAuthModalProps {
  open: boolean;
  onClose: () => void;
  authStatus: OwnerAuthStatusPayload | null;
  onRefreshAuthStatus: () => Promise<void>;
}

export function OwnerAuthModal({
  open,
  onClose,
  authStatus,
  onRefreshAuthStatus,
}: OwnerAuthModalProps) {
  const [passcode, setPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  if (!open) return null;

  const isClaimed = Boolean(authStatus?.envPasscodeConfigured || authStatus?.claimedInDb);
  const isAuthenticated = Boolean(authStatus?.authenticated);
  const protectionActive = Boolean(authStatus?.protectionActive);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = isClaimed
        ? await loginOwnerPasscode(passcode.trim())
        : await claimOwnerPasscode(passcode.trim());
      if (res.ok) {
        setPasscode('');
        setFeedback({
          ok: true,
          text: isClaimed
            ? 'Owner session unlocked. Bearer token active for protected routes.'
            : 'Owner passcode claimed in SQLite scrypt vault and session unlocked.',
        });
        await onRefreshAuthStatus();
      } else {
        setFeedback({ ok: false, text: res.error ?? 'Authentication failed.' });
      }
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Request failed' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setSubmitting(true);
    try {
      await logoutOwnerSession();
      setFeedback({ ok: true, text: 'Owner session locked and Bearer token revoked.' });
      await onRefreshAuthStatus();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="AYAT Owner Security Session"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl bg-[#141A1D] border border-white/[0.12] shadow-2xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-emerald-deep text-gold-champagne flex items-center justify-center shrink-0">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-ivory-warm">
                Owner Session &amp; Scrypt Vault
              </h2>
              <div className="flex items-center gap-2 mt-0.5">
                <StatusToneText tone={isAuthenticated ? 'healthy' : 'warning'}>
                  {isAuthenticated ? 'Session Unlocked' : 'Locked'}
                </StatusToneText>
                <span className="text-slate-600">·</span>
                <span className="text-[11px] font-mono text-slate-400">
                  {protectionActive ? 'Protected Routes Guarded' : 'Open First-Claim Mode'}
                </span>
              </div>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close security modal">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="rounded-lg bg-[#0E1315] border border-white/[0.08] p-3 text-xs text-slate-300 space-y-1 leading-relaxed">
          <div className="flex items-center gap-1.5 text-ivory-warm font-medium">
            <ShieldCheck className="h-3.5 w-3.5 text-gold-champagne" />
            <span>Protected Endpoints</span>
          </div>
          <p className="text-slate-400">
            Owner auth guards sensitive controls including{' '}
            <code className="text-gold-champagne">PATCH /api/companion</code>,{' '}
            <code className="text-gold-champagne">POST /api/mcp/servers/:id/probe</code>, and{' '}
            <code className="text-gold-champagne">POST /api/evolve/run</code>. Passcodes are hashed
            with scrypt on the Node/Python backend.
          </p>
        </div>

        {isClaimed && isAuthenticated && protectionActive ? (
          <div className="space-y-3">
            <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-3 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
              <Unlock className="h-4 w-4 shrink-0" />
              <span>Active owner Bearer session authenticated for protected routes.</span>
            </div>
            <Button
              variant="danger"
              className="w-full"
              disabled={submitting}
              onClick={() => void handleLogout()}
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Lock &amp; Revoke Session</span>
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-300">
                {isClaimed
                  ? 'Enter Owner Passcode to Unlock Session'
                  : 'Set Owner Passcode (min 8 chars) to Claim Vault'}
              </span>
              <TextInput
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder={isClaimed ? 'Enter owner passcode...' : 'Create 8+ char owner passcode...'}
                autoComplete="current-password"
              />
            </label>
            <Button
              type="submit"
              variant="primary"
              className="w-full"
              disabled={submitting || passcode.trim().length < (isClaimed ? 1 : 8)}
            >
              {isClaimed ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
              <span>
                {submitting
                  ? 'Verifying...'
                  : isClaimed
                    ? 'Unlock Owner Session'
                    : 'Claim Owner Vault'}
              </span>
            </Button>
          </form>
        )}

        {feedback && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs font-mono ${
              feedback.ok
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
                : 'bg-rose-500/10 border-rose-500/25 text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>
    </div>
  );
}
