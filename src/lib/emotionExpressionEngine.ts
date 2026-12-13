/**
 * Shared companion emotion → expression map.
 * Mood is a communication/visual layer only — never claimed as real feelings.
 * Source of truth for IDs remains the Python companion_state API.
 */

export const COMPANION_EMOTION_IDS = [
  'happy',
  'excited',
  'affectionate',
  'caring',
  'curious',
  'playful',
  'shy',
  'empathetic',
  'concerned',
  'comforting',
  'calm',
  'focused',
  'thoughtful',
  'proud',
  'disappointed',
  'apologetic',
  'surprised',
  'romantic',
  'reassuring',
  'neutral',
] as const;

export const PERSONA_DISPLAY_STATES = ['attentive', 'thinking', 'warm'] as const;

export type CompanionEmotionId = (typeof COMPANION_EMOTION_IDS)[number];
export type PersonaDisplayState = (typeof PERSONA_DISPLAY_STATES)[number];

export type AvatarModeLabel =
  | '2D portrait / expression preview'
  | 'VXE 2D visual core'
  | 'VXE 3D core'
  | 'Compact / low-resource mode'
  | '3D character (requires licensed rig — not present)';

export interface ExpressionTargets {
  emotionId: CompanionEmotionId | PersonaDisplayState | 'neutral';
  label: string;
  intensity: number;
  smile: boolean;
  browsRaised: boolean;
  gazeSoft: boolean;
  unmapped: boolean;
}

const LABELS: Record<string, string> = {
  attentive: 'Attentive',
  thinking: 'Thoughtful',
  warm: 'Warm',
  happy: 'Warm and happy',
  excited: 'Excited',
  affectionate: 'Affectionate',
  caring: 'Caring',
  curious: 'Curious',
  playful: 'Playful',
  shy: 'Shy',
  empathetic: 'Empathetic',
  concerned: 'Concerned',
  comforting: 'Comforting',
  calm: 'Calm',
  focused: 'Focused',
  thoughtful: 'Thoughtful',
  proud: 'Proud',
  disappointed: 'Disappointed',
  apologetic: 'Apologetic',
  surprised: 'Surprised',
  romantic: 'Affectionate',
  reassuring: 'Reassuring',
  neutral: 'Neutral',
};

const SMILE = new Set([
  'happy',
  'affectionate',
  'caring',
  'warm',
  'playful',
  'comforting',
  'reassuring',
  'proud',
  'excited',
  'romantic',
]);

const BROWS = new Set(['surprised', 'curious', 'concerned', 'excited']);
const SOFT_GAZE = new Set(['caring', 'affectionate', 'empathetic', 'comforting', 'shy', 'warm', 'romantic']);

export function normalizeEmotionId(raw: string | null | undefined): {
  id: string;
  unmapped: boolean;
} {
  const cleaned = String(raw || '').trim().toLowerCase();
  if (!cleaned) return { id: 'neutral', unmapped: false };
  if (LABELS[cleaned]) return { id: cleaned, unmapped: false };
  return { id: 'neutral', unmapped: true };
}

export function resolveExpression(
  mood: string | null | undefined,
  opts?: { intensity?: number },
): ExpressionTargets {
  const { id, unmapped } = normalizeEmotionId(mood);
  const intensity = Math.max(0, Math.min(1, opts?.intensity ?? 0.65));
  return {
    emotionId: id as ExpressionTargets['emotionId'],
    label: LABELS[id] || 'Neutral',
    intensity,
    smile: SMILE.has(id),
    browsRaised: BROWS.has(id),
    gazeSoft: SOFT_GAZE.has(id),
    unmapped,
  };
}

export function avatarModeHonestyLabel(
  mode: 'portrait' | 'orb' | 'core3d' | 'compact' | 'rigged',
): AvatarModeLabel {
  switch (mode) {
    case 'portrait':
      return '2D portrait / expression preview';
    case 'orb':
      return 'VXE 2D visual core';
    case 'core3d':
      return 'VXE 3D core';
    case 'compact':
      return 'Compact / low-resource mode';
    case 'rigged':
      return '3D character (requires licensed rig — not present)';
    default:
      return '2D portrait / expression preview';
  }
}
