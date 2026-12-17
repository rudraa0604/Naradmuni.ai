import type { OHLCVBar } from "./types";

export interface ChartIndicatorPoint {
  time: string;
  ema9: number | null;
  ema21: number | null;
  sma50: number | null;
  sma200: number | null;
  vwap: number | null;
  bbUpper: number | null;
  bbLower: number | null;
  supertrend: number | null;
  supertrendDir: 1 | -1 | null;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHist: number | null;
}

export interface ChartPatternMarker {
  time: string;
  pattern: string;
  direction: "bullish" | "bearish" | "neutral";
  label: string;
}

export interface ChartSignalHint {
  bias: "Bullish" | "Neutral" | "Bearish";
  headlineEn: string;
  headlineHi: string;
  reasonsEn: string[];
  reasonsHi: string[];
  rsi: number | null;
  supertrendDir: 1 | -1 | null;
  aboveVwap: boolean | null;
}

function calcEMA(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let prev = sum / period;
  out[period - 1] = prev;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

function calcSMA(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

function calcRSI(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) avgGain += diff;
    else avgLoss += -diff;
  }
  avgGain /= period;
  avgLoss /= period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

function calcSupertrend(
  bars: OHLCVBar[],
  period = 10,
  multiplier = 3.0
): { values: (number | null)[]; dirs: (1 | -1 | null)[] } {
  const n = bars.length;
  const values: (number | null)[] = new Array(n).fill(null);
  const dirs: (1 | -1 | null)[] = new Array(n).fill(null);
  if (n < period + 2) return { values, dirs };

  const tr: number[] = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const h = bars[i].high;
    const l = bars[i].low;
    if (i === 0) {
      tr[i] = h - l;
    } else {
      const pc = bars[i - 1].close;
      tr[i] = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
    }
  }

  const atr: number[] = new Array(n).fill(0);
  let sumTr = 0;
  for (let i = 0; i < period; i++) sumTr += tr[i];
  atr[period - 1] = sumTr / period;
  for (let i = period; i < n; i++) {
    atr[i] = (atr[i - 1] * (period - 1) + tr[i]) / period;
  }

  let finalUpper = 0;
  let finalLower = 0;
  let dir: 1 | -1 = 1;

  for (let i = period - 1; i < n; i++) {
    const mid = (bars[i].high + bars[i].low) / 2;
    const basicUpper = mid + multiplier * atr[i];
    const basicLower = mid - multiplier * atr[i];

    if (i === period - 1) {
      finalUpper = basicUpper;
      finalLower = basicLower;
      dir = bars[i].close >= mid ? 1 : -1;
    } else {
      const prevClose = bars[i - 1].close;
      finalUpper = basicUpper < finalUpper || prevClose > finalUpper ? basicUpper : finalUpper;
      finalLower = basicLower > finalLower || prevClose < finalLower ? basicLower : finalLower;

      if (dir === 1 && bars[i].close < finalLower) {
        dir = -1;
      } else if (dir === -1 && bars[i].close > finalUpper) {
        dir = 1;
      }
    }

    dirs[i] = dir;
    values[i] = Math.round((dir === 1 ? finalLower : finalUpper) * 100) / 100;
  }

  return { values, dirs };
}

export function computeClientIndicators(bars: OHLCVBar[]): {
  points: ChartIndicatorPoint[];
  patterns: ChartPatternMarker[];
  signal: ChartSignalHint;
} {
  if (!bars || bars.length === 0) {
    return {
      points: [],
      patterns: [],
      signal: {
        bias: "Neutral",
        headlineEn: "Insufficient bars for signal analysis.",
        headlineHi: "सिग्नल विश्लेषण के लिए पर्याप्त कैंडल्स उपलब्ध नहीं हैं।",
        reasonsEn: [],
        reasonsHi: [],
        rsi: null,
        supertrendDir: null,
        aboveVwap: null,
      },
    };
  }

  const closes = bars.map((b) => b.close);
  const ema9 = calcEMA(closes, 9);
  const ema21 = calcEMA(closes, 21);
  const sma20 = calcSMA(closes, 20);
  const sma50 = calcSMA(closes, 50);
  const sma200 = calcSMA(closes, 200);
  const rsi14 = calcRSI(closes, 14);
  const st = calcSupertrend(bars, 10, 3.0);

  // MACD (12, 26, 9)
  const ema12 = calcEMA(closes, 12);
  const ema26 = calcEMA(closes, 26);
  const macdRaw: (number | null)[] = closes.map((_, i) =>
    ema12[i] !== null && ema26[i] !== null ? (ema12[i] as number) - (ema26[i] as number) : null
  );
  const validMacdVals: number[] = [];
  const validMacdIdx: number[] = [];
  macdRaw.forEach((v, i) => {
    if (v !== null) {
      validMacdVals.push(v);
      validMacdIdx.push(i);
    }
  });
  const macdSigValid = calcEMA(validMacdVals, 9);
  const macdSignal: (number | null)[] = new Array(bars.length).fill(null);
  validMacdIdx.forEach((origIdx, k) => {
    macdSignal[origIdx] = macdSigValid[k];
  });

  // Session-aware VWAP (resets daily on YYYY-MM-DD boundary for intraday 1D/1W, cumulative/rolling fallback)
  const vwap: (number | null)[] = new Array(bars.length).fill(null);
  let curDay = "";
  let cumPV = 0;
  let cumVol = 0;
  let cumTyp = 0;
  let cntTyp = 0;
  for (let i = 0; i < bars.length; i++) {
    const day = bars[i].time.slice(0, 10);
    const isIntraday = bars[i].time.includes(" ");
    if (isIntraday && day !== curDay) {
      curDay = day;
      cumPV = 0;
      cumVol = 0;
      cumTyp = 0;
      cntTyp = 0;
    }
    const tp = (bars[i].high + bars[i].low + bars[i].close) / 3;
    const vol = bars[i].volume || 0;
    cumPV += tp * vol;
    cumVol += vol;
    cumTyp += tp;
    cntTyp += 1;
    vwap[i] = Math.round((cumVol > 0 ? cumPV / cumVol : cumTyp / cntTyp) * 100) / 100;
  }

  // Bollinger Bands (20, 2)
  const bbUpper: (number | null)[] = new Array(bars.length).fill(null);
  const bbLower: (number | null)[] = new Array(bars.length).fill(null);
  for (let i = 19; i < bars.length; i++) {
    const mean = sma20[i] as number;
    let varSum = 0;
    for (let j = i - 19; j <= i; j++) {
      const d = closes[j] - mean;
      varSum += d * d;
    }
    const sd = Math.sqrt(varSum / 20);
    bbUpper[i] = Math.round((mean + 2 * sd) * 100) / 100;
    bbLower[i] = Math.round((mean - 2 * sd) * 100) / 100;
  }

  const points: ChartIndicatorPoint[] = bars.map((b, i) => ({
    time: b.time,
    ema9: ema9[i] !== null ? Math.round((ema9[i] as number) * 100) / 100 : null,
    ema21: ema21[i] !== null ? Math.round((ema21[i] as number) * 100) / 100 : null,
    sma50: sma50[i] !== null ? Math.round((sma50[i] as number) * 100) / 100 : null,
    sma200: sma200[i] !== null ? Math.round((sma200[i] as number) * 100) / 100 : null,
    vwap: vwap[i],
    bbUpper: bbUpper[i],
    bbLower: bbLower[i],
    supertrend: st.values[i],
    supertrendDir: st.dirs[i],
    rsi14: rsi14[i] !== null ? Math.round((rsi14[i] as number) * 10) / 10 : null,
    macd: macdRaw[i] !== null ? Math.round((macdRaw[i] as number) * 100) / 100 : null,
    macdSignal: macdSignal[i] !== null ? Math.round((macdSignal[i] as number) * 100) / 100 : null,
    macdHist:
      macdRaw[i] !== null && macdSignal[i] !== null
        ? Math.round(((macdRaw[i] as number) - (macdSignal[i] as number)) * 100) / 100
        : null,
  }));

  // Detect Supertrend flips + live candlestick patterns across recent bars
  const patterns: ChartPatternMarker[] = [];
  for (let i = Math.max(3, bars.length - 65); i < bars.length; i++) {
    const prevDir = st.dirs[i - 1];
    const curDir = st.dirs[i];
    if (prevDir === -1 && curDir === 1) {
      patterns.push({
        time: bars[i].time,
        pattern: "Supertrend Up",
        direction: "bullish",
        label: "Bullish Flip",
      });
    } else if (prevDir === 1 && curDir === -1) {
      patterns.push({
        time: bars[i].time,
        pattern: "Supertrend Down",
        direction: "bearish",
        label: "Bearish Flip",
      });
    }

    const cur = bars[i];
    const prev = bars[i - 1];
    const body = Math.abs(cur.close - cur.open);
    const rng = Math.max(cur.high - cur.low, 1e-6);
    const upperWick = cur.high - Math.max(cur.open, cur.close);
    const lowerWick = Math.min(cur.open, cur.close) - cur.low;
    const prevBody = Math.abs(prev.close - prev.open);

    if (lowerWick >= 2 * Math.max(body, rng * 0.05) && upperWick <= 0.35 * body && cur.close < bars[i - 3].close) {
      patterns.push({ time: cur.time, pattern: "Hammer", direction: "bullish", label: "Hammer" });
    } else if (upperWick >= 2 * Math.max(body, rng * 0.05) && lowerWick <= 0.35 * body && cur.close > bars[i - 3].close) {
      patterns.push({ time: cur.time, pattern: "Shooting Star", direction: "bearish", label: "Shooting Star" });
    } else if (
      prev.close < prev.open &&
      cur.close > cur.open &&
      cur.open <= prev.close &&
      cur.close >= prev.open &&
      body > prevBody
    ) {
      patterns.push({ time: cur.time, pattern: "Bullish Engulfing", direction: "bullish", label: "Bull Engulf" });
    } else if (
      prev.close > prev.open &&
      cur.close < cur.open &&
      cur.open >= prev.close &&
      cur.close <= prev.open &&
      body > prevBody
    ) {
      patterns.push({ time: cur.time, pattern: "Bearish Engulfing", direction: "bearish", label: "Bear Engulf" });
    }
  }

  // Educational multi-indicator signal summary on latest bar
  const last = points[points.length - 1];
  const lastBar = bars[bars.length - 1];
  let pts = 0;
  const reasonsEn: string[] = [];
  const reasonsHi: string[] = [];

  if (last.supertrendDir === 1) {
    pts += 2;
    reasonsEn.push("Supertrend (10,3) is Bullish");
    reasonsHi.push("Supertrend (10,3) सकारात्मक (ऊपर) है");
  } else if (last.supertrendDir === -1) {
    pts -= 2;
    reasonsEn.push("Supertrend (10,3) is Bearish");
    reasonsHi.push("Supertrend (10,3) कमज़ोर (नीचे) है");
  }

  const aboveVwap = last.vwap !== null ? lastBar.close >= last.vwap : null;
  if (aboveVwap === true) {
    pts += 1;
    reasonsEn.push(`Price above VWAP (${last.vwap})`);
    reasonsHi.push(`भाव VWAP (${last.vwap}) के ऊपर है`);
  } else if (aboveVwap === false) {
    pts -= 1;
    reasonsEn.push(`Price below VWAP (${last.vwap})`);
    reasonsHi.push(`भाव VWAP (${last.vwap}) के नीचे है`);
  }

  if (last.ema9 !== null && last.ema21 !== null) {
    if (last.ema9 > last.ema21) {
      pts += 1;
      reasonsEn.push("EMA 9 > EMA 21 momentum");
      reasonsHi.push("EMA 9 > EMA 21 सकारात्मक क्रॉसओवर");
    } else {
      pts -= 1;
      reasonsEn.push("EMA 9 < EMA 21 pressure");
      reasonsHi.push("EMA 9 < EMA 21 दबाव में");
    }
  }

  if (last.rsi14 !== null) {
    if (last.rsi14 >= 55 && last.rsi14 <= 72) {
      pts += 1;
      reasonsEn.push(`RSI ${last.rsi14} healthy strength`);
      reasonsHi.push(`RSI ${last.rsi14} मज़बूत गति दिखा रहा है`);
    } else if (last.rsi14 > 75) {
      reasonsEn.push(`RSI ${last.rsi14} overheated zone`);
      reasonsHi.push(`RSI ${last.rsi14} अत्यधिक खरीदी क्षेत्र (सावधान)`);
    } else if (last.rsi14 <= 42) {
      pts -= 1;
      reasonsEn.push(`RSI ${last.rsi14} weak zone`);
      reasonsHi.push(`RSI ${last.rsi14} कमज़ोर क्षेत्र में`);
    }
  }

  if (last.macdHist !== null) {
    if (last.macdHist > 0) pts += 1;
    else if (last.macdHist < 0) pts -= 1;
  }

  const bias: ChartSignalHint["bias"] = pts >= 2 ? "Bullish" : pts <= -2 ? "Bearish" : "Neutral";
  const headlineEn =
    bias === "Bullish"
      ? "Educational Chart Hint: Bullish Setup (Call / Long-side Strength)"
      : bias === "Bearish"
      ? "Educational Chart Hint: Bearish Setup (Put / Caution Zone)"
      : "Educational Chart Hint: Neutral / Wait & Watch for Breakout";

  const headlineHi =
    bias === "Bullish"
      ? "एजुकेशनल चार्ट हिंट: सकारात्मक रुझान (Bullish / Long-side मज़बूती)"
      : bias === "Bearish"
      ? "एजुकेशनल चार्ट हिंट: कमज़ोर रुझान (Bearish / सतर्क क्षेत्र)"
      : "एजुकेशनल चार्ट हिंट: तटस्थ / स्पष्ट ब्रेकआउट की प्रतीक्षा करें";

  return {
    points,
    patterns,
    signal: {
      bias,
      headlineEn,
      headlineHi,
      reasonsEn,
      reasonsHi,
      rsi: last.rsi14,
      supertrendDir: last.supertrendDir,
      aboveVwap,
    },
  };
}

export type MentorZoneType = "call_bullish" | "put_bearish" | "sideways_theta";
export type MentorOutcome = "follow_through" | "invalidated" | "observing" | "range_chop";

export interface MentorFeedEntry {
  id: string;
  time: string;
  zone: MentorZoneType;
  triggerEn: string;
  triggerHi: string;
  explanationEn: string;
  explanationHi: string;
  price: number;
  studyZone: number;
  invalidation: number;
  rsi: number | null;
  outcome: MentorOutcome;
  outcomeNoteEn: string;
  outcomeNoteHi: string;
}

export interface MentorFeedReport {
  currentZone: MentorZoneType;
  currentTitleEn: string;
  currentTitleHi: string;
  currentSummaryEn: string;
  currentSummaryHi: string;
  currentPrice: number;
  activeStudyZone: number;
  activeInvalidation: number;
  vwap: number | null;
  rsi: number | null;
  emaGapPct: number | null;
  totalDirectional: number;
  followThroughCount: number;
  invalidatedCount: number;
  observingCount: number;
  followThroughPct: number | null;
  entries: MentorFeedEntry[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeMentorFeed(
  bars: OHLCVBar[],
  options?: { support?: number[]; resistance?: number[] }
): MentorFeedReport | null {
  if (!bars || bars.length < 15) return null;

  const { points, patterns, signal } = computeClientIndicators(bars);
  const lastIdx = bars.length - 1;
  const lastBar = bars[lastIdx];
  const lastPt = points[lastIdx];
  const supports = (options?.support ?? []).filter((n) => Number.isFinite(n));
  const resistances = (options?.resistance ?? []).filter((n) => Number.isFinite(n));

  // Rolling simple range volatility proxy over 14 bars
  const atrAt = (idx: number): number => {
    const start = Math.max(0, idx - 13);
    let sum = 0;
    let cnt = 0;
    for (let k = start; k <= idx; k++) {
      sum += Math.max(bars[k].high - bars[k].low, bars[k].close * 0.0008);
      cnt += 1;
    }
    return Math.max(sum / Math.max(cnt, 1), lastBar.close * 0.0012);
  };

  const patternByTime = new Map<string, ChartPatternMarker>();
  for (const p of patterns) {
    patternByTime.set(p.time, p);
  }

  const rawEntries: MentorFeedEntry[] = [];
  let lastEventIdx = -999;
  let lastEventZone: MentorZoneType | null = null;
  const scanStart = Math.max(20, bars.length - 90);

  for (let i = scanStart; i < bars.length; i++) {
    const pt = points[i];
    const prevPt = points[i - 1];
    const bar = bars[i];
    const atr = atrAt(i);
    const pat = patternByTime.get(bar.time);

    const emaBullCross =
      prevPt.ema9 !== null &&
      prevPt.ema21 !== null &&
      pt.ema9 !== null &&
      pt.ema21 !== null &&
      prevPt.ema9 <= prevPt.ema21 &&
      pt.ema9 > pt.ema21;

    const emaBearCross =
      prevPt.ema9 !== null &&
      prevPt.ema21 !== null &&
      pt.ema9 !== null &&
      pt.ema21 !== null &&
      prevPt.ema9 >= prevPt.ema21 &&
      pt.ema9 < pt.ema21;

    const aboveVwap = pt.vwap !== null ? bar.close >= pt.vwap : null;
    const isBullFlip = pat?.pattern === "Supertrend Up";
    const isBearFlip = pat?.pattern === "Supertrend Down";
    const isBullCandle = pat?.direction === "bullish" && !isBullFlip;
    const isBearCandle = pat?.direction === "bearish" && !isBearFlip;

    const emaSpreadPct =
      pt.ema9 !== null && pt.ema21 !== null && bar.close > 0
        ? Math.abs(pt.ema9 - pt.ema21) / bar.close
        : 0.005;
    const barRange = bar.high - bar.low;
    const isCompressed =
      emaSpreadPct < 0.0012 &&
      (pt.rsi14 === null || (pt.rsi14 >= 44 && pt.rsi14 <= 56)) &&
      barRange < atr * 0.85;

    let detectedZone: MentorZoneType | null = null;
    let triggerEn = "";
    let triggerHi = "";
    let explanationEn = "";
    let explanationHi = "";

    if (isBullFlip || (emaBullCross && (pt.rsi14 ?? 50) >= 50) || (isBullCandle && aboveVwap !== false && pt.supertrendDir === 1)) {
      detectedZone = "call_bullish";
      if (isBullFlip) {
        triggerEn = "Supertrend Bullish Flip + Call-Side Strength";
        triggerHi = "सुपरट्रेंड सकारात्मक बदलाव और कॉल-साइड मज़बूती";
        explanationEn = `Price closed at ${round2(bar.close)} above Supertrend support. Bullish momentum favours studying Call-side (CE) upside continuation while invalidation holds.`;
        explanationHi = `भाव ${round2(bar.close)} पर सुपरट्रेंड सपोर्ट के ऊपर बंद हुआ। सकारात्मक गति के कारण अमान्यकरण स्तर के ऊपर तक कॉल-साइड (CE) तेज़ी की संरचना बन रही है।`;
      } else if (emaBullCross) {
        triggerEn = "EMA 9/21 Bullish Crossover";
        triggerHi = "EMA 9/21 सकारात्मक क्रॉसओवर";
        explanationEn = `Short-term EMA 9 crossed above EMA 21 near ${round2(bar.close)} with RSI ${pt.rsi14 ?? "N/A"}, indicating upward Call-side bias.`;
        explanationHi = `${round2(bar.close)} के पास EMA 9 ने EMA 21 को ऊपर काटा (RSI ${pt.rsi14 ?? "उपलब्ध नहीं"}), जो ऊपर की ओर कॉल-साइड झुकाव दिखाता है।`;
      } else {
        triggerEn = `${pat?.pattern ?? "Bullish Setup"} + VWAP Support`;
        triggerHi = `${pat?.pattern === "Hammer" ? "हैमर पैटर्न" : pat?.pattern === "Bullish Engulfing" ? "बुलिश एंगल्फिंग पैटर्न" : "सकारात्मक पैटर्न"} और VWAP सहारा`;
        explanationEn = `${pat?.pattern} formed near ${round2(bar.close)} aligned with trend & VWAP, pointing to a Call-side study zone.`;
        explanationHi = `${round2(bar.close)} के पास ${pat?.pattern === "Hammer" ? "हैमर" : "सकारात्मक"} कैंडल पैटर्न VWAP के साथ बना, जो कॉल-साइड अध्ययन क्षेत्र को दर्शाता है।`;
      }
    } else if (isBearFlip || (emaBearCross && (pt.rsi14 ?? 50) <= 50) || (isBearCandle && aboveVwap !== true && pt.supertrendDir === -1)) {
      detectedZone = "put_bearish";
      if (isBearFlip) {
        triggerEn = "Supertrend Bearish Flip + Put-Side Pressure";
        triggerHi = "सुपरट्रेंड नकारात्मक बदलाव और पुट-साइड दबाव";
        explanationEn = `Price slipped to ${round2(bar.close)} below Supertrend ceiling. Downside pressure favours studying Put-side (PE) continuation while invalidation holds.`;
        explanationHi = `भाव ${round2(bar.close)} पर सुपरट्रेंड प्रतिरोध के नीचे बंद हुआ। कमज़ोरी के दबाव से अमान्यकरण स्तर के नीचे तक पुट-साइड (PE) मंदी की संरचना बन रही है।`;
      } else if (emaBearCross) {
        triggerEn = "EMA 9/21 Bearish Crossover";
        triggerHi = "EMA 9/21 कमज़ोर क्रॉसओवर";
        explanationEn = `Short-term EMA 9 crossed below EMA 21 near ${round2(bar.close)} with RSI ${pt.rsi14 ?? "N/A"}, indicating downward Put-side bias.`;
        explanationHi = `${round2(bar.close)} के पास EMA 9, EMA 21 के नीचे आया (RSI ${pt.rsi14 ?? "उपलब्ध नहीं"}), जो नीचे की ओर पुट-साइड झुकाव दिखाता है।`;
      } else {
        triggerEn = `${pat?.pattern ?? "Bearish Setup"} Below VWAP`;
        triggerHi = `${pat?.pattern === "Shooting Star" ? "शूटिंग स्टार पैटर्न" : pat?.pattern === "Bearish Engulfing" ? "बियरिश एंगल्फिंग पैटर्न" : "कमज़ोर पैटर्न"} (VWAP के नीचे)`;
        explanationEn = `${pat?.pattern} appeared near ${round2(bar.close)} under trend resistance, pointing to a Put-side study zone.`;
        explanationHi = `${round2(bar.close)} के पास ट्रेंड प्रतिरोध के नीचे नकारात्मक कैंडल पैटर्न बना, जो पुट-साइड अध्ययन क्षेत्र दिखाता है।`;
      }
    } else if (isCompressed && i - lastEventIdx >= 6) {
      detectedZone = "sideways_theta";
      triggerEn = "Range Compression — Theta Decay Alert";
      triggerHi = "सीमित दायरा — थीटा टाइम डीके चेतावनी";
      explanationEn = `EMA 9 & EMA 21 converged tightly near ${round2(bar.close)} with flat RSI (${pt.rsi14 ?? 50}). Option premiums erode rapidly in choppy ranges.`;
      explanationHi = `${round2(bar.close)} के पास EMA 9 और EMA 21 बेहद पास हैं और RSI (${pt.rsi14 ?? 50}) स्थिर है। ऐसे सीमित दायरे में ऑप्शन प्रीमियम तेज़ी से घटता है।`;
    }

    if (!detectedZone) continue;

    // Cooldown unless major Supertrend flip changes direction immediately
    const isMajorFlip = isBullFlip || isBearFlip;
    if (!isMajorFlip && i - lastEventIdx < 4) continue;
    if (detectedZone === lastEventZone && i - lastEventIdx < 7 && !isMajorFlip) continue;

    lastEventIdx = i;
    lastEventZone = detectedZone;

    const price = round2(bar.close);
    let recentLow = bar.low;
    let recentHigh = bar.high;
    for (let k = Math.max(0, i - 4); k <= i; k++) {
      if (bars[k].low < recentLow) recentLow = bars[k].low;
      if (bars[k].high > recentHigh) recentHigh = bars[k].high;
    }

    let studyZone = price;
    let invalidation = price;

    if (detectedZone === "call_bullish") {
      const nearRes = resistances.find((r) => r > price * 1.001 && r - price <= atr * 3.2);
      studyZone = round2(nearRes ?? price + atr * 1.6);
      const stSupport = pt.supertrend !== null && pt.supertrend < price ? pt.supertrend : price - atr * 1.1;
      invalidation = round2(Math.min(recentLow, stSupport));
    } else if (detectedZone === "put_bearish") {
      const nearSup = [...supports].reverse().find((s) => s < price * 0.999 && price - s <= atr * 3.2);
      studyZone = round2(nearSup ?? Math.max(0.05, price - atr * 1.6));
      const stResist = pt.supertrend !== null && pt.supertrend > price ? pt.supertrend : price + atr * 1.1;
      invalidation = round2(Math.max(recentHigh, stResist));
    } else {
      studyZone = round2(price + atr * 0.8);
      invalidation = round2(Math.max(0.05, price - atr * 0.8));
    }

    // Track candle outcome over next 12 bars
    let outcome: MentorOutcome = detectedZone === "sideways_theta" ? "range_chop" : "observing";
    let outcomeNoteEn = detectedZone === "sideways_theta" ? "Stayed choppy within narrow range" : "Setup active — awaiting follow-through";
    let outcomeNoteHi = detectedZone === "sideways_theta" ? "सीमित दायरे में उतार-चढ़ाव रहा" : "संरचना सक्रिय — अगले कैंडल्स की पुष्टि शेष";

    const horizon = Math.min(bars.length - 1, i + 12);
    if (detectedZone === "call_bullish") {
      for (let j = i + 1; j <= horizon; j++) {
        if (bars[j].low <= invalidation) {
          outcome = "invalidated";
          outcomeNoteEn = `Invalidation (${invalidation}) breached at ${bars[j].time.slice(11, 16) || bars[j].time}`;
          outcomeNoteHi = `अमान्यकरण स्तर (${invalidation}) ${bars[j].time.slice(11, 16) || bars[j].time} पर टूटा`;
          break;
        }
        if (bars[j].high >= studyZone) {
          outcome = "follow_through";
          outcomeNoteEn = `Reached Call study zone (${studyZone}) at ${bars[j].time.slice(11, 16) || bars[j].time}`;
          outcomeNoteHi = `कॉल अध्ययन लक्ष्य (${studyZone}) पर ${bars[j].time.slice(11, 16) || bars[j].time} बजे पहुंचा`;
          break;
        }
      }
    } else if (detectedZone === "put_bearish") {
      for (let j = i + 1; j <= horizon; j++) {
        if (bars[j].high >= invalidation) {
          outcome = "invalidated";
          outcomeNoteEn = `Invalidation (${invalidation}) breached at ${bars[j].time.slice(11, 16) || bars[j].time}`;
          outcomeNoteHi = `अमान्यकरण स्तर (${invalidation}) ${bars[j].time.slice(11, 16) || bars[j].time} पर टूटा`;
          break;
        }
        if (bars[j].low <= studyZone) {
          outcome = "follow_through";
          outcomeNoteEn = `Reached Put study zone (${studyZone}) at ${bars[j].time.slice(11, 16) || bars[j].time}`;
          outcomeNoteHi = `पुट अध्ययन लक्ष्य (${studyZone}) पर ${bars[j].time.slice(11, 16) || bars[j].time} बजे पहुंचा`;
          break;
        }
      }
    } else {
      for (let j = i + 1; j <= Math.min(bars.length - 1, i + 6); j++) {
        if (bars[j].high >= studyZone || bars[j].low <= invalidation) {
          outcome = "follow_through";
          outcomeNoteEn = "Range eventually expanded out of squeeze";
          outcomeNoteHi = "संकीर्ण दायरे के बाद ब्रेकआउट देखने को मिला";
          break;
        }
      }
    }

    rawEntries.push({
      id: `${bar.time}-${detectedZone}-${i}`,
      time: bar.time,
      zone: detectedZone,
      triggerEn,
      triggerHi,
      explanationEn,
      explanationHi,
      price,
      studyZone,
      invalidation,
      rsi: pt.rsi14,
      outcome,
      outcomeNoteEn,
      outcomeNoteHi,
    });
  }

  // Compute current active live zone from signal + EMA compression
  const lastAtr = atrAt(lastIdx);
  const emaGapPct =
    lastPt.ema9 !== null && lastPt.ema21 !== null && lastBar.close > 0
      ? round2(((lastPt.ema9 - lastPt.ema21) / lastBar.close) * 100)
      : null;

  let currentZone: MentorZoneType = "sideways_theta";
  if (signal.bias === "Bullish") currentZone = "call_bullish";
  else if (signal.bias === "Bearish") currentZone = "put_bearish";

  const curPrice = round2(lastBar.close);
  let activeStudyZone = curPrice;
  let activeInvalidation = curPrice;

  if (currentZone === "call_bullish") {
    const res = resistances.find((r) => r > curPrice * 1.001);
    activeStudyZone = round2(res ?? curPrice + lastAtr * 1.6);
    activeInvalidation = round2(
      lastPt.supertrend !== null && lastPt.supertrend < curPrice
        ? lastPt.supertrend
        : Math.max(0.05, curPrice - lastAtr * 1.2)
    );
  } else if (currentZone === "put_bearish") {
    const sup = [...supports].reverse().find((s) => s < curPrice * 0.999);
    activeStudyZone = round2(sup ?? Math.max(0.05, curPrice - lastAtr * 1.6));
    activeInvalidation = round2(
      lastPt.supertrend !== null && lastPt.supertrend > curPrice
        ? lastPt.supertrend
        : curPrice + lastAtr * 1.2
    );
  } else {
    activeStudyZone = round2(curPrice + lastAtr * 0.9);
    activeInvalidation = round2(Math.max(0.05, curPrice - lastAtr * 0.9));
  }

  const currentTitleEn =
    currentZone === "call_bullish"
      ? "Call-Side Bullish Zone (CE Study)"
      : currentZone === "put_bearish"
      ? "Put-Side Bearish Zone (PE Study)"
      : "Sideways / Theta Decay Risk";

  const currentTitleHi =
    currentZone === "call_bullish"
      ? "कॉल-साइड बुलिश ज़ोन (CE अध्ययन)"
      : currentZone === "put_bearish"
      ? "पुट-साइड बियरिश ज़ोन (PE अध्ययन)"
      : "साइडवेज़ / थीटा टाइम डीके जोखिम";

  const currentSummaryEn =
    currentZone === "call_bullish"
      ? `Momentum indicators align upward near ${curPrice}. Call options (CE) gain value when spot moves higher toward ${activeStudyZone}, while risk stays invalidated below ${activeInvalidation}.`
      : currentZone === "put_bearish"
      ? `Bearish pressure dominates near ${curPrice}. Put options (PE) gain value when spot drifts lower toward ${activeStudyZone}, while bearish bias invalidates above ${activeInvalidation}.`
      : `Signals are mixed around ${curPrice} (${activeInvalidation} – ${activeStudyZone}). Range-bound markets cause Theta time decay on option premiums; waiting for a clear breakout protects capital.`;

  const currentSummaryHi =
    currentZone === "call_bullish"
      ? `${curPrice} के पास गति सकारात्मक है। जब बाज़ार ऊपर ${activeStudyZone} की ओर बढ़ता है तब कॉल (CE) प्रीमियम मज़बूत होता है; यदि भाव ${activeInvalidation} के नीचे आए तो यह संरचना अमान्य मानी जाएगी।`
      : currentZone === "put_bearish"
      ? `${curPrice} के पास दबाव नीचे की ओर है। जब बाज़ार नीचे ${activeStudyZone} की ओर फिसलता है तब पुट (PE) प्रीमियम बढ़ता है; यदि भाव ${activeInvalidation} के ऊपर जाए तो मंदी की संरचना अमान्य मानी जाएगी।`
      : `${curPrice} के आसपास संकेत मिश्रित हैं (${activeInvalidation} – ${activeStudyZone})। साइडवेज़ बाज़ार में समय बीतने (Theta Decay) से ऑप्शन प्रीमियम घटता है; स्पष्ट ब्रेकआउट की प्रतीक्षा करना बेहतर है।`;

  const directional = rawEntries.filter((e) => e.zone !== "sideways_theta");
  const followThroughCount = directional.filter((e) => e.outcome === "follow_through").length;
  const invalidatedCount = directional.filter((e) => e.outcome === "invalidated").length;
  const observingCount = directional.filter((e) => e.outcome === "observing").length;
  const resolved = followThroughCount + invalidatedCount;
  const followThroughPct = resolved > 0 ? Math.round((followThroughCount / resolved) * 100) : null;

  return {
    currentZone,
    currentTitleEn,
    currentTitleHi,
    currentSummaryEn,
    currentSummaryHi,
    currentPrice: curPrice,
    activeStudyZone,
    activeInvalidation,
    vwap: lastPt.vwap,
    rsi: lastPt.rsi14,
    emaGapPct,
    totalDirectional: directional.length,
    followThroughCount,
    invalidatedCount,
    observingCount,
    followThroughPct,
    entries: rawEntries.slice(-14).reverse(),
  };
}

