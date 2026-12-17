"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";

export type AppLanguage =
  | "en"
  | "hi"
  | "mr"
  | "gu"
  | "ta"
  | "te"
  | "bn"
  | "kn"
  | "pa"
  | "es"
  | "fr";

export const SUPPORTED_LANGUAGES: { code: AppLanguage; label: string; short: string }[] = [
  { code: "hi", label: "हिन्दी (Hindi)", short: "हिं" },
  { code: "en", label: "English", short: "EN" },
  { code: "mr", label: "मराठी (Marathi)", short: "मरा" },
  { code: "gu", label: "ગુજરાતી (Gujarati)", short: "ગુજ" },
  { code: "ta", label: "தமிழ் (Tamil)", short: "தமி" },
  { code: "te", label: "తెలుగు (Telugu)", short: "తెలు" },
  { code: "bn", label: "বাংলা (Bengali)", short: "বাং" },
  { code: "kn", label: "ಕನ್ನಡ (Kannada)", short: "ಕನ್ನ" },
  { code: "pa", label: "ਪੰਜਾਬੀ (Punjabi)", short: "ਪੰ" },
  { code: "es", label: "Español", short: "ES" },
  { code: "fr", label: "Français", short: "FR" },
];

interface LanguageContextValue {
  lang: AppLanguage;
  setLang: (next: AppLanguage) => void;
  translating: boolean;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: "hi",
  setLang: () => {},
  translating: false,
});

export function useLanguage() {
  return useContext(LanguageContext);
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

function shouldSkipTextNode(node: Text): boolean {
  const raw = (node.nodeValue || "").trim();
  if (!raw || raw.length < 2) return true;
  if (/^[\d₹$%+\-.,:/()\s•·→↑↓–—]+$/.test(raw)) return true;
  if (/^[A-Z0-9&-]+\.(NS|BO)$/.test(raw)) return true;
  let el: HTMLElement | null = node.parentElement;
  while (el) {
    const tag = el.tagName;
    if (
      tag === "SCRIPT" ||
      tag === "STYLE" ||
      tag === "CODE" ||
      tag === "PRE" ||
      tag === "SVG" ||
      el.classList.contains("notranslate") ||
      el.getAttribute("translate") === "no"
    ) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [lang, setLangState] = useState<AppLanguage>("en");
  const [translating, setTranslating] = useState(false);

  const originalsRef = useRef<WeakMap<Text, string>>(new WeakMap());
  const dictCacheRef = useRef<Record<string, Record<string, string>>>({});

  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const saved = localStorage.getItem("narad:site-lang") as AppLanguage | null;
        if (saved && SUPPORTED_LANGUAGES.some((l) => l.code === saved)) {
          setLangState(saved);
        }
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => clearTimeout(id);
  }, []);

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
    try {
      localStorage.setItem("narad:site-lang", next);
      document.documentElement.lang = next;
    } catch {
      // ignore
    }
  }, []);

  const runPageTranslation = useCallback(async (targetLang: AppLanguage) => {
    if (typeof document === "undefined") return;

    const mainRoot = document.body;
    const walker = document.createTreeWalker(mainRoot, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    let current = walker.nextNode();
    while (current) {
      const txtNode = current as Text;
      if (!shouldSkipTextNode(txtNode)) {
        if (!originalsRef.current.has(txtNode)) {
          originalsRef.current.set(txtNode, txtNode.nodeValue || "");
        }
        nodes.push(txtNode);
      }
      current = walker.nextNode();
    }

    if (targetLang === "en") {
      for (const n of nodes) {
        const orig = originalsRef.current.get(n);
        if (orig !== undefined && n.nodeValue !== orig) {
          n.nodeValue = orig;
        }
      }
      return;
    }

    let cachedMap = dictCacheRef.current[targetLang];
    if (!cachedMap) {
      try {
        const rawStore = localStorage.getItem(`narad:i18n:${targetLang}`);
        cachedMap = rawStore ? (JSON.parse(rawStore) as Record<string, string>) : {};
      } catch {
        cachedMap = {};
      }
      dictCacheRef.current[targetLang] = cachedMap;
    }

    const toTranslate: string[] = [];
    const seen = new Set<string>();
    for (const n of nodes) {
      const orig = (originalsRef.current.get(n) || "").trim();
      if (!orig) continue;
      if (cachedMap[orig]) {
        const base = originalsRef.current.get(n) || "";
        const lead = base.match(/^\s*/)?.[0] || "";
        const trail = base.match(/\s*$/)?.[0] || "";
        n.nodeValue = `${lead}${cachedMap[orig]}${trail}`;
      } else if (!seen.has(orig)) {
        seen.add(orig);
        toTranslate.push(orig);
      }
    }

    if (toTranslate.length === 0) return;

    setTranslating(true);
    try {
      for (let i = 0; i < Math.min(toTranslate.length, 120); i += 40) {
        const batch = toTranslate.slice(i, i + 40);
        const res = await fetch(`${API_BASE}/ui/translate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ target_lang: targetLang, texts: batch }),
        });
        if (!res.ok) continue;
        const json = (await res.json()) as { translations?: string[] };
        const outs = json.translations || [];
        batch.forEach((src, idx) => {
          if (outs[idx]) cachedMap[src] = outs[idx];
        });
      }
      try {
        localStorage.setItem(`narad:i18n:${targetLang}`, JSON.stringify(cachedMap));
      } catch {
        // ignore quota limits
      }
      for (const n of nodes) {
        const base = originalsRef.current.get(n) || "";
        const trimmed = base.trim();
        if (cachedMap[trimmed]) {
          const lead = base.match(/^\s*/)?.[0] || "";
          const trail = base.match(/\s*$/)?.[0] || "";
          n.nodeValue = `${lead}${cachedMap[trimmed]}${trail}`;
        }
      }
    } catch {
      // keep existing text on offline/network error
    } finally {
      setTranslating(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void runPageTranslation(lang);
    }, 280);
    return () => clearTimeout(id);
  }, [lang, pathname, runPageTranslation]);

  return (
    <LanguageContext.Provider value={{ lang, setLang, translating }}>
      {children}
    </LanguageContext.Provider>
  );
}
