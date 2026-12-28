"""Admin Learn Mode — extends existing `LEARN_GUIDE` with glossary & news categories."""

from __future__ import annotations

from app.terminal.intelligence.learn_content import LEARN_GUIDE

NEWS_TYPE_GUIDE: list[dict[str, str]] = [
    {"key": "New Order/Contract", "title": "New Order / Contract", "meaning": "Company won a fresh order. Stronger when order value is large vs annual revenue.", "bias": "Usually supportive"},
    {"key": "Results/Profit", "title": "Quarterly Results / Profit", "meaning": "Revenue, margin, and net profit vs expectations. Look for surprises and guidance.", "bias": "Mixed (check beat/miss)"},
    {"key": "Dividend/Bonus/Split", "title": "Dividend / Bonus / Split", "meaning": "Shareholder payout or share count split. Bonus/split improves liquidity, not value.", "bias": "Mildly supportive"},
    {"key": "Merger/Acquisition", "title": "Merger / Acquisition", "meaning": "Buying another business. Watch valuation paid and debt added.", "bias": "Context dependent"},
    {"key": "Rating/Target", "title": "Brokerage Rating / Target", "meaning": "Institutional coverage change. Can trigger short-term momentum.", "bias": "Depends on upgrade/cut"},
    {"key": "Promoter/Bulk Deal", "title": "Promoter / Bulk Deal", "meaning": "Large insider or institutional stake movement. Rising promoter stake is often reassuring.", "bias": "Watch buyer vs seller"},
    {"key": "Regulatory/Negative", "title": "Regulatory / Negative Risk", "meaning": "SEBI action, fraud, default, or auditor resignation. High risk — automatically excluded from BUY candidates.", "bias": "Warning / Downside risk"},
]

ADMIN_GLOSSARY: list[dict[str, str]] = [
    {"term": "R:R (Risk:Reward)", "en": "Expected profit distance divided by stop-loss distance. 2.0 means target is 2× your risk.", "hi": "अपेक्षित मुनाफ़ा ÷ स्टॉप-लॉस दूरी। 2.0 का मतलब टारगेट रिस्क का दोगुना है।", "hinglish": "Target profit aur stop-loss ka ratio. 2.0 ka matlab risk se double reward."},
    {"term": "ATR (Average True Range)", "en": "Average daily price movement over 14 days. Used to set realistic stop-losses.", "hi": "पिछले 14 दिनों की औसत रोज़ाना चाल। इससे सुरक्षित स्टॉप-लॉस तय होता है।", "hinglish": "Last 14 days ka average daily move — realistic SL nikalne ke liye."},
    {"term": "ATM Strike (CE/PE)", "en": "Option strike closest to current spot price. CE leans up; PE leans down.", "hi": "वर्तमान प्राइस के सबसे पास का स्ट्राइक। CE = तेज़ी, PE = मंदी।", "hinglish": "Spot price ke sabse paas wala strike. CE = Call (up bias), PE = Put (down bias)."},
    {"term": "Expectancy", "en": "Average % return expected per trade from your real win rate and avg win/loss.", "hi": "आपकी विन रेट और औसत लाभ/हानि से प्रति ट्रेड औसत परिणाम।", "hinglish": "Win rate aur avg win/loss ke hisaab se per trade average expected return."},
    {"term": "Gap Risk", "en": "When a share opens more than 2% away from its planned entry zone.", "hi": "जब शेयर प्लान की गई एंट्री रेंज से 2% से ज़्यादा दूर खुले।", "hinglish": "Jab stock apni entry zone se 2% zyada upar/neeche open ho."},
]


def get_learn_bundle() -> dict:
    return {
        "indicators_and_patterns": LEARN_GUIDE,
        "news_types": NEWS_TYPE_GUIDE,
        "glossary": ADMIN_GLOSSARY,
    }
