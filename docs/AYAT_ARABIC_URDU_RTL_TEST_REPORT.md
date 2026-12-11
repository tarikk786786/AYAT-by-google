# AYAT Studio — Arabic, Urdu & Bidirectional (RTL/LTR) Verification Report

**Typography Assets (SIL Open Font License 1.1):**
- **Written Arabic:** `Noto Naskh Arabic` (`.font-arabic`, `line-height: 1.95`, `font-feature-settings: "liga" 1, "calt" 1, "kern" 1`)
- **Written Urdu:** `Noto Nastaliq Urdu` (`.font-urdu`, `line-height: 2.4`, generous vertical clearance for tall Nastaliq cascades, ligatures enabled)
- **Roman Urdu / Hinglish / Code:** `Inter` / `JetBrains Mono` (`dir="ltr"`, `<bdi dir="ltr">` isolation inside RTL sentences)

**Core Implementation Files:**
- `/index.html` & `/src/index.css` — Font loading, Nastaliq/Naskh utility classes, RTL code isolation
- `/src/lib/bidiScript.ts` — Script classifier distinguishing Urdu-specific glyphs (`پ چ ڈ ڑ ژ گ ں ہ ھ ی ے ٹ`) from Arabic (`ة ى ك ي` + diacritics), `<bdi dir="ltr">` mixed-text segmenter, and Section 10 acceptance corpus
- `/src/components/BidiText.tsx` — Reusable BiDi rendering component used in `ConversationScreen`, `CommandCenterScreen`, and `VoiceLabScreen`
- `/src/components/Sidebar.tsx`, `/src/components/TopBar.tsx`, `/src/screens/ExperienceScreens.tsx` — CSS logical properties (`border-e`, `text-start`, `ps-`, `pe-`) and `LTR` / `RTL` / `Auto` UI direction controls

---

## Section 10 Mandatory Test Matrix (Automated Unit + Headless Chromium + Server UTF-8)

| # | Test Case | Exact Verified Text | Detected `dir` | Detected `lang` | Computed Font (Chromium) | Mixed `<bdi dir="ltr">` Isolation | Server UTF-8 Echo | Visual Check (`ayat_r3_*`) |
|---|---|---|---|---|---|---|---|---|
| 1 | Arabic | `السلام عليكم ورحمة الله وبركاته` | `rtl` | `ar` | `"Noto Naskh Arabic", Tahoma, serif` | N/A (pure Arabic) | **PASS** (exact match) | **PASS** — clean Naskh, connected ligatures |
| 2 | Urdu | `السلام علیکم، آپ کیسے ہیں؟` | `rtl` | `ur` | `"Noto Nastaliq Urdu", "Noto Naskh Arabic", serif` | N/A (pure Urdu) | **PASS** (exact match) | **PASS** — authentic Nastaliq, zero clipping |
| 3 | Roman Urdu | `Assalamualaikum, aap kaise hain?` | `ltr` | `ur` | `Inter` (sans) | N/A (LTR) | **PASS** (exact match) | **PASS** — clean LTR alignment |
| 4 | Mixed Urdu & English | `السلام علیکم، AYAT is ready to help you.` | `rtl` | `ur` | `"Noto Nastaliq Urdu", ...` + sans `<bdi>` | **PASS** (`<bdi dir="ltr">AYAT is ready to help you</bdi>`) | **PASS** (exact match) | **PASS** — zero punctuation inversion |
| 5 | Mixed Arabic & English | `مرحباً، AYAT is ready.` | `rtl` | `ar` | `"Noto Naskh Arabic", ...` + sans `<bdi>` | **PASS** (`<bdi dir="ltr">AYAT is ready</bdi>`) + tanwin preserved | **PASS** (exact match) | **PASS** — diacritic `ً` intact, clean BiDi |
| 6 | Long Urdu Paragraph | `آج میں اپنے کام کی منصوبہ بندی کرنا چاہتا ہوں اور مجھے اپنے تمام اہم کاموں کی فہرست دکھائیں۔` | `rtl` | `ur` | `"Noto Nastaliq Urdu", ...` (`line-height: 28.8px`) | N/A (pure Urdu) | **PASS** (exact match) | **PASS** — crisp multi-line wrap, no vertical clipping |
| 7 | ZWNJ Control Probe | `مے‌خانہ` (`\u200C` preserved) | `rtl` | `ur` | `"Noto Nastaliq Urdu", ...` | Preserved verbatim | **PASS** (`preservedZwnj: true`) | **PASS** — live green banner confirmed |

---

## Additional RTL Functional Checks

- **Spoken Language Policy Separation:** `validateSpokenLanguage('arabic')` returns `valid: false` while `hinglish` and `urdu` pass. Written Arabic support never alters AYAT's spoken Hinglish/Urdu policy.
- **Arabic / Urdu Transcript Search:** Searching `منصوبہ` in `ConversationScreen` accurately filtered and matched the long Urdu paragraph without stripping diacritics or corrupting characters.
- **Full RTL UI Shell (`dir="rtl"`):** Verified in `ayat_r3_shell_rtl_desktop.png` (`document.documentElement.dir === "rtl"`, `overflowX: false`) and mobile `390x844` (`ayat_r3_mobile_rtl.png`, `overflowX: false`).
- **Chromium DOM Counts Observed:** `arCount: 6`, `urCount: 12`, `bdiCount: 31`, `urLineHeight: "28.8px"`, `overflowX: false`, `console errors: 0`.
