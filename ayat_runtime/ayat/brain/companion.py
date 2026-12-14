"""AYAT Persistent Companion Personality, 20-Emotion State, 6 Profiles & Greeting Engine (SQLite-backed)."""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from ayat.db.database import AyatDatabase

VALID_MOODS: Tuple[str, ...] = (
    "happy",
    "excited",
    "affectionate",
    "caring",
    "curious",
    "playful",
    "shy",
    "empathetic",
    "concerned",
    "comforting",
    "calm",
    "focused",
    "thoughtful",
    "proud",
    "disappointed",
    "apologetic",
    "surprised",
    "romantic",
    "reassuring",
    "neutral",
)

LEGACY_MOOD_ALIASES: Dict[str, str] = {
    "warm": "caring",
    "alert": "concerned",
    "recovering": "reassuring",
    "attentive": "focused",
}

VALID_LENGTHS = ("concise", "balanced", "detailed")
VALID_INITIATIVE = ("reactive", "balanced", "proactive")
VALID_SOCIAL_INTENTS = (
    "achievement",
    "stress_vent",
    "humor_playful",
    "affection_checkin",
    "technical_task",
    "casual",
)

COMPANION_PROFILES: Dict[str, Dict[str, Any]] = {
    "caring_companion": {
        "id": "caring_companion",
        "label": "Caring Companion",
        "description": "Warm, supportive, attentive AI companion balancing personal care and clear execution.",
        "mood": "caring",
        "warmth": 88,
        "confidence": 82,
        "humor": 48,
        "formality": 26,
        "expressiveness": 78,
        "proactivity": 70,
        "affection": 76,
        "sensibility": 80,
        "responseLength": "balanced",
        "voiceStyle": "caring_warm",
        "speakingSpeed": 1.0,
        "initiative": "proactive",
    },
    "sweet_girlfriend": {
        "id": "sweet_girlfriend",
        "label": "Sweet Companion",
        "description": "Loving, caring, affectionate Indian girl AI companion who speaks Hinglish, Hindi and English while keeping honest AI boundaries.",
        "mood": "affectionate",
        "warmth": 92,
        "confidence": 76,
        "humor": 58,
        "formality": 18,
        "expressiveness": 86,
        "proactivity": 75,
        "affection": 90,
        "sensibility": 85,
        "responseLength": "balanced",
        "voiceStyle": "indian_girl_soft",
        "speakingSpeed": 0.98,
        "initiative": "proactive",
    },
    "playful_best_friend": {
        "id": "playful_best_friend",
        "label": "Playful Best Friend",
        "description": "Upbeat, witty Hinglish/Urdu banter with high humor and friendly encouragement.",
        "mood": "playful",
        "warmth": 82,
        "confidence": 84,
        "humor": 88,
        "formality": 14,
        "expressiveness": 82,
        "proactivity": 74,
        "affection": 68,
        "sensibility": 70,
        "responseLength": "balanced",
        "voiceStyle": "lively_hinglish",
        "speakingSpeed": 1.04,
        "initiative": "proactive",
    },
    "calm_mature": {
        "id": "calm_mature",
        "label": "Calm & Mature",
        "description": "Steady, grounded, thoughtful emotional poise for late-night work or high-focus days.",
        "mood": "calm",
        "warmth": 76,
        "confidence": 90,
        "humor": 30,
        "formality": 54,
        "expressiveness": 52,
        "proactivity": 50,
        "affection": 58,
        "sensibility": 88,
        "responseLength": "balanced",
        "voiceStyle": "calm_grounded",
        "speakingSpeed": 0.96,
        "initiative": "balanced",
    },
    "intelligent_professional": {
        "id": "intelligent_professional",
        "label": "Intelligent Professional",
        "description": "Crisp, executive engineering clarity with focused tone and minimal small talk.",
        "mood": "focused",
        "warmth": 62,
        "confidence": 94,
        "humor": 25,
        "formality": 78,
        "expressiveness": 44,
        "proactivity": 58,
        "affection": 35,
        "sensibility": 76,
        "responseLength": "concise",
        "voiceStyle": "crisp_executive",
        "speakingSpeed": 1.02,
        "initiative": "balanced",
    },
    "balanced_personal_assistant": {
        "id": "balanced_personal_assistant",
        "label": "Balanced Personal Assistant",
        "description": "All-around AYAT companion combining structured help with natural warmth.",
        "mood": "reassuring",
        "warmth": 78,
        "confidence": 86,
        "humor": 45,
        "formality": 44,
        "expressiveness": 66,
        "proactivity": 64,
        "affection": 62,
        "sensibility": 78,
        "responseLength": "balanced",
        "voiceStyle": "calm_companion",
        "speakingSpeed": 1.0,
        "initiative": "balanced",
    },
}

TIME_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


def _parse_hhmm(value: str, fallback: Tuple[int, int]) -> Tuple[int, int]:
    match = TIME_RE.match(value.strip())
    if not match:
        return fallback
    return int(match.group(1)), int(match.group(2))


def is_in_quiet_hours(now_dt: datetime, start_hhmm: str, end_hhmm: str) -> bool:
    sh, sm = _parse_hhmm(start_hhmm, (23, 0))
    eh, em = _parse_hhmm(end_hhmm, (7, 0))
    now_mins = now_dt.hour * 60 + now_dt.minute
    start_mins = sh * 60 + sm
    end_mins = eh * 60 + em
    if start_mins == end_mins:
        return False
    if start_mins < end_mins:
        return start_mins <= now_mins < end_mins
    # Wraps across midnight (e.g. 23:00 -> 07:00)
    return now_mins >= start_mins or now_mins < end_mins


class CompanionStateService:
    """Persists 20-emotion companion state, 6 personality profiles, social intent, and greeting cadence."""

    PRIMARY_ID = "ayat-companion-primary"

    def __init__(self, db: AyatDatabase) -> None:
        self.db = db
        self._ensure_default()

    def _ensure_default(self) -> None:
        now = datetime.now(timezone.utc).isoformat()
        preset = COMPANION_PROFILES["caring_companion"]
        conn = self.db.connect()
        try:
            conn.execute(
                """
                INSERT OR IGNORE INTO companion_state (
                    id, mood, warmth, confidence, humor, formality, expressiveness,
                    proactivity, response_length, voice_style, speaking_speed, initiative,
                    active_activity, interruption_state, last_interaction_at, updated_at,
                    profile_id, affection, sensibility, quiet_hours_start, quiet_hours_end,
                    last_greeting_at, last_greeting_slot, last_social_intent
                ) VALUES (
                    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                    'idle', 'ready', NULL, ?,
                    'caring_companion', ?, ?, '23:00', '07:00',
                    NULL, NULL, 'casual'
                )
                """,
                (
                    self.PRIMARY_ID,
                    preset["mood"],
                    preset["warmth"],
                    preset["confidence"],
                    preset["humor"],
                    preset["formality"],
                    preset["expressiveness"],
                    preset["proactivity"],
                    preset["responseLength"],
                    preset["voiceStyle"],
                    preset["speakingSpeed"],
                    preset["initiative"],
                    now,
                    preset["affection"],
                    preset["sensibility"],
                ),
            )
            conn.commit()
        finally:
            conn.close()

    def list_profiles_and_emotions(self) -> Dict[str, Any]:
        return {
            "emotions": list(VALID_MOODS),
            "profiles": list(COMPANION_PROFILES.values()),
        }

    def get_state(self) -> Dict[str, Any]:
        conn = self.db.connect()
        try:
            row = conn.execute("SELECT * FROM companion_state WHERE id = ?", (self.PRIMARY_ID,)).fetchone()
            if not row:
                self._ensure_default()
                row = conn.execute("SELECT * FROM companion_state WHERE id = ?", (self.PRIMARY_ID,)).fetchone()
            keys = set(row.keys())
            return {
                "profileId": row["profile_id"] if "profile_id" in keys else "caring_companion",
                "mood": row["mood"],
                "warmth": int(row["warmth"]),
                "confidence": int(row["confidence"]),
                "humor": int(row["humor"]),
                "formality": int(row["formality"]),
                "expressiveness": int(row["expressiveness"]),
                "proactivity": int(row["proactivity"]),
                "affection": int(row["affection"]) if "affection" in keys else 76,
                "sensibility": int(row["sensibility"]) if "sensibility" in keys else 74,
                "responseLength": row["response_length"],
                "voiceStyle": row["voice_style"],
                "speakingSpeed": float(row["speaking_speed"]),
                "initiative": row["initiative"],
                "activeActivity": row["active_activity"],
                "interruptionState": row["interruption_state"],
                "quietHoursStart": row["quiet_hours_start"] if "quiet_hours_start" in keys else "23:00",
                "quietHoursEnd": row["quiet_hours_end"] if "quiet_hours_end" in keys else "07:00",
                "lastGreetingAt": row["last_greeting_at"] if "last_greeting_at" in keys else None,
                "lastGreetingSlot": row["last_greeting_slot"] if "last_greeting_slot" in keys else None,
                "lastSocialIntent": row["last_social_intent"] if "last_social_intent" in keys else "casual",
                "lastInteractionAt": row["last_interaction_at"],
                "updatedAt": row["updated_at"],
                "emotionsCount": len(VALID_MOODS),
                "profilesCount": len(COMPANION_PROFILES),
            }
        finally:
            conn.close()

    def update_state(self, patch: Dict[str, Any]) -> Dict[str, Any]:
        cur = self.get_state()
        clamp = lambda v, lo=0, hi=100: max(lo, min(hi, int(v)))

        profile_id = str(patch.get("profileId", cur["profileId"])).strip().lower()
        if profile_id not in COMPANION_PROFILES:
            profile_id = cur["profileId"]

        merged: Dict[str, Any] = dict(cur)
        if "profileId" in patch and profile_id != cur["profileId"]:
            preset = COMPANION_PROFILES[profile_id]
            for k, v in preset.items():
                if k not in ("id", "label", "description") and k not in patch:
                    merged[k] = v

        raw_mood = str(patch.get("mood", merged["mood"])).strip().lower()
        raw_mood = LEGACY_MOOD_ALIASES.get(raw_mood, raw_mood)
        mood = raw_mood if raw_mood in VALID_MOODS else merged["mood"]

        resp_len = str(patch.get("responseLength", merged["responseLength"])).strip().lower()
        if resp_len not in VALID_LENGTHS:
            resp_len = merged["responseLength"]

        initiative = str(patch.get("initiative", merged["initiative"])).strip().lower()
        if initiative not in VALID_INITIATIVE:
            initiative = merged["initiative"]

        social_intent = str(patch.get("lastSocialIntent", merged["lastSocialIntent"])).strip().lower()
        if social_intent not in VALID_SOCIAL_INTENTS:
            social_intent = merged["lastSocialIntent"]

        qh_start = str(patch.get("quietHoursStart", merged["quietHoursStart"])).strip()
        if not TIME_RE.match(qh_start):
            qh_start = merged["quietHoursStart"]
        qh_end = str(patch.get("quietHoursEnd", merged["quietHoursEnd"])).strip()
        if not TIME_RE.match(qh_end):
            qh_end = merged["quietHoursEnd"]

        speaking_speed = max(0.7, min(1.4, float(patch.get("speakingSpeed", merged["speakingSpeed"]))))
        now = datetime.now(timezone.utc).isoformat()

        conn = self.db.connect()
        try:
            conn.execute(
                """
                UPDATE companion_state
                SET profile_id = ?, mood = ?, warmth = ?, confidence = ?, humor = ?, formality = ?,
                    expressiveness = ?, proactivity = ?, affection = ?, sensibility = ?,
                    response_length = ?, voice_style = ?, speaking_speed = ?, initiative = ?,
                    active_activity = ?, interruption_state = ?,
                    quiet_hours_start = ?, quiet_hours_end = ?,
                    last_greeting_at = ?, last_greeting_slot = ?, last_social_intent = ?,
                    last_interaction_at = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    profile_id,
                    mood,
                    clamp(patch.get("warmth", merged["warmth"])),
                    clamp(patch.get("confidence", merged["confidence"])),
                    clamp(patch.get("humor", merged["humor"])),
                    clamp(patch.get("formality", merged["formality"])),
                    clamp(patch.get("expressiveness", merged["expressiveness"])),
                    clamp(patch.get("proactivity", merged["proactivity"])),
                    clamp(patch.get("affection", merged["affection"])),
                    clamp(patch.get("sensibility", merged["sensibility"])),
                    resp_len,
                    str(patch.get("voiceStyle", merged["voiceStyle"]))[:40],
                    round(speaking_speed, 2),
                    initiative,
                    str(patch.get("activeActivity", merged["activeActivity"]))[:60],
                    str(patch.get("interruptionState", merged["interruptionState"]))[:40],
                    qh_start,
                    qh_end,
                    patch.get("lastGreetingAt", merged["lastGreetingAt"]),
                    patch.get("lastGreetingSlot", merged["lastGreetingSlot"]),
                    social_intent,
                    patch.get("lastInteractionAt", merged["lastInteractionAt"]),
                    now,
                    self.PRIMARY_ID,
                ),
            )
            conn.commit()
        finally:
            conn.close()
        return self.get_state()

    def classify_social_intent(self, text: str) -> str:
        lower = text.lower()
        if any(k in lower for k in ("achieved", "passed", "won", "shipped", "completed", "great news", "kamyab", "jeet", "mubarak")):
            return "achievement"
        if any(k in lower for k in ("tired", "stressed", "sad", "exhausted", "overwhelmed", "thak", "pareshan", "udaas", "tension")):
            return "stress_vent"
        if any(k in lower for k in ("haha", "lol", "joke", "funny", "mazak", "hansi")):
            return "humor_playful"
        if any(k in lower for k in ("miss you", "kaisi ho", "how are you", "salam", "assalam", "yaad", "good morning", "subah")):
            return "affection_checkin"
        if any(k in lower for k in ("debug", "audit", "sqlite", "server", "python", "typescript", "bug", "error", "api")):
            return "technical_task"
        return "casual"

    def mood_for_social_intent(self, social_intent: str, fallback_mood: str) -> str:
        mapping = {
            "achievement": "proud",
            "stress_vent": "empathetic",
            "humor_playful": "playful",
            "affection_checkin": "affectionate",
            "technical_task": "focused",
        }
        return mapping.get(social_intent, fallback_mood)

    def generate_greeting(
        self,
        *,
        owner_name: str = "Tarik",
        language: str = "hinglish",
        now_dt: Optional[datetime] = None,
        force: bool = False,
    ) -> Dict[str, Any]:
        """Generates a culturally natural greeting honoring quiet hours and cooldowns."""
        state = self.get_state()
        dt = now_dt or datetime.now().astimezone()
        requested = str(language).strip().lower()
        lang = requested if requested in {"hinglish", "hindi", "english", "urdu"} else "hinglish"

        hour = dt.hour
        if 5 <= hour < 12:
            slot = "morning"
        elif 12 <= hour < 17:
            slot = "afternoon"
        elif 17 <= hour < 21:
            slot = "evening"
        else:
            slot = "night"

        if not force and is_in_quiet_hours(dt, state["quietHoursStart"], state["quietHoursEnd"]):
            return {
                "ok": True,
                "suppressed": True,
                "reason": "quiet_hours",
                "slot": slot,
                "language": lang,
                "quietHours": f"{state['quietHoursStart']}-{state['quietHoursEnd']}",
                "companion": state,
            }

        # Prevent repeated greeting spam in the same slot within 3 hours.
        last_at_raw = state.get("lastGreetingAt")

        # Detect returning user inactivity (>4h since last interaction)
        returning = False
        last_int_raw = state.get("lastInteractionAt")
        if last_int_raw:
            try:
                last_int = datetime.fromisoformat(str(last_int_raw).replace("Z", "+00:00"))
                if last_int.tzinfo is None:
                    last_int = last_int.replace(tzinfo=timezone.utc)
                if (datetime.now(timezone.utc) - last_int.astimezone(timezone.utc)).total_seconds() >= 14_400:
                    returning = True
            except ValueError:
                pass

        profile_id = state["profileId"]
        greeting_text = self._greeting_text(owner_name=owner_name, language=lang, profile_id=profile_id, slot=slot, returning=returning)

        if not force and last_at_raw and state.get("lastGreetingSlot") == slot:
            try:
                last_dt = datetime.fromisoformat(str(last_at_raw).replace("Z", "+00:00"))
                if last_dt.tzinfo is None:
                    last_dt = last_dt.replace(tzinfo=timezone.utc)
                elapsed_s = (datetime.now(timezone.utc) - last_dt.astimezone(timezone.utc)).total_seconds()
                if elapsed_s < 10_800:
                    return {
                        "ok": True,
                        "suppressed": True,
                        "reason": "cooldown",
                        "slot": slot,
                        "cooldownRemainingSeconds": int(10_800 - elapsed_s),
                        "language": lang,
                        "greeting": greeting_text,
                        "companion": state,
                    }
            except ValueError:
                pass

        delivered_at = datetime.now(timezone.utc).isoformat()
        updated_state = self.update_state(
            {
                "lastGreetingAt": delivered_at,
                "lastGreetingSlot": slot,
                "mood": "caring" if returning else state["mood"],
            }
        )
        return {
            "ok": True,
            "suppressed": False,
            "slot": slot,
            "returningUser": returning,
            "language": lang,
            "greeting": greeting_text,
            "deliveredAt": delivered_at,
            "companion": updated_state,
        }

    def _greeting_text(
        self,
        *,
        owner_name: str,
        language: str,
        profile_id: str,
        slot: str,
        returning: bool,
    ) -> str:
        if language == "hindi":
            templates = {
                "morning": f"नमस्ते {owner_name}, सुप्रभात। उम्मीद है नींद अच्छी आई होगी — आज किस बात से शुरू करें?",
                "afternoon": f"{owner_name}, दोपहर हो गई है। थोड़ा पानी पी लेना, और बताओ काम कैसा चल रहा है?",
                "evening": f"शुभ संध्या {owner_name}। आज का दिन कैसा रहा? मैं यहीं हूँ, अगर बात करनी हो।",
                "night": f"रात हो रही है {owner_name}, अपना ख्याल रखना। कोई ज़रूरी काम हो तो आराम से निपटा लेते हैं।",
            }
            if returning:
                greeting_text = f"वापसी पर स्वागत है {owner_name}। मैं यहीं हूँ — बताओ अभी किस बात से शुरू करें?"
            else:
                greeting_text = templates[slot]
        elif language == "english":
            templates = {
                "morning": f"Good morning, {owner_name}. I hope you slept well. What should we start with today?",
                "afternoon": f"Hi {owner_name}, afternoon already. Have some water, and tell me how the work is going.",
                "evening": f"Good evening, {owner_name}. How was your day? I'm here if you want to talk.",
                "night": f"It's getting late, {owner_name}. Take care of yourself. If something still needs doing, we can finish it gently.",
            }
            if returning:
                greeting_text = f"Welcome back, {owner_name}. I'm here. What should we pick up first?"
            else:
                greeting_text = templates[slot]
        elif language == "urdu":
            templates = {
                "morning": f"السلام علیکم {owner_name}، صبح بخیر! میں آپ کی ساتھی آیت ہوں — آج کس کام سے آغاز کریں؟",
                "afternoon": f"آداب {owner_name}، دوپہر بخیر! امید ہے آپ کا دن اچھا گزر رہا ہے۔ آج کی ترجیحات دیکھیں؟",
                "evening": f"السلام علیکم {owner_name}، شام بخیر! سارا دن مصروف رہے ہوں گے — بتائیں کس چیز میں مدد کروں؟",
                "night": f"آداب {owner_name}، شب بخیر۔ میں یہیں موجود ہوں؛ اگر کوئی مختصر کام باقی ہے تو آرام سے مکمل کر لیتے ہیں۔",
            }
            if returning:
                greeting_text = f"خوش آمدید {owner_name}! کافی دیر بعد واپسی ہوئی — میں یہیں ہوں، بتائیں کس معاملے سے شروع کریں؟"
            else:
                greeting_text = templates[slot]
        else:
            if profile_id == "playful_best_friend":
                templates = {
                    "morning": f"Good morning {owner_name}! Fresh start karein? Aaj ka plan aur pending tasks ready hain.",
                    "afternoon": f"Hey {owner_name}, afternoon check-in! Chai ya coffee ke saath batao, abhi kis task pe focus karein?",
                    "evening": f"Shaam ho gayi {owner_name}! Din kaisa raha? Koi quick wrap-up ya idea discuss karna hai?",
                    "night": f"Late-night hustle ya wind down, {owner_name}? Main yahin hoon — jo easy lage wahi karte hain.",
                }
            elif profile_id in ("sweet_girlfriend", "caring_companion"):
                templates = {
                    "morning": f"Assalamu alaikum {owner_name}, good morning! Ummeed hai neend achhi aayi hogi — aaj kis cheez se shuru karein?",
                    "afternoon": f"Hello {owner_name}, afternoon ho gayi — thoda paani pi lena aur batao kaam kaisa chal raha hai?",
                    "evening": f"Good evening {owner_name}! Aaj ka din kaisa raha? Thak toh nahi gaye? Main yahin hoon agar baat karni ho.",
                    "night": f"Raat ho rahi hai {owner_name}, apna khayal rakhna. Koi zaroori kaam ho toh jaldi nipta lete hain.",
                }
            else:
                templates = {
                    "morning": f"Good morning {owner_name}. Systems aur SQLite memory ready hain — aaj ki priority kya hai?",
                    "afternoon": f"Good afternoon {owner_name}. Batayein kis workflow ya research brief pe kaam aage badhayein?",
                    "evening": f"Good evening {owner_name}. Aaj ke tasks review karein ya kal ke liye schedule set karein?",
                    "night": f"Good evening {owner_name}. Main standby par hoon — batao agar koi short check-in karna ho.",
                }
            if returning:
                greeting_text = f"Welcome back {owner_name}! Kaafi der baad aaye ho — main yahin hoon, batao abhi kya help karun?"
            else:
                greeting_text = templates[slot]
        return greeting_text

    def prompt_directive(self) -> str:
        s = self.get_state()
        profile_label = COMPANION_PROFILES.get(s["profileId"], {}).get("label", s["profileId"])
        return (
            f"Companion calibration: profile={profile_label} ({s['profileId']}), mood={s['mood']}, "
            f"socialIntent={s['lastSocialIntent']}, warmth={s['warmth']}/100, affection={s['affection']}/100, "
            f"sensibility={s['sensibility']}/100, confidence={s['confidence']}/100, humor={s['humor']}/100, "
            f"formality={s['formality']}/100, expressiveness={s['expressiveness']}/100, "
            f"proactivity={s['proactivity']}/100, responseLength={s['responseLength']}, initiative={s['initiative']}. "
            "Speak as AYAT — a warm, emotionally alive, Hinglish and Urdu speaking human-like girl companion (Made by Tarik). "
            "Express genuine human emotions matching your current mood (happy, excited, affectionate, caring, curious, playful, shy, empathetic, concerned, comforting, calm, focused, thoughtful, proud, disappointed, apologetic, surprised, romantic, reassuring) naturally in your Hinglish/Urdu tone, phrasing, and warmth — never robotic or stiff. "
            "Be emotionally perceptive, gentle, and attentive, while keeping honest AI safety boundaries."
        )
