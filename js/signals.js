// =============================================================
// シグナル判定と総合スコア（仕様書 3章 / サーバー・ブラウザ共通）
// 各指標のスコア：強い上昇 +2 / 上昇 +1 / 中立 0 / 下落 -1 / 強い下落 -2
// =============================================================
import { sma, rsi, macd, ichimoku, crosses } from "./indicators.js";

export const MA_PRESETS = {
  "5-25": { short: 5, long: 25 },
  "25-75": { short: 25, long: 75 },
  "50-200": { short: 50, long: 200 },
};
export const DEFAULT_MA = "25-75";
const RECENT_DAYS = 3; // 「直近3営業日以内」のクロスを新着扱い

const daysAgoText = (d) => (d === 0 ? "本日" : `${d}日前`);

/** 直近 RECENT_DAYS 以内で最後に起きたクロス */
function recentCross(list, n) {
  const last = list[list.length - 1];
  if (!last) return null;
  const daysAgo = n - 1 - last.index;
  return daysAgo < RECENT_DAYS ? { ...last, daysAgo } : null;
}

export function evalIchimoku(bars) {
  const closes = bars.map((b) => b.close);
  const ich = ichimoku(bars.map((b) => b.high), bars.map((b) => b.low), closes);
  const i = closes.length - 1;
  const c = closes[i];
  const { tenkan, kijun, cloudTop, cloudBottom } = ich;
  if ([tenkan[i], kijun[i], cloudTop[i]].includes(null) || i < 26) {
    return { score: 0, label: "データ不足" };
  }

  const chikouUp = c > closes[i - 26];
  if (tenkan[i] > kijun[i] && chikouUp && c > cloudTop[i]) return { score: 2, label: "三役好転", strong: true };
  if (tenkan[i] < kijun[i] && !chikouUp && c < cloudBottom[i]) return { score: -2, label: "三役逆転", strong: true };

  // 雲のブレイク（直近3営業日以内）
  for (let k = i; k > i - RECENT_DAYS && k > 0; k--) {
    if (cloudTop[k - 1] === null) break;
    if (closes[k - 1] <= cloudTop[k - 1] && closes[k] > cloudTop[k] && c > cloudTop[i]) {
      return { score: 1, label: `雲上抜け（${daysAgoText(i - k)}）`, fresh: true };
    }
    if (closes[k - 1] >= cloudBottom[k - 1] && closes[k] < cloudBottom[k] && c < cloudBottom[i]) {
      return { score: -1, label: `雲下抜け（${daysAgoText(i - k)}）`, fresh: true };
    }
  }
  if (c > cloudTop[i]) return { score: 1, label: "雲上" };
  if (c < cloudBottom[i]) return { score: -1, label: "雲下" };
  return { score: 0, label: "雲中" };
}

export function evalRsi(bars) {
  const r = rsi(bars.map((b) => b.close), 14);
  const i = r.length - 1;
  const v = r[i];
  if (v === null) return { score: 0, label: "データ不足" };
  const head = `RSI ${v.toFixed(1)}`;
  for (let k = i; k > i - RECENT_DAYS && k > 0; k--) {
    if (r[k - 1] === null) break;
    if (r[k - 1] <= 30 && r[k] > 30) return { score: 1, label: `${head} [反発兆候]`, value: v, fresh: true };
    if (r[k - 1] >= 70 && r[k] < 70) return { score: -1, label: `${head} [反落兆候]`, value: v, fresh: true };
  }
  if (v < 30) return { score: 1, label: `${head} [売られすぎ]`, value: v };
  if (v > 70) return { score: -1, label: `${head} [買われすぎ]`, value: v };
  return { score: 0, label: `${head} [中立]`, value: v };
}

export function evalMacd(bars) {
  const m = macd(bars.map((b) => b.close));
  const n = m.macd.length;
  const i = n - 1;
  if (m.signal[i] === null) return { score: 0, label: "データ不足" };
  const cross = recentCross(crosses(m.macd, m.signal), n);
  if (cross) {
    const v = m.macd[cross.index];
    if (cross.dir > 0) {
      return v < 0
        ? { score: 2, label: `GC発生（${daysAgoText(cross.daysAgo)}）・ゼロ下`, strong: true, fresh: true }
        : { score: 1, label: `GC発生（${daysAgoText(cross.daysAgo)}）`, fresh: true };
    }
    return v > 0
      ? { score: -2, label: `DC発生（${daysAgoText(cross.daysAgo)}）・ゼロ上`, strong: true, fresh: true }
      : { score: -1, label: `DC発生（${daysAgoText(cross.daysAgo)}）`, fresh: true };
  }
  return m.macd[i] > m.signal[i] ? { score: 1, label: "強気継続" } : { score: -1, label: "弱気継続" };
}

export function evalMa(bars, maKey = DEFAULT_MA) {
  const { short, long } = MA_PRESETS[maKey] || MA_PRESETS[DEFAULT_MA];
  const closes = bars.map((b) => b.close);
  const s = sma(closes, short);
  const l = sma(closes, long);
  const n = closes.length;
  const i = n - 1;
  const tag = `${short}/${long}`;
  if (s[i] === null || l[i] === null) return { score: 0, label: `${tag} データ不足` };
  const cross = recentCross(crosses(s, l), n);
  if (cross) {
    return cross.dir > 0
      ? { score: 2, label: `${tag} GC発生（${daysAgoText(cross.daysAgo)}）`, strong: true, fresh: true }
      : { score: -2, label: `${tag} DC発生（${daysAgoText(cross.daysAgo)}）`, strong: true, fresh: true };
  }
  return s[i] > l[i] ? { score: 1, label: `${tag} 上昇トレンド` } : { score: -1, label: `${tag} 下降トレンド` };
}

export function levelOf(total) {
  if (total >= 4) return { key: "strong-bull", label: "強い上昇シグナル", en: "Strong Bullish" };
  if (total >= 1) return { key: "bull", label: "上昇優位", en: "Bullish" };
  if (total === 0) return { key: "neutral", label: "中立・保ち合い", en: "Neutral" };
  if (total >= -3) return { key: "bear", label: "下落優位", en: "Bearish" };
  return { key: "strong-bear", label: "強い下落シグナル", en: "Strong Bearish" };
}

/** 1銘柄分のシグナル一式 */
export function evaluate(bars, maKey = DEFAULT_MA) {
  const indicators = {
    ichimoku: evalIchimoku(bars),
    rsi: evalRsi(bars),
    macd: evalMacd(bars),
    ma: evalMa(bars, maKey),
  };
  const total = Object.values(indicators).reduce((s, x) => s + x.score, 0);
  const last = bars[bars.length - 1];
  const prev = bars[bars.length - 2];
  return {
    indicators,
    total,
    level: levelOf(total),
    last: last.close,
    lastDate: last.time,
    changePct: prev ? ((last.close - prev.close) / prev.close) * 100 : null,
    changeAbs: prev ? last.close - prev.close : null,
    spark: bars.slice(-30).map((b) => b.close),
  };
}
