import type { AutonomyMode } from '../types/ayat.ts';

export interface AutonomyModeMeta {
  id: AutonomyMode;
  label: string;
  tagline: string;
  description: string;
  badgeTone: 'info' | 'healthy' | 'warning' | 'danger';
  allowsAutomaticReadOnly: boolean;
  allowsAutomaticReversible: boolean;
  requiresApprovalForHighImpact: true;
}

export const AUTONOMY_MODE_DETAILS: Readonly<Record<AutonomyMode, AutonomyModeMeta>> = {
  manual: {
    id: 'manual',
    label: 'Manual',
    tagline: 'Ask before every tool or write',
    description:
      'Every non-trivial tool execution, file change, and external action requires explicit user confirmation.',
    badgeTone: 'info',
    allowsAutomaticReadOnly: false,
    allowsAutomaticReversible: false,
    requiresApprovalForHighImpact: true,
  },
  assisted: {
    id: 'assisted',
    label: 'Assisted',
    tagline: 'Read-only automatic, edits ask',
    description:
      'Read-only diagnostics and memory lookups run automatically; reversible writes and external calls pause for confirmation.',
    badgeTone: 'healthy',
    allowsAutomaticReadOnly: true,
    allowsAutomaticReversible: false,
    requiresApprovalForHighImpact: true,
  },
  supervised: {
    id: 'supervised',
    label: 'Supervised (Default)',
    tagline: 'Safe workspace ops allowed, high-impact gated',
    description:
      'Read-only and reversible workspace operations execute within budget; external and irreversible actions always require signed approval.',
    badgeTone: 'healthy',
    allowsAutomaticReadOnly: true,
    allowsAutomaticReversible: true,
    requiresApprovalForHighImpact: true,
  },
  autonomous: {
    id: 'autonomous',
    label: 'Autonomous (Bounded)',
    tagline: 'Full workflow execution; critical actions still gated',
    description:
      'Allows autonomous execution within strict workspace confinement, outbound domain allowlists, and token/call budgets. High-impact actions still require persisted HMAC approval.',
    badgeTone: 'warning',
    allowsAutomaticReadOnly: true,
    allowsAutomaticReversible: true,
    requiresApprovalForHighImpact: true,
  },
};

export const HIGH_IMPACT_ACTION_TYPES: ReadonlySet<string> = new Set([
  'delete_data',
  'send_email',
  'send_message',
  'desktop_control',
  'apply_update',
  'revoke_device',
  'emergency_lock',
  'expand_scope',
]);

export function getAutonomyModeMeta(mode: string | undefined | null): AutonomyModeMeta {
  if (mode === 'manual' || mode === 'assisted' || mode === 'supervised' || mode === 'autonomous') {
    return AUTONOMY_MODE_DETAILS[mode];
  }
  return AUTONOMY_MODE_DETAILS.supervised;
}

export function computeBudgetUsagePercent(used: number, limit: number): number {
  if (!Number.isFinite(used) || !Number.isFinite(limit) || limit <= 0 || used <= 0) {
    return 0;
  }
  return Math.min(100, Math.round((used / limit) * 100));
}

export function isHighImpactAction(actionType: string, tier?: string): boolean {
  const normalizedAction = actionType.trim().toLowerCase();
  const normalizedTier = (tier ?? '').trim().toLowerCase();
  if (HIGH_IMPACT_ACTION_TYPES.has(normalizedAction)) return true;
  return normalizedTier === 'external' || normalizedTier === 'irreversible' || normalizedTier === 'admin';
}

export function summarizePolicyDecision(decision: 'allow' | 'ask_every_time' | 'deny'): string {
  switch (decision) {
    case 'allow':
      return 'Allowed automatically within budget & workspace bounds';
    case 'deny':
      return 'Strictly blocked by persistent Control Plane policy';
    case 'ask_every_time':
    default:
      return 'Paused for explicit signed owner approval';
  }
}
