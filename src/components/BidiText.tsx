import { detectScriptProfile, segmentBidiText } from '../lib/bidiScript.ts';
import type { WrittenLanguage } from '../types/ayat.ts';

interface BidiTextProps {
  text: string;
  languageHint?: WrittenLanguage | 'ar' | 'ur' | 'en';
  className?: string;
  as?: 'p' | 'span' | 'div';
}

/**
 * Renders Arabic (Noto Naskh Arabic), Urdu (Noto Nastaliq Urdu), Roman Urdu,
 * Hinglish, and mixed-direction text with accurate dir, lang, ligatures,
 * and <bdi dir="ltr"> isolation around embedded English/technical tokens.
 */
export function BidiText({
  text,
  languageHint,
  className = '',
  as = 'p',
}: BidiTextProps) {
  const profile = detectScriptProfile(text, languageHint);
  const segments = segmentBidiText(text, profile.dir === 'rtl');
  const Tag = as;

  const combinedClass = [
    profile.fontClass,
    profile.dir === 'rtl' ? 'text-start' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <Tag dir={profile.dir} lang={profile.lang} className={combinedClass}>
      {segments.map((seg, idx) =>
        seg.isolateLtr ? (
          <bdi key={idx} dir="ltr" className="font-sans inline-block px-0.5">
            {seg.text}
          </bdi>
        ) : (
          <span key={idx}>{seg.text}</span>
        ),
      )}
    </Tag>
  );
}
