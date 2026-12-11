import type { WrittenLanguage } from '../types/ayat.ts';

export interface ScriptProfile {
  script: 'urdu' | 'arabic' | 'mixed-urdu' | 'mixed-arabic' | 'latin';
  dir: 'rtl' | 'ltr' | 'auto';
  lang: 'ur' | 'ar' | 'en';
  fontClass: 'font-urdu' | 'font-arabic' | '';
  hasRtl: boolean;
  hasLatin: boolean;
}

export interface BidiSegment {
  text: string;
  isolateLtr: boolean;
}

// Arabic-script block (Arabic + Extended + Supplement)
const ARABIC_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

// Urdu-specific glyphs not used in standard Arabic
// پ چ ڈ ڑ ژ گ ں ہ ھ ی ے ٹ ۂ ۃ ۓ
const URDU_DISTINCT_RE = /[\u0679\u067E\u0686\u0688\u0691\u0698\u06A9\u06AF\u06BA\u06BE\u06C1\u06C2\u06C3\u06CC\u06D2\u06D3]/;

// Arabic-distinctive letters (taa marbuta ة, alef maksura ى, standard kaf ك, standard yeh ي, tanwin/diacritics)
const ARABIC_DISTINCT_RE = /[\u0629\u0649\u0643\u064A\u064B-\u0652]/;

const LATIN_RUN_RE = /[A-Za-z]/;

/**
 * Accurately distinguishes written Urdu (Nastaliq) from written Arabic (Naskh)
 * without confusing the two scripts, while supporting explicit language hints and mixed-direction text.
 * Never strips Unicode combining marks, ZWNJ (\u200C), or ZWJ (\u200D).
 */
export function detectScriptProfile(
  text: string,
  explicitHint?: WrittenLanguage | 'ar' | 'ur' | 'en',
): ScriptProfile {
  const hasRtl = ARABIC_SCRIPT_RE.test(text);
  const hasLatin = LATIN_RUN_RE.test(text);

  if (!hasRtl) {
    if (explicitHint === 'arabic' || explicitHint === 'ar') {
      return { script: 'latin', dir: 'auto', lang: 'ar', fontClass: '', hasRtl: false, hasLatin };
    }
    return {
      script: 'latin',
      dir: 'ltr',
      lang: explicitHint === 'urdu' || explicitHint === 'ur' ? 'ur' : 'en',
      fontClass: '',
      hasRtl: false,
      hasLatin,
    };
  }

  let isUrdu = false;
  if (explicitHint === 'urdu' || explicitHint === 'ur') {
    isUrdu = true;
  } else if (explicitHint === 'arabic' || explicitHint === 'ar') {
    isUrdu = false;
  } else {
    const hasUrduGlyph = URDU_DISTINCT_RE.test(text);
    const hasArabicGlyph = ARABIC_DISTINCT_RE.test(text);
    isUrdu = hasUrduGlyph || !hasArabicGlyph;
  }

  if (isUrdu) {
    return {
      script: hasLatin ? 'mixed-urdu' : 'urdu',
      dir: 'rtl',
      lang: 'ur',
      fontClass: 'font-urdu',
      hasRtl: true,
      hasLatin,
    };
  }

  return {
    script: hasLatin ? 'mixed-arabic' : 'arabic',
    dir: 'rtl',
    lang: 'ar',
    fontClass: 'font-arabic',
    hasRtl: true,
    hasLatin,
  };
}

/**
 * Segments mixed RTL+LTR strings so URLs, model identifiers, code tokens,
 * and embedded English phrases are cleanly wrapped in <bdi dir="ltr"> without
 * corrupting Arabic/Urdu shaping, ZWNJ/ZWJ, or punctuation.
 */
const LTR_TOKEN_RE = /(https?:\/\/[^\s]+|[A-Za-z0-9][A-Za-z0-9._:/+-]*(?:\s+[A-Za-z0-9][A-Za-z0-9._:/+-]*)*)/g;

export function segmentBidiText(text: string, isRtlContext: boolean): BidiSegment[] {
  if (!isRtlContext || !LATIN_RUN_RE.test(text)) {
    return [{ text, isolateLtr: false }];
  }

  const segments: BidiSegment[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  LTR_TOKEN_RE.lastIndex = 0;

  while ((match = LTR_TOKEN_RE.exec(text)) !== null) {
    const start = match.index;
    if (start > lastIdx) {
      segments.push({ text: text.slice(lastIdx, start), isolateLtr: false });
    }
    const token = match[0];
    // Only isolate if it actually contains Latin letters or URL/path markers
    const shouldIsolate = /[A-Za-z]/.test(token) || token.includes('://') || token.includes('/');
    segments.push({ text: token, isolateLtr: shouldIsolate });
    lastIdx = start + token.length;
  }

  if (lastIdx < text.length) {
    segments.push({ text: text.slice(lastIdx), isolateLtr: false });
  }

  return segments;
}

/**
 * Official Section 10 Arabic, Urdu, Roman Urdu, and Mixed-Direction Acceptance Test Corpus.
 */
export const RTL_ACCEPTANCE_SAMPLES: {
  id: string;
  label: string;
  writtenLanguage: WrittenLanguage;
  expectedDir: 'rtl' | 'ltr';
  expectedLang: 'ar' | 'ur' | 'en';
  text: string;
}[] = [
  {
    id: 'rtl-arabic',
    label: 'Arabic (Noto Naskh Arabic)',
    writtenLanguage: 'arabic',
    expectedDir: 'rtl',
    expectedLang: 'ar',
    text: 'السلام عليكم ورحمة الله وبركاته',
  },
  {
    id: 'rtl-urdu',
    label: 'Urdu (Noto Nastaliq Urdu)',
    writtenLanguage: 'urdu',
    expectedDir: 'rtl',
    expectedLang: 'ur',
    text: 'السلام علیکم، آپ کیسے ہیں؟',
  },
  {
    id: 'ltr-roman-urdu',
    label: 'Roman Urdu',
    writtenLanguage: 'urdu',
    expectedDir: 'ltr',
    expectedLang: 'ur',
    text: 'Assalamualaikum, aap kaise hain?',
  },
  {
    id: 'rtl-mixed-urdu',
    label: 'Mixed Urdu & English',
    writtenLanguage: 'urdu',
    expectedDir: 'rtl',
    expectedLang: 'ur',
    text: 'السلام علیکم، AYAT is ready to help you.',
  },
  {
    id: 'rtl-mixed-arabic',
    label: 'Mixed Arabic & English',
    writtenLanguage: 'arabic',
    expectedDir: 'rtl',
    expectedLang: 'ar',
    text: 'مرحباً، AYAT is ready.',
  },
  {
    id: 'rtl-long-urdu',
    label: 'Long Urdu Paragraph',
    writtenLanguage: 'urdu',
    expectedDir: 'rtl',
    expectedLang: 'ur',
    text: 'آج میں اپنے کام کی منصوبہ بندی کرنا چاہتا ہوں اور مجھے اپنے تمام اہم کاموں کی فہرست دکھائیں۔',
  },
];
