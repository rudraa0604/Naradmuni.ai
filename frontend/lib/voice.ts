const WAKE_PHRASES = [
  "hello narad",
  "hello naarad",
  "hello narada",
  "hello narath",
  "hello narat",
  "hello nared",
  "hello marad",
  "hello naresh",
  "hey narad",
  "हेलो नारद",
  "हैलो नारद",
  "हलो नारद",
  "हे नारद",
];

export function matchesWakePhrase(text: string): boolean {
  const lower = text.toLowerCase().trim();
  return WAKE_PHRASES.some((phrase) => lower.includes(phrase));
}

const STOP_PHRASES = [
  "stop narad",
  "stop listening",
  "band karo",
  "bas karo",
  "bye narad",
  "goodbye narad",
  "thank you narad",
  "बंद करो",
  "बस करो",
  "रुको नारद",
  "धन्यवाद नारद",
  "चुप हो जाओ",
];

export function isStopVoicePhrase(text: string): boolean {
  const lower = text.toLowerCase().trim();
  return STOP_PHRASES.some((phrase) => lower.includes(phrase));
}

export function extractInlineCommandAfterWake(text: string): string {
  const lower = text.toLowerCase();
  for (const phrase of WAKE_PHRASES) {
    const idx = lower.indexOf(phrase);
    if (idx !== -1) {
      const rest = text
        .slice(idx + phrase.length)
        .replace(/^[\s,.:!?।-]+/, "")
        .trim();
      if (rest.split(/\s+/).filter(Boolean).length >= 2) {
        return rest;
      }
    }
  }
  return "";
}

function splitIntoSpeechChunks(text: string): string[] {
  const parts = text
    .split(/(?<=[.?!।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let buf = "";
  for (const p of parts) {
    if (buf.length + p.length + 1 <= 190) {
      buf = buf ? `${buf} ${p}` : p;
    } else {
      if (buf) chunks.push(buf);
      buf = p;
    }
  }
  if (buf) chunks.push(buf);
  return chunks.length > 0 ? chunks : [text];
}

const MALE_VOICE_HINTS = [
  "madhur",
  "prabhat",
  "hemant",
  "ravi",
  "rishi",
  "arjun",
  "sagar",
  "vikram",
  "david",
  "mark",
  "daniel",
  "guy",
  "george",
  "andrew",
  "ryan",
  "christopher",
  "google uk english male",
  "male",
];

const FEMALE_VOICE_HINTS = [
  "heera",
  "kalpana",
  "swara",
  "neerja",
  "lekha",
  "aditi",
  "raveena",
  "veena",
  "priya",
  "kavya",
  "zira",
  "hazel",
  "susan",
  "samantha",
  "aria",
  "jenny",
  "michelle",
  "sonia",
  "google हिन्दी",
  "google uk english female",
  "female",
];

export const VOICE_LOCALE_MAP: Record<string, string> = {
  en: "en-IN",
  hi: "hi-IN",
  mr: "mr-IN",
  gu: "gu-IN",
  ta: "ta-IN",
  te: "te-IN",
  bn: "bn-IN",
  kn: "kn-IN",
  pa: "pa-IN",
  es: "es-ES",
  fr: "fr-FR",
};

export function stopSpeech(): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

function pickVoiceByPreference(
  voices: SpeechSynthesisVoice[],
  text: string,
  lang: string,
  gender: "male" | "female"
): { voice: SpeechSynthesisVoice | undefined } {
  const normLang = (lang || "en").toLowerCase().split("-")[0];
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  if (!voices || voices.length === 0) {
    return { voice: undefined };
  }

  let best: SpeechSynthesisVoice | undefined;
  let bestScore = -9999;

  for (const v of voices) {
    const name = v.name.toLowerCase();
    const vLang = v.lang.toLowerCase();
    let score = 0;

    const isMale = MALE_VOICE_HINTS.some((h) => name.includes(h));
    const isFemale = FEMALE_VOICE_HINTS.some((h) => name.includes(h));

    if (normLang === "en") {
      if (vLang.startsWith("en-in")) score += 260;
      else if (vLang.startsWith("en")) score += 220;
      else score -= 120;
    } else if (normLang === "hi") {
      if (vLang.startsWith("hi")) score += 280;
      else if (vLang.startsWith("en-in")) score += 60;
      else score -= 120;
    } else {
      if (vLang.startsWith(normLang)) score += 320;
      else if (hasDevanagari && vLang.startsWith("hi")) score += 120;
      else if (vLang.startsWith("en-in")) score += 40;
      else score -= 100;
    }

    if (gender === "female") {
      if (isFemale) score += 80;
      if (isMale) score -= 80;
    } else {
      if (isMale) score += 80;
      if (isFemale) score -= 90;
    }

    if (v.localService) score += 5;

    if (score > bestScore) {
      bestScore = score;
      best = v;
    }
  }

  return { voice: best };
}

export function speakText(
  text: string,
  lang = "en",
  gender: "male" | "female" = "female"
): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || !text.trim()) {
      resolve();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const normLang = (lang || "en").toLowerCase().split("-")[0];
      const chunks = splitIntoSpeechChunks(text);
      let idx = 0;

      const speakNext = () => {
        if (idx >= chunks.length) {
          resolve();
          return;
        }
        const chunkText = chunks[idx];
        const utter = new SpeechSynthesisUtterance(chunkText);
        let pickedLang = VOICE_LOCALE_MAP[normLang] || "en-IN";
        try {
          const voices = window.speechSynthesis.getVoices();
          const { voice } = pickVoiceByPreference(voices, chunkText, normLang, gender);
          if (voice) {
            utter.voice = voice;
            pickedLang = voice.lang || pickedLang;
          }
        } catch {
          // ignore voice list lookup issues
        }
        utter.lang = pickedLang;
        utter.rate = gender === "male" ? 0.95 : 1.0;
        utter.pitch = gender === "male" ? 0.96 : 1.0;
        idx += 1;
        utter.onend = speakNext;
        utter.onerror = () => resolve();
        window.speechSynthesis.speak(utter);
      };

      // Chrome sometimes populates getVoices() asynchronously on first load
      const initialVoices = window.speechSynthesis.getVoices();
      if (initialVoices.length === 0 && "onvoiceschanged" in window.speechSynthesis) {
        let started = false;
        const startOnce = () => {
          if (started) return;
          started = true;
          speakNext();
        };
        window.speechSynthesis.onvoiceschanged = startOnce;
        setTimeout(startOnce, 180);
      } else {
        speakNext();
      }
    } catch {
      resolve();
    }
  });
}

export interface VoiceCommandApiResult {
  verified: boolean;
  similarity: number | null;
  transcript: string;
  intent: string;
  language: string;
  symbol: string | null;
  clarify: boolean;
  candidates: { symbol: string; name: string }[];
  spoken_summary: string;
  redirect_to: string | null;
}
