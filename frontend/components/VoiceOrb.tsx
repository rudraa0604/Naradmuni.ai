"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Mic, MicOff, Send, Settings, Sparkles, Trash2, Volume2, X } from "lucide-react";

import {
  deleteVoiceProfile,
  enrollVoiceSamples,
  getVoiceStatus,
  sendVoiceCommand,
  translateTexts,
} from "@/lib/api";
import {
  SUPPORTED_LANGUAGES,
  type AppLanguage,
} from "@/components/LanguageProvider";
import {
  extractInlineCommandAfterWake,
  isStopVoicePhrase,
  matchesWakePhrase,
  speakText,
  stopSpeech,
  VOICE_LOCALE_MAP,
  type VoiceCommandApiResult,
} from "@/lib/voice";

type VoiceState =
  | "off"
  | "listening"
  | "awake"
  | "recording"
  | "thinking"
  | "speaking";

interface SpeechAlternativeLike {
  transcript?: string;
}

interface SpeechResultLike {
  isFinal?: boolean;
  0?: SpeechAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

const ENROLL_SENTENCES = [
  "Hello Narad, Bank of India ke share ke baare mein batao.",
  "Hello Narad, aaj market kaisa chal raha hai?",
  "TCS aur Infosys ka signal batao.",
  "Reliance ka long term trend dikhao.",
  "Meri watchlist open karo please.",
];

export function VoiceOrb() {
  const router = useRouter();
  const [state, setState] = useState<VoiceState>("off");
  const [voiceOutputLang, setVoiceOutputLang] = useState<AppLanguage>("en");
  const [translatingReply, setTranslatingReply] = useState(false);
  const [caption, setCaption] = useState<string>("");
  const [reply, setReply] = useState<string>("");
  const [typedQuery, setTypedQuery] = useState<string>("");
  const [candidates, setCandidates] = useState<{ symbol: string; name: string }[]>([]);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [enrolled, setEnrolled] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [enrollClips, setEnrollClips] = useState<Blob[]>([]);
  const [recordingEnrollIdx, setRecordingEnrollIdx] = useState<number | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [enrollStatus, setEnrollStatus] = useState<string>("");

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const stateRef = useRef<VoiceState>("off");
  const wakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestWakeTextRef = useRef<string>("");
  const wakeTriggeredRef = useRef<boolean>(false);
  const conversationActiveRef = useRef<boolean>(false);
  const activeSymbolRef = useRef<string>("");
  const startFollowupListeningRef = useRef<() => void>(() => {});
  const voiceOutputLangRef = useRef<AppLanguage>("en");
  const replyTextRef = useRef<string>("");
  const speechEpochRef = useRef<number>(0);

  const speechLang = VOICE_LOCALE_MAP[voiceOutputLang] || "en-IN";

  useEffect(() => {
    voiceOutputLangRef.current = voiceOutputLang;
  }, [voiceOutputLang]);

  useEffect(() => {
    replyTextRef.current = reply;
  }, [reply]);

  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const saved = localStorage.getItem("narad:voice-lang") as AppLanguage | null;
        if (saved && SUPPORTED_LANGUAGES.some((l) => l.code === saved)) {
          setVoiceOutputLang(saved);
        }
      } catch {
        // ignore storage error
      }
    }, 0);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const refreshVoiceStatus = useCallback(() => {
    getVoiceStatus()
      .then((s) => {
        setEnrolled(s.enrolled);
        setAuthenticated(s.authenticated);
      })
      .catch(() => {
        setEnrolled(false);
      });
  }, []);

  const orbContainerRef = useRef<HTMLDivElement | null>(null);
  const [orbPos, setOrbPos] = useState<{ left: number; top: number } | null>(null);
  const [showAskPopup, setShowAskPopup] = useState(false);
  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, origLeft: 0, origTop: 0 });
  const suppressClickRef = useRef(false);

  const clampOrbPos = useCallback((left: number, top: number) => {
    const el = orbContainerRef.current;
    const w = el?.offsetWidth || 56;
    const h = el?.offsetHeight || 56;
    const maxL = Math.max(8, window.innerWidth - w - 8);
    const maxT = Math.max(8, window.innerHeight - h - 8);
    return {
      left: Math.round(Math.max(8, Math.min(maxL, left))),
      top: Math.round(Math.max(8, Math.min(maxT, top))),
    };
  }, []);

  // Show "Ask Direct" popup once on site open above the mic circle, then auto-hide after 4.5s
  useEffect(() => {
    let showTimer: ReturnType<typeof setTimeout> | null = null;
    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    try {
      const seen = window.sessionStorage.getItem("narad_ask_direct_seen");
      if (!seen) {
        window.sessionStorage.setItem("narad_ask_direct_seen", "1");
        showTimer = setTimeout(() => {
          setShowAskPopup(true);
          hideTimer = setTimeout(() => setShowAskPopup(false), 4500);
        }, 400);
      }
    } catch {
      // ignore sessionStorage errors
    }
    return () => {
      if (showTimer) clearTimeout(showTimer);
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      setSpeechSupported(Boolean(getSpeechRecognitionCtor()));
      refreshVoiceStatus();
      try {
        const raw = window.localStorage.getItem("narad_voice_orb_pos");
        if (raw) {
          const parsed = JSON.parse(raw) as { left?: number; top?: number };
          if (typeof parsed.left === "number" && typeof parsed.top === "number") {
            setOrbPos(clampOrbPos(parsed.left, parsed.top));
          }
        }
      } catch {
        // ignore invalid saved position
      }
    }, 0);
    const onResize = () => {
      setOrbPos((prev) => (prev ? clampOrbPos(prev.left, prev.top) : prev));
    };
    window.addEventListener("narad:voice-updated", refreshVoiceStatus);
    window.addEventListener("resize", onResize);
    return () => {
      clearTimeout(id);
      window.removeEventListener("narad:voice-updated", refreshVoiceStatus);
      window.removeEventListener("resize", onResize);
    };
  }, [refreshVoiceStatus, clampOrbPos]);

  const handleOrbPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const el = orbContainerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragStateRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origLeft: rect.left,
      origTop: rect.top,
    };
    suppressClickRef.current = false;

    const onMove = (ev: PointerEvent) => {
      const ds = dragStateRef.current;
      if (!ds.active) return;
      const dx = ev.clientX - ds.startX;
      const dy = ev.clientY - ds.startY;
      if (Math.hypot(dx, dy) > 6) {
        ds.moved = true;
        suppressClickRef.current = true;
      }
      if (ds.moved) {
        setOrbPos(clampOrbPos(ds.origLeft + dx, ds.origTop + dy));
      }
    };
    const onUp = () => {
      const ds = dragStateRef.current;
      ds.active = false;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (ds.moved) {
        setOrbPos((curr) => {
          if (curr) {
            try {
              window.localStorage.setItem("narad_voice_orb_pos", JSON.stringify(curr));
            } catch {
              // ignore
            }
          }
          return curr;
        });
        setTimeout(() => {
          suppressClickRef.current = false;
        }, 120);
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const clearWakeTimer = useCallback(() => {
    if (wakeTimerRef.current) {
      clearTimeout(wakeTimerRef.current);
      wakeTimerRef.current = null;
    }
  }, []);

  const stopListening = useCallback(() => {
    const epoch = ++speechEpochRef.current;
    conversationActiveRef.current = false;
    clearWakeTimer();
    wakeTriggeredRef.current = false;
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    stopSpeech();
    if (epoch) setState("off");
  }, [clearWakeTimer]);

  // Stop mic immediately when tab is hidden (rules.md D.1)
  useEffect(() => {
    const onVis = () => {
      if (document.hidden && stateRef.current !== "off") {
        stopListening();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [stopListening]);

  const recordCommandClip = useCallback(
    async (langOverride?: "en-IN" | "hi-IN"): Promise<{ blob: Blob | null; hint: string }> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        return { blob: null, hint: "" };
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      // Responsive silence detection via Web Audio API (stop ~950ms after speech ends, max 10s)
      let audioCtx: AudioContext | null = null;
      let silenceCheck: ReturnType<typeof setInterval> | null = null;
      try {
        audioCtx = new AudioContext();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        let heardSpeech = false;
        let silenceMs = 0;

        silenceCheck = setInterval(() => {
          analyser.getByteFrequencyData(data);
          const avg = data.reduce((a, b) => a + b, 0) / data.length;
          if (avg > 10) {
            heardSpeech = true;
            silenceMs = 0;
          } else if (heardSpeech) {
            silenceMs += 150;
            if (silenceMs >= 950 && recorder.state === "recording") {
              recorder.stop();
            }
          }
        }, 150);
      } catch {
        // fallback to hard timeout
      }

      const SpeechRec = getSpeechRecognitionCtor();
      let browserTranscript = "";
      let cmdRec: SpeechRecognitionLike | null = null;
      if (SpeechRec) {
        try {
          cmdRec = new SpeechRec();
          cmdRec.continuous = true;
          cmdRec.lang = langOverride || speechLang;
          cmdRec.interimResults = true;
          cmdRec.onresult = (evt: SpeechRecognitionEventLike) => {
            const pieces: string[] = [];
            for (let i = 0; i < evt.results.length; i++) {
              const t = evt.results[i]?.[0]?.transcript || "";
              if (t) pieces.push(t);
            }
            const combined = pieces.join(" ").trim();
            if (combined) {
              browserTranscript = combined;
              setCaption(`Hearing: "${combined}"`);
            }
          };
          cmdRec.start();
        } catch {
          cmdRec = null;
        }
      }

      return new Promise((resolve) => {
        const hardStop = setTimeout(() => {
          if (recorder.state === "recording") recorder.stop();
        }, 10_000);

        recorder.onstop = () => {
          clearTimeout(hardStop);
          if (silenceCheck) clearInterval(silenceCheck);
          audioCtx?.close().catch(() => {});
          try {
            cmdRec?.stop();
          } catch {
            // ignore
          }
          stream.getTracks().forEach((t) => t.stop());
          const blob =
            chunks.length > 0
              ? new Blob(chunks, { type: recorder.mimeType || "audio/webm" })
              : null;
          resolve({ blob, hint: browserTranscript });
        };

        recorder.start();
      });
    },
    [speechLang]
  );

  const getCurrentContextSymbol = useCallback(() => {
    if (typeof window !== "undefined") {
      const sym = new URLSearchParams(window.location.search).get("symbol");
      if (sym && sym.trim()) {
        activeSymbolRef.current = sym.trim().toUpperCase();
      }
    }
    return activeSymbolRef.current;
  }, []);

  const executeVoiceResult = useCallback(
    async (res: VoiceCommandApiResult) => {
      const myEpoch = ++speechEpochRef.current;
      setCaption(res.transcript ? `Heard: "${res.transcript}"` : "Voice processed");
      setReply(res.spoken_summary);
      replyTextRef.current = res.spoken_summary;
      setCandidates(res.clarify ? res.candidates : []);
      if (res.symbol) {
        activeSymbolRef.current = res.symbol;
      }

      if (res.redirect_to && res.verified) {
        router.push(res.redirect_to);
      }

      setState("speaking");
      await speakText(res.spoken_summary, res.language || voiceOutputLangRef.current || "en", "female");
      return myEpoch;
    },
    [router]
  );

  const handleVoiceLangChange = useCallback(
    async (nextLang: AppLanguage) => {
      setVoiceOutputLang(nextLang);
      voiceOutputLangRef.current = nextLang;
      try {
        localStorage.setItem("narad:voice-lang", nextLang);
      } catch {
        // ignore storage error
      }

      const currentReply = replyTextRef.current.trim();
      if (!currentReply) {
        return;
      }

      const myEpoch = ++speechEpochRef.current;
      stopSpeech();
      setTranslatingReply(true);
      const langMeta = SUPPORTED_LANGUAGES.find((l) => l.code === nextLang);
      setCaption(`Translating to ${langMeta?.label || nextLang}...`);

      try {
        const res = await translateTexts(nextLang, [currentReply]);
        if (speechEpochRef.current !== myEpoch) return;
        const translated = (res.translations?.[0] || currentReply).trim() || currentReply;
        setReply(translated);
        replyTextRef.current = translated;
        setTranslatingReply(false);
        setCaption(`Speaking in ${langMeta?.label || nextLang}`);
        setState("speaking");
        await speakText(translated, nextLang, "female");
        if (speechEpochRef.current !== myEpoch) return;
        if (conversationActiveRef.current && getSpeechRecognitionCtor() && !document.hidden) {
          setTimeout(() => {
            if (speechEpochRef.current === myEpoch && conversationActiveRef.current && !document.hidden) {
              startFollowupListeningRef.current();
            }
          }, 260);
        } else {
          setState("off");
        }
      } catch {
        if (speechEpochRef.current === myEpoch) {
          setTranslatingReply(false);
          setState(conversationActiveRef.current ? "awake" : "off");
        }
      }
    },
    []
  );

  const handleCommandFlow = useCallback(
    async (inlineHint = "", skipWakeGreeting = false) => {
      conversationActiveRef.current = true;
      let myEpoch = speechEpochRef.current;
      try {
        let blob: Blob | null = null;
        let hint = inlineHint.trim();

        if (!hint || enrolled) {
          if (!skipWakeGreeting && !hint) {
            setState("awake");
            setCaption('Heard "Hello Narad"');
            await speakText("Yes sir", "en", "male");
          }
          setState("recording");
          setCaption("Bolna shuru karein (e.g. KPI Tech ya ITC ki news batao)...");
          const recorded = await recordCommandClip();
          blob = recorded.blob;
          if (!hint) hint = recorded.hint;
        }

        if (hint && isStopVoicePhrase(hint)) {
          conversationActiveRef.current = false;
          setReply("Okay, bye! Phir milte hain.");
          setState("speaking");
          await speakText("Okay, bye!", "en", "female");
          stopListening();
          return;
        }

        setState("thinking");
        setCaption(hint ? `Analyzing: "${hint}"` : "Understanding speech...");
        const chosenOutLang = voiceOutputLangRef.current;
        const res = await sendVoiceCommand(
          blob,
          hint,
          getCurrentContextSymbol(),
          speechLang,
          chosenOutLang
        );
        myEpoch = await executeVoiceResult(res);
      } catch {
        setReply("Microphone permission or voice command failed. Please check mic & try again.");
        conversationActiveRef.current = false;
      } finally {
        wakeTriggeredRef.current = false;
        if (speechEpochRef.current !== myEpoch) {
          // User switched language mid-speech; handleVoiceLangChange owns the turn now
        } else if (conversationActiveRef.current && getSpeechRecognitionCtor() && !document.hidden) {
          setTimeout(() => {
            if (speechEpochRef.current === myEpoch && conversationActiveRef.current && !document.hidden) {
              startFollowupListeningRef.current();
            } else if (speechEpochRef.current === myEpoch) {
              setState("off");
            }
          }, 260);
        } else {
          conversationActiveRef.current = false;
          setState("off");
        }
      }
    },
    [enrolled, executeVoiceResult, getCurrentContextSymbol, recordCommandClip, speechLang, stopListening]
  );

  const startFollowupListening = useCallback(() => {
    const SpeechRec = getSpeechRecognitionCtor();
    if (!SpeechRec || !conversationActiveRef.current) {
      conversationActiveRef.current = false;
      setState("off");
      return;
    }

    clearWakeTimer();
    wakeTriggeredRef.current = false;
    latestWakeTextRef.current = "";

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = speechLang;

    const finalizeFollowup = () => {
      if (wakeTriggeredRef.current) return;
      wakeTriggeredRef.current = true;
      clearWakeTimer();
      const spoken = latestWakeTextRef.current.trim();
      try {
        rec.stop();
      } catch {
        // ignore
      }
      if (!spoken) {
        wakeTriggeredRef.current = false;
        return;
      }
      if (isStopVoicePhrase(spoken)) {
        conversationActiveRef.current = false;
        setReply("Okay, bye!");
        setState("speaking");
        void speakText("Okay, bye!", "en", "female").finally(() => stopListening());
        return;
      }
      void handleCommandFlow(spoken, true);
    };

    rec.onresult = (event: SpeechRecognitionEventLike) => {
      let fullTranscript = "";
      let lastIsFinal = false;
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const piece = res?.[0]?.transcript || "";
        if (piece) fullTranscript += `${piece} `;
        if (i === event.results.length - 1) lastIsFinal = Boolean(res?.isFinal);
      }
      fullTranscript = fullTranscript.trim();
      if (!fullTranscript) return;

      latestWakeTextRef.current = fullTranscript;
      setCaption(`Sun raha hoon: "${fullTranscript}"`);
      clearWakeTimer();

      if (isStopVoicePhrase(fullTranscript)) {
        finalizeFollowup();
        return;
      }
      const delayMs = lastIsFinal ? 650 : 1200;
      wakeTimerRef.current = setTimeout(finalizeFollowup, delayMs);
    };

    rec.onerror = () => {
      clearWakeTimer();
      if (!conversationActiveRef.current) {
        setState("off");
      }
    };

    rec.onend = () => {
      if (conversationActiveRef.current && stateRef.current === "awake" && !wakeTriggeredRef.current) {
        try {
          rec.start();
        } catch {
          conversationActiveRef.current = false;
          setState("off");
        }
      }
    };

    recognitionRef.current = rec;
    setState("awake");
    setCaption(
      speechLang === "hi-IN"
        ? 'Narad active hai — ab seedhe sawaal poochhein ("Band karo" bolne par rukega)...'
        : 'Narad active — ask your next question directly (say "Band karo" / "Stop Narad" to end)...'
    );
    try {
      rec.start();
    } catch {
      conversationActiveRef.current = false;
      setState("off");
    }
  }, [clearWakeTimer, handleCommandFlow, speechLang, stopListening]);

  useEffect(() => {
    startFollowupListeningRef.current = startFollowupListening;
  }, [startFollowupListening]);

  const handleTypedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = typedQuery.trim();
    if (!q) return;
    setTypedQuery("");
    setState("thinking");
    setCaption(`Searching: "${q}"`);
    let myEpoch = speechEpochRef.current;
    try {
      const res = await sendVoiceCommand(
        null,
        q,
        getCurrentContextSymbol(),
        speechLang,
        voiceOutputLangRef.current
      );
      myEpoch = await executeVoiceResult(res);
    } catch {
      setReply("Could not analyze voice query right now.");
    } finally {
      if (speechEpochRef.current === myEpoch) {
        setState("off");
      }
    }
  };

  const startWakeListening = useCallback(async () => {
    const SpeechRec = getSpeechRecognitionCtor();

    if (!SpeechRec) {
      await handleCommandFlow("", true);
      return;
    }

    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
    } catch {
      setReply("Please allow microphone access to use Hello Narad.");
      return;
    }

    clearWakeTimer();
    wakeTriggeredRef.current = false;
    latestWakeTextRef.current = "";

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = speechLang;

    const finalizeWakeCapture = () => {
      if (wakeTriggeredRef.current) return;
      wakeTriggeredRef.current = true;
      clearWakeTimer();
      const inlineCmd = extractInlineCommandAfterWake(latestWakeTextRef.current);
      try {
        rec.stop();
      } catch {
        // ignore
      }
      void handleCommandFlow(inlineCmd, Boolean(inlineCmd));
    };

    rec.onresult = (event: SpeechRecognitionEventLike) => {
      let fullTranscript = "";
      let lastIsFinal = false;
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const piece = res?.[0]?.transcript || "";
        if (piece) fullTranscript += `${piece} `;
        if (i === event.results.length - 1) lastIsFinal = Boolean(res?.isFinal);
      }
      fullTranscript = fullTranscript.trim();
      if (!fullTranscript) return;

      if (matchesWakePhrase(fullTranscript)) {
        latestWakeTextRef.current = fullTranscript;
        setCaption(`Heard: "${fullTranscript}"`);
        clearWakeTimer();
        // Wait briefly (~550ms) so single-breath sentences like
        // "Hello Narad, मुझे बैंक ऑफ इंडिया के बारे में बताओ" are NOT cut off mid-sentence
        const inlineSoFar = extractInlineCommandAfterWake(fullTranscript);
        if (lastIsFinal && inlineSoFar) {
          finalizeWakeCapture();
        } else {
          wakeTimerRef.current = setTimeout(finalizeWakeCapture, inlineSoFar ? 450 : 650);
        }
      }
    };

    rec.onerror = () => {
      clearWakeTimer();
      setState("off");
    };

    rec.onend = () => {
      if (stateRef.current === "listening" && !wakeTriggeredRef.current) {
        try {
          rec.start();
        } catch {
          setState("off");
        }
      }
    };

    recognitionRef.current = rec;
    setState("listening");
    setCaption(
      speechLang === "hi-IN"
        ? 'Boliye "हेलो नारद, बैंक ऑफ इंडिया के बारे में बताओ"...'
        : 'Say "Hello Narad, Bank of India ke baare mein batao"...'
    );
    setReply("");
    setCandidates([]);
    rec.start();
  }, [clearWakeTimer, handleCommandFlow, speechLang]);

  const toggleVoice = useCallback(() => {
    if (stateRef.current !== "off") {
      stopListening();
    } else {
      void startWakeListening();
    }
  }, [startWakeListening, stopListening]);

  useEffect(() => {
    const handler = () => toggleVoice();
    window.addEventListener("narad:toggle-voice", handler);
    return () => window.removeEventListener("narad:toggle-voice", handler);
  }, [toggleVoice]);

  const recordEnrollSample = async (idx: number) => {
    setRecordingEnrollIdx(idx);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        setEnrollClips((prev) => {
          const next = [...prev];
          next[idx] = blob;
          return next;
        });
        setRecordingEnrollIdx(null);
      };
      rec.start();
      setTimeout(() => {
        if (rec.state === "recording") rec.stop();
      }, 3200);
    } catch {
      setRecordingEnrollIdx(null);
      setEnrollStatus("Microphone permission denied.");
    }
  };

  const submitEnrollment = async () => {
    if (!consentChecked || enrollClips.filter(Boolean).length < 5) return;
    setEnrollStatus("Saving voiceprint embedding...");
    try {
      await enrollVoiceSamples(enrollClips);
      setEnrolled(true);
      setEnrollStatus("Voiceprint enrolled! Raw audio discarded.");
    } catch (err) {
      setEnrollStatus(
        err instanceof Error ? err.message : "Could not enroll voiceprint."
      );
    }
  };

  const handleDeleteVoiceprint = async () => {
    await deleteVoiceProfile();
    setEnrolled(false);
    setEnrollClips([]);
    setEnrollStatus("Voiceprint deleted.");
  };

  const orbColor =
    state === "off"
      ? "border-slate-300 bg-white/95 text-slate-600 backdrop-blur-md hover:border-emerald-700 hover:text-emerald-700"
      : state === "listening"
      ? "border-amber-400 bg-amber-50 text-amber-700 animate-pulse ring-4 ring-amber-300/40"
      : state === "recording"
      ? "border-emerald-500 bg-emerald-50 text-emerald-700 ring-4 ring-emerald-400/40"
      : "border-emerald-700 bg-emerald-700 text-white shadow-emerald-600/30";

  return (
    <>
      {/* Live Glassmorphic Voice Panel */}
      {(state !== "off" || reply || caption) && (
        <div
          aria-live="polite"
          className="fixed bottom-[132px] left-3 right-3 z-40 sm:left-auto sm:right-4 sm:w-[340px] rounded-2xl border border-emerald-200/80 bg-white/95 p-3.5 sm:p-4 text-slate-900 shadow-[0_20px_50px_-12px_rgba(6,78,59,0.25)] backdrop-blur-xl md:bottom-24"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
              <Volume2 className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              Narad Voice ({state})
            </span>
            <div className="flex items-center gap-1">
              <div className="notranslate flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => void handleVoiceLangChange("en")}
                  className={`rounded px-1.5 py-0.5 text-[11px] font-bold transition ${
                    voiceOutputLang === "en"
                      ? "bg-emerald-700 text-white"
                      : "text-slate-600 hover:text-emerald-800"
                  }`}
                  aria-label="Speak and reply in English"
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => void handleVoiceLangChange("hi")}
                  className={`rounded px-1.5 py-0.5 text-[11px] font-bold transition ${
                    voiceOutputLang === "hi"
                      ? "bg-emerald-700 text-white"
                      : "text-slate-600 hover:text-emerald-800"
                  }`}
                  aria-label="Speak and reply in Hindi"
                >
                  हिं
                </button>
                <select
                  aria-label="Select voice assistant language"
                  value={voiceOutputLang}
                  disabled={translatingReply}
                  onChange={(e) => void handleVoiceLangChange(e.target.value as AppLanguage)}
                  className="max-w-[78px] rounded bg-transparent px-1 py-0.5 text-[11px] font-semibold text-slate-700 focus:outline-none"
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCaption("");
                  setReply("");
                  replyTextRef.current = "";
                  setCandidates([]);
                  stopListening();
                }}
                aria-label="Close voice panel"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {caption && <p className="mt-2 text-xs font-medium text-slate-600">{caption}</p>}
          {reply && <p className="mt-1.5 max-h-40 overflow-y-auto text-sm leading-relaxed text-slate-900">{reply}</p>}

          {candidates.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {candidates.map((c) => (
                <button
                  key={c.symbol}
                  type="button"
                  onClick={() => {
                    setCandidates([]);
                    router.push(`/search?symbol=${encodeURIComponent(c.symbol)}`);
                  }}
                  className="rounded-lg border border-amber-400 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}

          {/* Quick direct ask or type fallback */}
          <form onSubmit={handleTypedSubmit} className="mt-3 flex items-center gap-1.5">
            <input
              type="text"
              value={typedQuery}
              onChange={(e) => setTypedQuery(e.target.value)}
              placeholder="e.g. Bank of India batao..."
              aria-label="Ask Narad by text or edit query"
              className="h-8 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Send query"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </form>

          <div className="mt-2.5 flex items-center justify-between border-t border-slate-200/80 pt-2 text-[11px] text-slate-500">
            <span>{enrolled ? "Owner voice lock ON" : "No voice lock"}</span>
            <button
              type="button"
              onClick={() => {
                refreshVoiceStatus();
                setShowEnrollModal(true);
              }}
              className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
            >
              <Settings className="h-3 w-3" aria-hidden="true" />
              Voice Settings
            </button>
          </div>
        </div>
      )}

      {/* Clean Draggable Circular Voice Assistant Logo + Auto-Hiding "Ask Direct" Popup Above */}
      <div
        ref={orbContainerRef}
        onPointerDown={handleOrbPointerDown}
        onDoubleClick={() => {
          setOrbPos(null);
          try {
            window.localStorage.removeItem("narad_voice_orb_pos");
          } catch {
            // ignore
          }
        }}
        style={orbPos ? { left: orbPos.left, top: orbPos.top, touchAction: "none" } : { touchAction: "none" }}
        className={`fixed z-40 flex flex-col items-end select-none ${
          orbPos ? "" : "bottom-[72px] right-3 md:bottom-6 md:right-4"
        }`}
      >
        {state === "off" && showAskPopup && (
          <button
            type="button"
            onClick={() => {
              if (suppressClickRef.current) return;
              setShowAskPopup(false);
              void handleCommandFlow("", true);
            }}
            className="mb-2 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-200/90 bg-white/95 px-3 py-1.5 text-xs font-semibold text-emerald-900 shadow-lg backdrop-blur-md transition hover:border-amber-400 hover:bg-white"
            title="Speak directly without waiting for Hello Narad"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
            {speechSupported ? "Ask Direct" : "Push to talk"}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (suppressClickRef.current) return;
            setShowAskPopup(false);
            toggleVoice();
          }}
          aria-pressed={state !== "off"}
          aria-label={
            state === "off"
              ? "Voice assistant is OFF — tap to start Hello Narad"
              : "Voice assistant is ON — tap to turn off"
          }
          title={
            state === "off"
              ? 'Voice Assistant — Tap to start (Drag to move · Double-click to reset)'
              : "Mic ON — Tap to stop listening (Drag to move)"
          }
          className={`flex h-12 w-12 cursor-grab items-center justify-center rounded-full border-2 shadow-xl transition active:cursor-grabbing md:h-14 md:w-14 ${orbColor}`}
        >
          {state === "off" ? (
            <MicOff className="h-5 w-5 md:h-6 md:w-6" aria-hidden="true" />
          ) : (
            <Mic className="h-5 w-5 md:h-6 md:w-6" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Voice Enrollment & Privacy Modal */}
      {showEnrollModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Voice Enrollment"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-2xl border border-emerald-200 bg-white p-6 text-slate-900 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Owner Voice Profile</h2>
              <button
                type="button"
                onClick={() => setShowEnrollModal(false)}
                aria-label="Close voice settings"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-xs text-slate-600">
              Only your numerical voiceprint embedding is saved — raw audio is deleted
              immediately after processing. You can delete your voiceprint anytime.
            </p>

            {!authenticated ? (
              <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                Please sign in on the Account page to enroll or manage your personal voiceprint.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {ENROLL_SENTENCES.map((sentence, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                  >
                    <span className="text-slate-800">
                      {idx + 1}. &ldquo;{sentence}&rdquo;
                    </span>
                    <button
                      type="button"
                      disabled={recordingEnrollIdx !== null}
                      onClick={() => recordEnrollSample(idx)}
                      className="min-h-[36px] shrink-0 rounded-lg border border-emerald-300 bg-emerald-50 px-3 font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      {recordingEnrollIdx === idx
                        ? "Recording..."
                        : enrollClips[idx]
                        ? "Re-record ✓"
                        : "Record (3s)"}
                    </button>
                  </div>
                ))}

                <label className="flex items-start gap-2 pt-1 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-emerald-700"
                  />
                  <span>
                    I consent to storing my speaker embedding vector to recognize my voice.
                  </span>
                </label>

                {enrollStatus && (
                  <p className="text-xs font-medium text-emerald-700" role="status">
                    {enrollStatus}
                  </p>
                )}

                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    disabled={!consentChecked || enrollClips.filter(Boolean).length < 5}
                    onClick={submitEnrollment}
                    className="h-11 flex-1 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-40"
                  >
                    Save Voiceprint
                  </button>
                  {enrolled && (
                    <button
                      type="button"
                      onClick={handleDeleteVoiceprint}
                      className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 text-sm font-medium text-red-700 hover:bg-red-100"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      Delete
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
