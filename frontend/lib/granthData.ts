import type { ChartVisualType, PatternVisualType } from "@/components/granth/GranthDiagrams";

export interface GranthTextBlock {
  headingEn: string;
  headingHi: string;
  bodyEn: string;
  bodyHi: string;
  pointsEn?: string[];
  pointsHi?: string[];
}

export interface GranthChartItem {
  kind: ChartVisualType;
  titleEn: string;
  titleHi: string;
  descEn: string;
  descHi: string;
}

export interface GranthPatternItem {
  kind: PatternVisualType;
  nameEn: string;
  nameHi: string;
  bias: "Bullish" | "Bearish" | "Neutral";
  meaningEn: string;
  meaningHi: string;
  confirmEn: string;
  confirmHi: string;
}

export interface GranthChapter {
  id: string;
  num: number;
  tagEn: string;
  tagHi: string;
  titleEn: string;
  titleHi: string;
  subtitleEn: string;
  subtitleHi: string;
  readTimeMin: number;
  blocks: GranthTextBlock[];
  chartVisuals?: GranthChartItem[];
  patternVisuals?: GranthPatternItem[];
  tryAction?: {
    href: string;
    labelEn: string;
    labelHi: string;
  };
  quoteEn: string;
  quoteHi: string;
  quoteAuthorEn: string;
  quoteAuthorHi: string;
}

export const GRANTH_CHAPTERS: GranthChapter[] = [
  {
    id: "basics",
    num: 1,
    tagEn: "Foundation",
    tagHi: "नींव",
    titleEn: "Basics of the Indian Stock Market",
    titleHi: "भारतीय शेयर बाज़ार की बुनियादी समझ",
    subtitleEn:
      "What a share truly means, how NSE & BSE work, and how every beginner starts safely from zero.",
    subtitleHi:
      "शेयर वास्तव में क्या होता है, NSE व BSE कैसे काम करते हैं और एक नया व्यक्ति शून्य से कैसे समझना शुरू करे।",
    readTimeMin: 4,
    blocks: [
      {
        headingEn: "1. What is a Share (Equity)?",
        headingHi: "1. शेयर (इक्विटी) क्या है?",
        bodyEn:
          "A share represents a tiny slice of ownership in a real company. When a company grows its business, revenue, and profits over years, the value of each share can rise; when profits fall, share prices can decline.",
        bodyHi:
          "शेयर किसी वास्तविक कंपनी में आपकी एक छोटी हिस्सेदारी (मालिकाना हक) को दर्शाता है। जब कोई कंपनी वर्षों तक अपना व्यापार और मुनाफ़ा बढ़ाती है, तो उसके शेयर का मूल्य बढ़ सकता है; व्यापार घटने पर भाव नीचे भी आ सकता है।",
      },
      {
        headingEn: "2. NSE vs BSE, Nifty 50 & Sensex",
        headingHi: "2. NSE बनाम BSE, निफ़्टी 50 और सेंसेक्स",
        bodyEn:
          "Exchanges are regulated marketplaces where buyers and sellers meet transparently under SEBI oversight.",
        bodyHi:
          "स्टॉक एक्सचेंज वे डिजिटल बाज़ार हैं जहाँ SEBI की निगरानी में शेयरों की पारदर्शी ख़रीद-बिक्री होती है।",
        pointsEn: [
          "NSE (National Stock Exchange): India's largest exchange by volume; ticker suffix '.NS'. NIFTY 50 tracks its top 50 companies.",
          "BSE (Bombay Stock Exchange): Asia's oldest exchange; ticker suffix '.BO'. SENSEX tracks its top 30 leading companies.",
          "Market Cap = Share Price × Total Shares (Large-cap: top 100 stable firms; Mid/Small-cap: higher growth potential & sharper swings).",
        ],
        pointsHi: [
          "NSE (नेशनल स्टॉक एक्सचेंज): वॉल्यूम के हिसाब से भारत का सबसे बड़ा बाज़ार; निफ़्टी 50 इसकी शीर्ष 50 कंपनियों का पैमाना है।",
          "BSE (बॉम्बे स्टॉक एक्सचेंज): एशिया का सबसे पुराना बाज़ार; सेंसेक्स इसकी शीर्ष 30 प्रमुख कंपनियों को दिखाता है।",
          "मार्केट कैप (Market Cap) = शेयर भाव × कुल शेयर संख्या। बड़ी कंपनियाँ (Large Cap) स्थिर मानी जाती हैं, जबकि मिड/स्मॉल कैप में तेज़ उतार-चढ़ाव होता है।",
        ],
      },
      {
        headingEn: "3. Demat Account, Trading Account & IPO",
        headingHi: "3. डीमैट अकाउंट, ट्रेडिंग अकाउंट और IPO",
        bodyEn:
          "To participate legally in Indian markets you need two linked accounts with a SEBI-registered broker:",
        bodyHi:
          "शेयर बाज़ार में भाग लेने के लिए किसी SEBI-पंजीकृत ब्रोकर के साथ दो जुड़े हुए खाते होते हैं:",
        pointsEn: [
          "Demat Account: Digital locker (with NSDL/CDSL) that holds your shares electronically.",
          "Trading Account: Order gateway used to place market or limit orders during NSE hours (9:15 AM – 3:30 PM IST).",
          "IPO (Initial Public Offering): The first time a private company offers its shares to the public to raise capital.",
        ],
        pointsHi: [
          "डीमैट अकाउंट (Demat): यह एक डिजिटल तिजोरी (NSDL/CDSL) है जहाँ आपके शेयर सुरक्षित रहते हैं।",
          "ट्रेडिंग अकाउंट (Trading): इसके माध्यम से बाज़ार समय (सुबह 9:15 से दोपहर 3:30 IST) के बीच ऑर्डर लगाए जाते हैं।",
          "IPO: जब कोई निजी कंपनी पहली बार आम जनता के लिए अपने शेयर बाज़ार में लाती है।",
        ],
      },
    ],
    tryAction: {
      href: "/live",
      labelEn: "Explore Live Market Movers",
      labelHi: "लाइव मार्केट मूवर्स देखें",
    },
    quoteEn:
      "The most important investment you can make is in yourself. Knowledge compounds faster than capital.",
    quoteHi:
      "सबसे महत्वपूर्ण निवेश जो आप कर सकते हैं, वह स्वयं के ज्ञान में है — ज्ञान पूँजी से भी तेज़ी से बढ़ता है।",
    quoteAuthorEn: "Warren Buffett",
    quoteAuthorHi: "वॉरेन बफ़ेट",
  },
  {
    id: "fundamentals",
    num: 2,
    tagEn: "Checklist",
    tagHi: "कंपनी जाँच",
    titleEn: "7 Things to Check Before Studying Any Share",
    titleHi: "किसी भी शेयर को परखने से पहले 7 ज़रूरी जाँच",
    subtitleEn:
      "Never judge a company solely by today's price movement. Inspect business strength, debt safety, and valuation first.",
    subtitleHi:
      "केवल एक दिन का भाव देखकर निर्णय न लें — पहले कंपनी का व्यापार, मुनाफ़ा, कर्ज़ और मूल्यांकन परखें।",
    readTimeMin: 5,
    blocks: [
      {
        headingEn: "1. Business Understanding & Revenue Consistency",
        headingHi: "1. व्यापार की समझ और निरंतर आमदनी",
        bodyEn:
          "Before anything else, ask: What product or service does the company sell, who are its customers, and have sales & profits grown steadily over the past 3–5 years?",
        bodyHi:
          "सबसे पहले यह समझें कि कंपनी कौन-सा उत्पाद या सेवा बेचती है, उसके ग्राहक कौन हैं, और क्या पिछले 3–5 वर्षों में उसकी बिक्री व शुद्ध मुनाफ़ा लगातार बढ़ा है?",
      },
      {
        headingEn: "2. Core Financial Ratios Explained Simply",
        headingHi: "2. मुख्य वित्तीय अनुपात (सरल भाषा में)",
        bodyEn:
          "Every company report on Naradmuni.ai displays these foundational ratios:",
        bodyHi:
          "नारदमुनि एआई की हर शेयर रिपोर्ट में ये मुख्य अनुपात दिखते हैं:",
        pointsEn: [
          "P/E Ratio (Price to Earnings): How many rupees investors pay for ₹1 of annual profit. Compare it against the sector average — unusually high P/E means expectations are expensive.",
          "ROE % (Return on Equity): How efficiently the company earns profit on shareholders' money. Consistently above 15% is generally considered healthy.",
          "ROCE % (Return on Capital Employed): Measures efficiency across total capital (equity + debt). Crucial for manufacturing, banking & infra firms.",
          "Debt-to-Equity Ratio: Total borrowings vs net worth. Below 0.5–1.0 indicates comfortable financial safety during downturns.",
        ],
        pointsHi: [
          "P/E अनुपात (Price to Earnings): ₹1 वार्षिक मुनाफ़े के लिए बाज़ार कितने रुपये दे रहा है। हमेशा उसी सेक्टर की दूसरी कंपनियों से तुलना करें।",
          "ROE % (Return on Equity): शेयरधारकों के पैसे पर कंपनी कितना लाभ कमा रही है। 15% से ऊपर लगातार रहना मज़बूत संकेत माना जाता है।",
          "ROCE %: कुल पूँजी (शेयर + कर्ज़) पर कमाई की क्षमता दिखाता है।",
          "Debt-to-Equity (कर्ज़ अनुपात): 0.5 या 1 से कम कर्ज़ दर्शाता है कि मंदी के समय भी कंपनी सुरक्षित है।",
        ],
      },
      {
        headingEn: "3. Promoter Holding & Historical Backtesting",
        headingHi: "3. प्रमोटर हिस्सेदारी और ऐतिहासिक बैकटेस्ट",
        bodyEn:
          "Check whether founders/promoters hold steady stake (low or zero pledged shares) and verify rule-based performance across 5-year out-of-sample data rather than relying on rumors.",
        bodyHi:
          "देखें कि कंपनी के संस्थापकों (Promoters) के पास स्थिर हिस्सेदारी हो और शेयर गिरवी (pledged) न हों। किसी भी रणनीति को हमेशा पिछले 5 वर्षों के वास्तविक आंकड़ों (Backtest) पर परखें।",
      },
    ],
    tryAction: {
      href: "/search?symbol=TCS.NS",
      labelEn: "Inspect Real Checklist on TCS.NS",
      labelHi: "TCS.NS पर पूरी जाँच रिपोर्ट देखें",
    },
    quoteEn:
      "Price is what you pay; value is what you get. Intelligent investing is grounded in business facts, not tips.",
    quoteHi:
      "कीमत वह है जो आप चुकाते हैं; मूल्य वह है जो आपको मिलता है। समझदारी भरा निवेश तथ्यों पर टिकता है, अफवाहों पर नहीं।",
    quoteAuthorEn: "Benjamin Graham",
    quoteAuthorHi: "बेंजामिन ग्राहम",
  },
  {
    id: "charts",
    num: 3,
    tagEn: "Charts",
    tagHi: "चार्ट प्रकार",
    titleEn: "Types of Price Charts & Candlestick Anatomy",
    titleHi: "चार्ट्स के प्रकार और कैंडल की बनावट",
    subtitleEn:
      "How raw price trades transform into visual charts that reveal market sentiment at a glance.",
    subtitleHi:
      "बाज़ार के हर पल के सौदे किस प्रकार चार्ट में बदलते हैं और हरे-लाल कैंडल्स की सही संरचना क्या होती है।",
    readTimeMin: 4,
    chartVisuals: [
      {
        kind: "line",
        titleEn: "1. Line Chart",
        titleHi: "1. लाइन चार्ट (Line Chart)",
        descEn:
          "Connects closing prices over time with a single clean line. Best for spotting broad multi-year trends without intraday noise.",
        descHi:
          "केवल बंद भाव (Closing Price) को जोड़कर एक सीधी रेखा बनाता है। लंबे समय की सामान्य दिशा देखने के लिए सरलतम चार्ट।",
      },
      {
        kind: "bar_ohlc",
        titleEn: "2. OHLC Bar Chart",
        titleHi: "2. ओएचएलसी बार चार्ट (Bar Chart)",
        descEn:
          "Shows Open (left tick), High (top), Low (bottom), and Close (right tick) for every interval in crisp vertical strokes.",
        descHi:
          "हर समय-अवधि के Open (बाएँ), High (ऊपर), Low (नीचे) और Close (दाएँ) चारों भाव एक खड़ी रेखा पर दिखाता है।",
      },
      {
        kind: "heikin_ashi",
        titleEn: "3. Heikin-Ashi Chart",
        titleHi: "3. हाइकिन-आशी चार्ट (Heikin-Ashi)",
        descEn:
          "Uses averaged open/close formulas to smooth choppy price swings so sustained uptrends and downtrends look cleaner.",
        descHi:
          "औसत गणना का उपयोग कर बाज़ार के छोटे झटकों को शांत करता है ताकि बड़ा ट्रेंड साफ़ दिखाई दे।",
      },
      {
        kind: "candlestick_anatomy",
        titleEn: "4. Japanese Candlestick (Standard Pro)",
        titleHi: "4. जापानी कैंडलस्टिक चार्ट (सबसे लोकप्रिय)",
        descEn:
          "Green Candle: Close > Open (buyers dominated). Red Candle: Close < Open (sellers dominated). Thin Wicks (Shadows) mark High & Low rejections.",
        descHi:
          "हरी कैंडल: भाव खुला नीचे और बंद ऊपर हुआ (खरीदार हावी)। लाल कैंडल: खुला ऊपर और बंद नीचे हुआ (बिकवाली हावी)। पतली बत्तियाँ (Wicks) ऊपरी व निचले दबाव को दिखाती हैं।",
      },
    ],
    blocks: [
      {
        headingEn: "Reading Timeframes Correctly (1m to 5Y)",
        headingHi: "टाइमफ्रेम का सही उपयोग (1 मिनट से 5 साल)",
        bodyEn:
          "Always match the timeframe to your goal: 1m–15m shows intraday order flow; Daily (1D–1Y) shows reliable swing structures; Weekly/5Y reveals multi-year accumulation or weakness.",
        bodyHi:
          "हमेशा अपने उद्देश्य के अनुसार टाइमफ्रेम चुनें: 1m–15m इंट्राडे उतार-चढ़ाव दिखाता है, डेली (1Y) स्विंग ट्रेंड दिखाता है, और वीकली/5Y लंबी अवधि की ताक़त बताता है।",
      },
    ],
    tryAction: {
      href: "/charts?symbol=NIFTY",
      labelEn: "Practice on Pro Charts Workspace",
      labelHi: "प्रो चार्ट्स पर अभ्यास करें",
    },
    quoteEn:
      "The biggest risk is not taking any risk to learn. In a rapidly changing world, failing to study and adapt is guaranteed to fall behind.",
    quoteHi:
      "सबसे बड़ा जोखिम है सीखने का साहस न करना। तेज़ी से बदलती दुनिया में खुद को अपडेट न रखना ही पीछे छूटने की सबसे बड़ी वजह बनता है।",
    quoteAuthorEn: "Mark Zuckerberg",
    quoteAuthorHi: "मार्क ज़ुकरबर्ग",
  },
  {
    id: "candlesticks",
    num: 4,
    tagEn: "Patterns",
    tagHi: "कैंडल कोश",
    titleEn: "Complete Candlestick Patterns Atlas (12 Key Setups)",
    titleHi: "कैंडलस्टिक पैटर्न्स का पूरा ज्ञानकोश (12 मुख्य सेटअप)",
    subtitleEn:
      "Learn every major single, double, and triple candlestick formation with diagrams, psychology, and confirmation rules.",
    subtitleHi:
      "हर प्रमुख सिंगल, डबल और ट्रिपल कैंडल पैटर्न को चित्र, बाज़ार मनोविज्ञान और कन्फर्मेशन नियम के साथ समझें।",
    readTimeMin: 6,
    blocks: [
      {
        headingEn: "Golden Rule of Candlestick Reading",
        headingHi: "कैंडलस्टिक पढ़ने का सुनहरा नियम",
        bodyEn:
          "A candlestick pattern alone is NEVER complete without context. Always check: (1) Where did it form (near Support or Resistance)? (2) Did Volume expand? (3) Did the next candle confirm direction?",
        bodyHi:
          "कोई भी कैंडल पैटर्न अकेले अधूरा होता है। हमेशा तीन बातें देखें: (1) वह सपोर्ट या प्रतिरोध के पास बना है या नहीं, (2) वॉल्यूम बढ़ा है या नहीं, और (3) अगली कैंडल ने उसकी पुष्टि की या नहीं।",
      },
    ],
    patternVisuals: [
      {
        kind: "hammer",
        nameEn: "Hammer",
        nameHi: "हैमर (हथौड़ा)",
        bias: "Bullish",
        meaningEn: "Small body at top with a long lower wick (2x+ body) after a fall — lower prices were rejected by buyers.",
        meaningHi: "गिरावट के बाद ऊपर छोटी बॉडी और नीचे लंबी बत्ती — निचले स्तर पर खरीदारों ने भाव संभाला।",
        confirmEn: "Forms near support; next candle closes above Hammer high.",
        confirmHi: "सपोर्ट के पास बने और अगली कैंडल इसके उच्च स्तर के ऊपर बंद हो।",
      },
      {
        kind: "inverted_hammer",
        nameEn: "Inverted Hammer",
        nameHi: "उल्टा हैमर (Inverted Hammer)",
        bias: "Bullish",
        meaningEn: "Small lower body with tall upper wick at the bottom of a downtrend — shows initial buying probes.",
        meaningHi: "मंदी के तल पर नीचे छोटी बॉडी और ऊपर लंबी बत्ती — शुरुआती खरीदारी प्रयास का संकेत।",
        confirmEn: "Requires strong green follow-through candle above body.",
        confirmHi: "अगली मज़बूत हरी कैंडल की पुष्टि ज़रूरी है।",
      },
      {
        kind: "shooting_star",
        nameEn: "Shooting Star",
        nameHi: "शूटिंग स्टार (टूटता तारा)",
        bias: "Bearish",
        meaningEn: "Small body near bottom with long upper shadow after an up-move — higher prices rejected by sellers.",
        meaningHi: "तेज़ी के बाद नीचे छोटी बॉडी और ऊपर लंबी बत्ती — ऊपरी स्तर पर मुनाफ़ावसूली/बिकवाली दबाव।",
        confirmEn: "Forms near resistance; next candle closes below body low.",
        confirmHi: "प्रतिरोध के पास बने और अगली कैंडल इसके नीचे बंद हो।",
      },
      {
        kind: "hanging_man",
        nameEn: "Hanging Man",
        nameHi: "हैंगिंग मैन",
        bias: "Bearish",
        meaningEn: "Looks like Hammer shape but forms at the top of a rally — signals early weakening demand.",
        meaningHi: "आकार हैमर जैसा पर रैली के शीर्ष पर बनता है — ऊपर थकान का शुरुआती संकेत।",
        confirmEn: "Wait for a red breakdown candle below the wick/body.",
        confirmHi: "अगली लाल कैंडल के नीचे बंद होने का इंतज़ार करें।",
      },
      {
        kind: "doji",
        nameEn: "Doji (Indecision)",
        nameHi: "दोजी (अनिर्णय / Doji)",
        bias: "Neutral",
        meaningEn: "Open and Close are almost identical — buyers and sellers finished in a tie. Signals pause or potential turn.",
        meaningHi: "खुलने और बंद होने का भाव लगभग समान — खरीदार और विक्रेता बराबर रहे। ठहराव का संकेत।",
        confirmEn: "Watch breakout above Doji high or below Doji low.",
        confirmHi: "दोजी के ऊपर या नीचे स्पष्ट ब्रेकआउट की प्रतीक्षा करें।",
      },
      {
        kind: "bullish_marubozu",
        nameEn: "Bullish Marubozu",
        nameHi: "बुलिश मारुबोज़ू",
        bias: "Bullish",
        meaningEn: "Full solid green candle with almost zero wicks — strong buyer control from open to close.",
        meaningHi: "बिना बत्तियों की पूरी ठोस हरी कैंडल — शुरुआत से अंत तक खरीदारों का पूरा नियंत्रण।",
        confirmEn: "Stronger when supported by above-average volume.",
        confirmHi: "तेज़ वॉल्यूम के साथ होने पर अधिक प्रभावी।",
      },
      {
        kind: "bullish_engulfing",
        nameEn: "Bullish Engulfing",
        nameHi: "बुलिश एंगल्फिंग",
        bias: "Bullish",
        meaningEn: "Large green candle completely engulfs the prior red candle's body after a dip — momentum shift upward.",
        meaningHi: "गिरावट के बाद एक बड़ी हरी कैंडल पिछली लाल कैंडल की बॉडी को पूरी तरह ढँक लेती है।",
        confirmEn: "Best near VWAP or key daily support.",
        confirmHi: "VWAP या प्रमुख सपोर्ट के पास अधिक विश्वसनीय।",
      },
      {
        kind: "bearish_engulfing",
        nameEn: "Bearish Engulfing",
        nameHi: "बियरिश एंगल्फिंग",
        bias: "Bearish",
        meaningEn: "Large red candle completely engulfs the previous green candle near highs — sellers take charge.",
        meaningHi: "ऊपरी स्तर पर बड़ी लाल कैंडल पिछली हरी कैंडल को पूरी तरह निगल लेती है — बिकवाली हावी।",
        confirmEn: "Confirm below VWAP / short-term EMA breakdown.",
        confirmHi: "VWAP या प्रमुख सपोर्ट टूटने पर पुष्टि होती है।",
      },
      {
        kind: "morning_star",
        nameEn: "Morning Star (3-Candle)",
        nameHi: "मॉर्निंग स्टार (3-कैंडल)",
        bias: "Bullish",
        meaningEn: "Red candle → small indecision star → strong green candle recovering deep into candle 1.",
        meaningHi: "लाल कैंडल → छोटी अनिर्णय कैंडल → मज़बूत हरी कैंडल जो बाज़ार को ऊपर लौटाती है।",
        confirmEn: "Classic multi-session bottoming study structure.",
        confirmHi: "मंदी के बाद सुधार की मज़बूत संरचना।",
      },
      {
        kind: "evening_star",
        nameEn: "Evening Star (3-Candle)",
        nameHi: "इवनिंग स्टार (3-कैंडल)",
        bias: "Bearish",
        meaningEn: "Green candle → small top pause → sharp red candle signaling upside momentum fading.",
        meaningHi: "हरी कैंडल → ऊपर छोटा ठहराव → तेज़ लाल कैंडल जो ऊपर कमज़ोरी दिखाती है।",
        confirmEn: "Respect invalidation above candle 2 high.",
        confirmHi: "दूसरी कैंडल के उच्च स्तर के ऊपर यह अमान्य हो जाता है।",
      },
      {
        kind: "three_white_soldiers",
        nameEn: "Three White Soldiers",
        nameHi: "थ्री व्हाइट सोल्जर्स",
        bias: "Bullish",
        meaningEn: "Three consecutive strong green candles closing progressively higher with small wicks — steady accumulation.",
        meaningHi: "लगातार तीन मज़बूत हरी कैंडल्स जो हर बार पिछले से ऊपर बंद होती हैं — क्रमिक मज़बूती।",
        confirmEn: "Watch RSI to avoid chasing overextended peaks.",
        confirmHi: "RSI अत्यधिक ऊपर (>75) न हो, इसका ध्यान रखें।",
      },
      {
        kind: "three_black_crows",
        nameEn: "Three Black Crows",
        nameHi: "थ्री ब्लैक क्रोज़",
        bias: "Bearish",
        meaningEn: "Three consecutive tall red candles closing near their lows — sustained downward pressure.",
        meaningHi: "लगातार तीन बड़ी लाल कैंडल्स जो निचले स्तर के पास बंद होती हैं — निरंतर दबाव।",
        confirmEn: "Observe nearest lower support zone for reaction.",
        confirmHi: "नीचे के मुख्य सपोर्ट स्तर की प्रतीक्षा करें।",
      },
    ],
    tryAction: {
      href: "/options?symbol=NIFTY",
      labelEn: "See Live Candlestick Scanner",
      labelHi: "लाइव कैंडलस्टिक स्कैनर देखें",
    },
    quoteEn:
      "Know what you own, and know why you own it. Charts show where emotion is moving; numbers show whether it is sustainable.",
    quoteHi:
      "यह जानें कि आप क्या रख रहे हैं और क्यों रख रहे हैं — चार्ट भावनाओं की दिशा दिखाते हैं और आंकड़े उसकी टिकाऊ क्षमता।",
    quoteAuthorEn: "Peter Lynch",
    quoteAuthorHi: "पीटर लिंच",
  },
  {
    id: "indicators",
    num: 5,
    tagEn: "Indicators",
    tagHi: "इंडिकेटर्स",
    titleEn: "Main Technical Indicators Explained Clearly",
    titleHi: "प्रमुख टेक्निकल इंडिकेटर्स की सरल व्याख्या",
    subtitleEn:
      "Every indicator built into Naradmuni.ai charts — what it calculates and how traders study them together.",
    subtitleHi:
      "Naradmuni.ai चार्ट में मौजूद हर प्रमुख इंडिकेटर — वे क्या मापते हैं और एक साथ कैसे पढ़े जाते हैं।",
    readTimeMin: 6,
    blocks: [
      {
        headingEn: "1. Trend & Dynamic Support Indicators",
        headingHi: "1. ट्रेंड और गतिशील सहारे वाले इंडिकेटर",
        pointsEn: [
          "Supertrend (10,3): Plots green trail below price during uptrends and red ceiling above price during downtrends — useful as an objective invalidation trail.",
          "VWAP (Volume Weighted Average Price): Institutional benchmark showing the day's volume-weighted fair price. Price above VWAP indicates intraday buyer strength.",
          "EMA 9 & EMA 21: Fast moving averages reacting swiftly to recent candles; EMA 9 crossing above EMA 21 flags short-term upward momentum.",
          "SMA 50 & SMA 200: Long-term health gauges used globally by funds; SMA 50 crossing above SMA 200 is widely known as a Golden Cross.",
        ],
        pointsHi: [
          "Supertrend (10,3): तेज़ी में भाव के नीचे हरी रेखा और मंदी में ऊपर लाल रेखा बनाता है — अमान्यकरण (Invalidation) तय करने में अत्यंत उपयोगी।",
          "VWAP: पूरे दिन के वॉल्यूम पर आधारित औसत उचित मूल्य। इसके ऊपर रहना दिन की मज़बूती दिखाता है।",
          "EMA 9 व EMA 21: हाल के कैंडल्स पर तेज़ी से प्रतिक्रिया देने वाले औसत; EMA 9 का 21 से ऊपर जाना अल्पकालिक सकारात्मक संकेत है।",
          "SMA 50 व SMA 200: लंबी अवधि के ट्रेंड सूचक (Golden Cross / Death Cross की पहचान के लिए)।",
        ],
        bodyEn: "Never load all 6 indicators blindly at once; pick 2 complementary tools (e.g., VWAP + EMA or Supertrend + RSI).",
        bodyHi: "एक साथ सभी इंडिकेटर भरने से बचें — हमेशा 2–3 पूरक इंडिकेटर (जैसे VWAP + RSI या Supertrend) चुनें।",
      },
      {
        headingEn: "2. Momentum & Volatility Tools",
        headingHi: "2. गति (Momentum) और उतार-चढ़ाव (Volatility)",
        pointsEn: [
          "RSI (14) — Relative Strength Index (0–100): Above 70 signals overheated/stretched zone; below 30 signals oversold zone; staying above 50–55 shows healthy strength.",
          "MACD (12,26,9): Tracks gap between two EMAs; expanding green histogram bars confirm strengthening momentum.",
          "Bollinger Bands (20,2): Two volatility envelopes around 20-SMA; very tight bands ('squeeze') often warn of sideways chop or an upcoming sharp move.",
          "Support & Resistance Levels: Historical price zones where buyers repeatedly stepped in (Support) or sellers halted rallies (Resistance).",
        ],
        pointsHi: [
          "RSI (14): 0 से 100 के पैमाने पर गति मापता है — 70 के ऊपर अत्यधिक गरम (Overbought) और 30 के नीचे अधिक गिरा हुआ (Oversold) क्षेत्र।",
          "MACD (12,26,9): दो औसत के अंतर से ट्रेंड की ताक़त व कमज़ोरी दिखाता है।",
          "Bollinger Bands: संकीर्ण होते बैंड धीमे दायरे (Squeeze) और आने वाले बड़े बदलाव की चेतावनी देते हैं।",
          "Support / Resistance: वे ऐतिहासिक स्तर जहाँ बार-बार खरीदारी (Support) या बिकवाली (Resistance) देखी गई हो।",
        ],
        bodyEn: "In Naradmuni Pro Charts, charts start clean with candlesticks only so you can click and apply any single indicator smoothly.",
        bodyHi: "Naradmuni के चार्ट पहले बिल्कुल साफ़ खुलते हैं — नीचे दिए किसी भी बटन पर क्लिक करके आप अपना पसंदीदा इंडिकेटर तुरंत जोड़ सकते हैं।",
      },
    ],
    tryAction: {
      href: "/charts?symbol=RELIANCE.NS",
      labelEn: "Apply Indicators on Live RELIANCE Chart",
      labelHi: "लाइव RELIANCE चार्ट पर इंडिकेटर आज़माएँ",
    },
    quoteEn:
      "The big money is not in the buying and selling, but in the waiting for clear confirmation.",
    quoteHi:
      "सच्ची सफलता जल्दबाज़ी में नहीं, बल्कि स्पष्ट पुष्टि आने तक शांत प्रतीक्षा करने में होती है।",
    quoteAuthorEn: "Charlie Munger",
    quoteAuthorHi: "चार्ली मंगर",
  },
  {
    id: "options",
    num: 6,
    tagEn: "Options ABC",
    tagHi: "ऑप्शंस की ABC",
    titleEn: "Options Trading Basics: Call, Put, Strike & Theta",
    titleHi: "ऑप्शन ट्रेडिंग की शुरुआत: कॉल, पुट, स्ट्राइक और थीटा",
    subtitleEn:
      "Clear educational foundation of Call (CE), Put (PE), why sideways markets hurt buyers, and how to read an Option Chain.",
    subtitleHi:
      "कॉल (CE), पुट (PE), स्ट्राइक प्राइस, ऑप्शन चेन और थीटा डीके (समय के नुकसान) की पूरी सरल समझ।",
    readTimeMin: 6,
    blocks: [
      {
        headingEn: "1. Call (CE) vs Put (PE) — Directional Mechanics",
        headingHi: "1. कॉल (CE) और पुट (PE) कैसे काम करते हैं?",
        pointsEn: [
          "Call Option (CE): Value generally increases when the underlying index/stock moves UP toward resistance, and drops if the market falls or stays flat.",
          "Put Option (PE): Value generally increases when the underlying index/stock moves DOWN toward support, and drops if the market rallies or stalls.",
          "Lot Size: Index/F&O contracts trade in fixed bundles (lots), multiplying both potential gain and risk per point.",
        ],
        pointsHi: [
          "कॉल ऑप्शन (CE): जब इंडेक्स या शेयर ऊपर बढ़ता है, तब कॉल का प्रीमियम बढ़ने की प्रवृत्ति रखता है।",
          "पुट ऑप्शन (PE): जब बाज़ार नीचे गिरता है, तब पुट का प्रीमियम बढ़ने की प्रवृत्ति रखता है।",
          "लॉट साइज (Lot Size): ऑप्शंस में सौदे निश्चित समूह (Lot) में होते हैं, इसलिए जोखिम और गति दोनों तेज़ होते हैं।",
        ],
        bodyEn: "Direction alone is NOT enough in options — speed of the move and remaining expiry time matter equally.",
        bodyHi: "ऑप्शंस में केवल सही दिशा काफ़ी नहीं होती — गति (Speed) और एक्सपायरी में बचा समय भी उतना ही महत्वपूर्ण है।",
      },
      {
        headingEn: "2. Strike Prices (ITM / ATM / OTM) & Theta Decay",
        headingHi: "2. स्ट्राइक प्राइस (ITM / ATM / OTM) और थीटा डीके",
        pointsEn: [
          "ATM (At The Money): Strike closest to current spot price — highest liquidity and balanced Delta.",
          "ITM (In The Money): Already carries real intrinsic value; loses less to time decay than far OTM strikes.",
          "OTM (Out of The Money): Pure time value — melts fastest toward zero on sideways or expiry days.",
          "Theta Risk (Time Decay): Every passing hour reduces an option's time value. That is why Naradmuni Mentor highlights 'Sideways / Theta Risk' zones so learners avoid choppy ranges.",
          "India VIX & PCR: India VIX tracks expected market volatility; Put-Call Ratio (PCR) compares open Put vs Call contracts.",
        ],
        pointsHi: [
          "ATM (At The Money): वर्तमान भाव के सबसे नज़दीक की स्ट्राइक — सर्वाधिक तरलता (Liquidity) वाली।",
          "ITM (In The Money): इसमें वास्तविक आंतरिक मूल्य होता है, इसलिए समय के साथ गिरावट अपेक्षाकृत कम होती है।",
          "OTM (Out of The Money): केवल समय मूल्य होता है; बाज़ार रुकने पर तेज़ी से शून्य की ओर घटता है।",
          "Theta Decay (थीटा जोखिम): हर बीतते घंटे के साथ ऑप्शन प्रीमियम घटता है। Naradmuni मेंटर फ़ीड इसीलिए Sideways बाज़ार में पहले ही चेतावनी देता है।",
          "India VIX व PCR: VIX बाज़ार के अनुमानित उतार-चढ़ाव को और PCR कॉल बनाम पुट के खुले अनुबंधों (OI) को दिखाता है।",
        ],
        bodyEn: "Study real option chains and live spot setups carefully on the Options Workbench before ever risking capital.",
        bodyHi: "असली पूँजी लगाने से पहले Options Workbench पर प्री-मार्केट, ऑप्शन चेन और मेंटर फ़ीड का गहराई से अध्ययन करें।",
      },
    ],
    tryAction: {
      href: "/options?symbol=NIFTY",
      labelEn: "Explore NIFTY Options Workbench",
      labelHi: "NIFTY ऑप्शन वर्कबेंच खोलें",
    },
    quoteEn:
      "Risk comes from not knowing what you are doing. Education turns uncertainty into measured discipline.",
    quoteHi:
      "जोखिम तब आता है जब आपको पता न हो कि आप क्या कर रहे हैं — सही शिक्षा अनिश्चितता को अनुशासन में बदल देती है।",
    quoteAuthorEn: "Warren Buffett",
    quoteAuthorHi: "वॉरेन बफ़ेट",
  },
  {
    id: "swing-vs-intraday",
    num: 7,
    tagEn: "Trading Styles",
    tagHi: "कार्यशैली",
    titleEn: "Intraday vs Swing Trading — Choosing Your Approach",
    titleHi: "इंट्राडे बनाम स्विंग ट्रेडिंग — सही शैली कैसे समझें",
    subtitleEn:
      "Compare timeframe pressure, screen time, brokerage impact, and capital discipline across pure stock market trading styles.",
    subtitleHi:
      "समय, स्क्रीन के सामने ध्यान, लागत और जोखिम के आधार पर इंट्राडे और स्विंग के बीच का स्पष्ट अंतर समझें।",
    readTimeMin: 4,
    blocks: [
      {
        headingEn: "1. Intraday Trading (Same-Day Closure)",
        headingHi: "1. इंट्राडे ट्रेडिंग (उसी दिन समाप्त)",
        bodyEn:
          "Positions are opened and closed strictly within market hours (9:15 AM – 3:30 PM IST) with zero overnight exposure.",
        bodyHi:
          "सौदे बाज़ार खुलने से बंद होने (9:15 AM – 3:30 PM) के बीच ही पूरे कर लिए जाते हैं; रात भर कोई जोखिम नहीं रहता।",
        pointsEn: [
          "Key Timeframes: 1m, 3m, 5m, 15m charts using VWAP, Supertrend, and opening breakout volume.",
          "Pros: Zero overnight global gap risk; rapid feedback.",
          "Challenges: High screen focus required, frequent brokerage/STT drag if overtraded, and quick emotional swings.",
        ],
        pointsHi: [
          "प्रमुख टाइमफ्रेम: 1m, 3m, 5m, 15m चार्ट (VWAP, Supertrend व वॉल्यूम के साथ)।",
          "फ़ायदा: रात भर के वैश्विक गैप-अप/गैप-डाउन जोखिम से बचाव।",
          "चुनौती: लगातार स्क्रीन पर ध्यान, बार-बार सौदों से ब्रोकरेज/टैक्स का असर और मानसिक दबाव।",
        ],
      },
      {
        headingEn: "2. Swing & Positional Equity Study (Days to Months)",
        headingHi: "2. स्विंग और पोजीशनल इक्विटी अध्ययन (दिनों से महीनों)",
        bodyEn:
          "Participants study multi-day or multi-week momentum swings along Daily charts backed by strong company fundamentals.",
        bodyHi:
          "दैनिक (Daily) चार्ट और मज़बूत फंडामेंटल के आधार पर कई दिनों या हफ़्तों तक की बड़ी चाल का अध्ययन किया जाता है।",
        pointsEn: [
          "Key Timeframes: 1H, 1D, 1W charts with SMA 50/200, RSI, and ROE/Debt health checks.",
          "Pros: Ideal for students & working professionals; calmer decisions without second-by-second stress.",
          "Challenges: Must account for overnight earnings or global news gaps via strict position sizing.",
        ],
        pointsHi: [
          "प्रमुख टाइमफ्रेम: 1H, 1D, 1W चार्ट (SMA 50/200, RSI और ROE/कर्ज़ जाँच के साथ)।",
          "फ़ायदा: नौकरीपेशा और छात्रों के लिए शांत व बेहतर; हर मिनट स्क्रीन देखने की ज़रूरत नहीं।",
          "चुनौती: रात भर आने वाले नतीजों या खबरों का प्रभाव झेलने के लिए सीमित पूँजी अनुपात ज़रूरी है।",
        ],
      },
    ],
    tryAction: {
      href: "/compare?a=TCS.NS&b=INFY.NS",
      labelEn: "Compare Leading Swing Stocks",
      labelHi: "प्रमुख शेयरों की तुलना करें",
    },
    quoteEn:
      "The stock market is a device for transferring money from the impatient to the patient.",
    quoteHi:
      "शेयर बाज़ार एक ऐसा माध्यम है जो अधीर लोगों का धन धैर्यवान लोगों तक पहुँचाता है।",
    quoteAuthorEn: "Warren Buffett",
    quoteAuthorHi: "वॉरेन बफ़ेट",
  },
  {
    id: "risk-motivation",
    num: 8,
    tagEn: "Risk & Mindset",
    tagHi: "जोखिम व प्रेरणा",
    titleEn: "Market Risk Rules, Discipline & Investor Mindset",
    titleHi: "बाज़ार जोखिम, अनुशासन और सफल सोच की किताब",
    subtitleEn:
      "Capital protection comes before profit. Master risk control, emotional calm, and steady motivation for the long journey.",
    subtitleHi:
      "लाभ से पहले पूँजी की रक्षा ज़रूरी है — जोखिम नियंत्रण, भावनात्मक संतुलन और निरंतर सीखने की प्रेरणा।",
    readTimeMin: 5,
    blocks: [
      {
        headingEn: "1. Non-Negotiable Risk Rules (SEBI & Capital Safety)",
        headingHi: "1. पूँजी सुरक्षा के 4 अटल नियम",
        bodyEn:
          "Every trader or investor — beginner or experienced — faces real market uncertainty. Follow these discipline rules religiously:",
        bodyHi:
          "बाज़ार में हर निवेशक अनिश्चितता का सामना करता है। अपनी मेहनत की पूँजी बचाने के लिए इन 4 नियमों का पालन करें:",
        pointsEn: [
          "Never risk emergency or borrowed money in equity or F&O.",
          "Always define your Invalidation Level BEFORE looking at potential upside — accept small planned exits calmly.",
          "Ignore Telegram/WhatsApp 'sure-shot' tips. Anyone promising guaranteed stock returns is misleading you.",
          "Never put all capital into one single stock or one single expiry contract.",
        ],
        pointsHi: [
          "कभी भी उधार लिए पैसे या आपातकालीन बचत को शेयर/ऑप्शंस में न लगाएँ।",
          "किसी भी अध्ययन से पहले हमेशा अपना अमान्यकरण स्तर (Invalidation / Stop) तय रखें।",
          "टेलीग्राम या व्हाट्सएप के 'गारंटीड टिप्स' से दूर रहें — बाज़ार में कोई भी रिटर्न निश्चित नहीं होता।",
          "सारी पूँजी एक ही शेयर या एक ही कॉन्ट्रैक्ट में कभी न झोंकें।",
        ],
      },
      {
        headingEn: "2. Staying Motivated When Learning Takes Time",
        headingHi: "2. सीखने की यात्रा में आत्मविश्वास और धैर्य बनाए रखें",
        bodyEn:
          "Every respected investor started knowing zero terms. Treat your first months as tuition in market education — review your wins, journal every mistake without ego, keep position sizes tiny while learning, and trust steady daily compounding of skill.",
        bodyHi:
          "दुनिया के हर सफल निवेशक ने भी शून्य से ही शुरुआत की थी। शुरुआती महीनों को सीखने की पाठशाला मानें — अपनी गलतियों से बिना अहंकार सीखेँ, छोटे अनुभवों के साथ अभ्यास करें, और प्रतिदिन अपने ज्ञान को निखारें। जो लगातार सीखता है, वही बाज़ार में लंबे समय तक टिकता है।",
      },
    ],
    tryAction: {
      href: "/search",
      labelEn: "Start Researching with Calm Clarity",
      labelHi: "शांत मन से शेयर रिसर्च शुरू करें",
    },
    quoteEn:
      "Arise, awake, and stop not until the goal is reached. Consistency and fearless clarity conquer every steep climb.",
    quoteHi:
      "उठो, जागो और तब तक मत रुको जब तक लक्ष्य प्राप्त न हो जाए। निरंतर प्रयास और निडर स्पष्टता हर कठिन राह आसान बनाती है।",
    quoteAuthorEn: "Swami Vivekananda",
    quoteAuthorHi: "स्वामी विवेकानंद",
  },
];
