import {
  avatarModeHonestyLabel,
  resolveExpression,
} from '../lib/emotionExpressionEngine.ts';
import { useAyatStore } from '../store/useAyatStore.ts';
import type { VoiceState } from '../types/ayat.ts';

interface CompanionPortraitProps {
  name?: string;
  mood?: string;
  voiceState: VoiceState;
  audioLevel?: number;
  reducedMotion?: boolean;
  compact?: boolean;
}

export function CompanionPortrait({
  name = 'AYAT',
  mood = 'caring',
  voiceState,
  audioLevel,
  reducedMotion = false,
  compact = false,
}: CompanionPortraitProps) {
  const expression = resolveExpression(mood);
  const speaking = voiceState === 'speaking';
  const storeLevel = useAyatStore((s) => (speaking && audioLevel === undefined ? s.audioLevel : 0));
  const level = Math.max(0, Math.min(audioLevel ?? storeLevel, 1));
  const mouthOpen = speaking ? 2.5 + level * 8 : 0;
  const mouthPath = expression.smile ? 'M137 207 Q160 222 183 207' : 'M143 211 Q160 214 177 211';
  const honesty = avatarModeHonestyLabel(compact ? 'compact' : 'portrait');

  return (
    <div
      className={`ayat-portrait-stage ${compact ? 'ayat-portrait-compact' : ''} mood-${expression.emotionId} voice-${voiceState}`}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-unmapped-mood={expression.unmapped ? 'true' : 'false'}
      role="img"
      aria-label={`${name} ${honesty}, ${expression.label}, ${voiceState}`}
    >
      <div className="ayat-portrait-aura" aria-hidden="true" />
      <svg className="ayat-portrait-svg" viewBox="0 0 320 350" aria-hidden="true">
        <defs>
          <linearGradient id="ayat-hijab" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#286d61" />
            <stop offset="0.55" stopColor="#17473f" />
            <stop offset="1" stopColor="#0b2424" />
          </linearGradient>
          <linearGradient id="ayat-hijab-edge" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#c5a46d" stopOpacity=".15" />
            <stop offset=".48" stopColor="#ead5a7" stopOpacity=".9" />
            <stop offset="1" stopColor="#c5a46d" stopOpacity=".2" />
          </linearGradient>
          <radialGradient id="ayat-face" cx=".38" cy=".25" r=".8">
            <stop offset="0" stopColor="#f3d8c3" />
            <stop offset=".7" stopColor="#d9ad91" />
            <stop offset="1" stopColor="#b77e68" />
          </radialGradient>
          <linearGradient id="ayat-garment" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#1d5148" />
            <stop offset="1" stopColor="#0b1d20" />
          </linearGradient>
          <filter id="ayat-soft-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="8" />
          </filter>
        </defs>

        <ellipse cx="160" cy="327" rx="94" ry="15" fill="#000" opacity=".32" />
        <path d="M54 350 C62 286 91 260 133 254 L187 254 C229 260 258 286 266 350Z" fill="url(#ayat-garment)" stroke="#c5a46d" strokeOpacity=".3" />
        <path d="M123 246 L122 278 Q160 302 198 278 L197 246Z" fill="url(#ayat-face)" />
        <g className="ayat-portrait-head">
          <path d="M75 166 C65 94 91 39 160 33 C229 39 255 94 245 166 C239 221 213 270 160 280 C107 270 81 221 75 166Z" fill="url(#ayat-hijab)" stroke="#c5a46d" strokeOpacity=".48" strokeWidth="1.5" />
          <path d="M91 125 C88 72 116 48 160 47 C204 48 232 72 229 125 C221 89 197 69 160 69 C123 69 99 89 91 125Z" fill="#0b2424" opacity=".56" />
          <path d="M101 123 C108 89 130 79 160 79 C190 79 212 89 219 123 C226 158 218 214 191 239 C181 249 171 254 160 255 C149 254 139 249 129 239 C102 214 94 158 101 123Z" fill="url(#ayat-face)" />
          <path d="M99 128 C104 93 123 74 160 72 C197 74 216 93 221 128" fill="none" stroke="url(#ayat-hijab-edge)" strokeWidth="2.3" />
          <path d="M90 144 C86 202 102 247 132 270 C103 262 78 239 68 205 C61 175 69 137 86 110Z" fill="#123a35" opacity=".88" />
          <path d="M230 144 C234 202 218 247 188 270 C217 262 242 239 252 205 C259 175 251 137 234 110Z" fill="#0d2c2b" opacity=".88" />
          <path d="M89 220 C104 257 126 281 160 290 C194 281 216 257 231 220 C219 275 194 296 160 304 C126 296 101 275 89 220Z" fill="#17473f" stroke="#c5a46d" strokeOpacity=".42" />
          <path
            d="M115 146 Q133 137 148 145"
            className="ayat-portrait-brow"
            fill="none"
            stroke="#65483f"
            strokeWidth={expression.browsRaised ? 4.6 : 4}
            strokeLinecap="round"
            transform={expression.browsRaised ? 'translate(0 -2)' : undefined}
          />
          <path
            d="M172 145 Q187 137 205 146"
            className="ayat-portrait-brow"
            fill="none"
            stroke="#65483f"
            strokeWidth={expression.browsRaised ? 4.6 : 4}
            strokeLinecap="round"
            transform={expression.browsRaised ? 'translate(0 -2)' : undefined}
          />

          <g className="ayat-portrait-eyes" opacity={expression.gazeSoft ? 0.92 : 1}>
            <path d="M116 164 Q132 151 149 164 Q133 179 116 164Z" fill="#fff8ef" />
            <path d="M171 164 Q188 151 204 164 Q188 179 171 164Z" fill="#fff8ef" />
            <circle cx="133" cy="164" r="6.2" fill="#59483e" />
            <circle cx="188" cy="164" r="6.2" fill="#59483e" />
            <circle cx="135" cy="162" r="2" fill="#fff" />
            <circle cx="190" cy="162" r="2" fill="#fff" />
            <path d="M115 164 Q132 151 150 164" fill="none" stroke="#694a40" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M170 164 Q188 151 205 164" fill="none" stroke="#694a40" strokeWidth="2.2" strokeLinecap="round" />
            <path className="ayat-portrait-blink" d="M113 164 Q132 164 151 164 M168 164 Q188 164 207 164" fill="none" stroke="#694a40" strokeWidth="8" strokeLinecap="round" />
          </g>

          <ellipse cx="119" cy="191" rx="12" ry="6" fill="#d77f78" opacity=".13" />
          <ellipse cx="201" cy="191" rx="12" ry="6" fill="#d77f78" opacity=".13" />
          <path d="M160 169 Q155 187 160 193 Q164 196 167 192" fill="none" stroke="#a87867" strokeWidth="2" strokeLinecap="round" opacity=".7" />
          {speaking ? (
            <ellipse
              cx="160"
              cy="210"
              rx={7 + level * 4}
              ry={mouthOpen}
              fill="#753e43"
              stroke="#8a4e4f"
              strokeWidth="1.4"
              className="ayat-portrait-speaking-mouth"
            />
          ) : (
            <path d={mouthPath} fill="none" stroke="#985b5c" strokeWidth="3" strokeLinecap="round" className="ayat-portrait-mouth" />
          )}
          <path d="M160 42 C117 42 91 67 85 113 C77 78 97 34 160 27 C223 34 243 78 235 113 C229 67 203 42 160 42Z" fill="#123b36" />
          <path d="M83 119 C71 155 75 214 101 251" fill="none" stroke="url(#ayat-hijab-edge)" strokeWidth="2" opacity=".8" />
          <path d="M237 119 C249 155 245 214 219 251" fill="none" stroke="url(#ayat-hijab-edge)" strokeWidth="2" opacity=".8" />
          <circle cx="226" cy="243" r="5" fill="#c5a46d" />
          <circle cx="226" cy="243" r="2" fill="#f7f2e7" />
        </g>
      </svg>
      <div className="ayat-portrait-caption">
        <span className="ayat-portrait-name">{name}</span>
        <span className="ayat-portrait-divider">·</span>
        <span>{expression.label}</span>
      </div>
      <span className="ayat-portrait-note">{honesty}</span>
    </div>
  );
}
