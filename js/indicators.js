// =============================================================
// テクニカル指標の計算（サーバー・ブラウザ共通 / 依存ライブラリなし）
// 戻り値の配列は入力と同じ長さ。計算できない位置は null。
// =============================================================

/** 単純移動平均 */
export function sma(values, period) {
  const out = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/** 指数移動平均（最初の値は SMA で初期化）。null を含む配列にも対応 */
export function ema(values, period) {
  const out = new Array(values.length).fill(null);
  const k = 2 / (period + 1);
  let prev = null;
  let seed = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v === null || v === undefined) continue;
    if (prev === null) {
      seed.push(v);
      if (seed.length === period) {
        prev = seed.reduce((a, b) => a + b, 0) / period;
        out[i] = prev;
      }
    } else {
      prev = v * k + prev * (1 - k);
      out[i] = prev;
    }
  }
  return out;
}

/** RSI（Wilder 平滑化） */
export function rsi(closes, period = 14) {
  const out = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) gain += d;
    else loss -= d;
  }
  gain /= period;
  loss /= period;
  const calc = () => (loss === 0 ? 100 : 100 - 100 / (1 + gain / loss));
  out[period] = calc();
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = calc();
  }
  return out;
}

/** MACD(12, 26, 9)：シグナルは MACD の EMA */
export function macd(closes, fast = 12, slow = 26, signal = 9) {
  const ef = ema(closes, fast);
  const es = ema(closes, slow);
  const line = closes.map((_, i) => (ef[i] !== null && es[i] !== null ? ef[i] - es[i] : null));
  const sig = ema(line, signal);
  const hist = line.map((v, i) => (v !== null && sig[i] !== null ? v - sig[i] : null));
  return { macd: line, signal: sig, hist };
}

function midpoint(highs, lows, period, i) {
  if (i < period - 1) return null;
  let hi = -Infinity;
  let lo = Infinity;
  for (let j = i - period + 1; j <= i; j++) {
    if (highs[j] > hi) hi = highs[j];
    if (lows[j] < lo) lo = lows[j];
  }
  return (hi + lo) / 2;
}

/**
 * 一目均衡表(9, 26, 52, 26)
 *  spanA / spanB は「計算した日」の値（チャート上は displacement 本先に描く）
 *  cloudTop / cloudBottom は「その日に見えている雲」（displacement 本前に計算した値）
 */
export function ichimoku(highs, lows, closes, { conv = 9, base = 26, spanB: spanBPeriod = 52, displacement = 26 } = {}) {
  const n = closes.length;
  const tenkan = [], kijun = [], spanA = [], spanB = [], cloudTop = [], cloudBottom = [];
  for (let i = 0; i < n; i++) {
    tenkan[i] = midpoint(highs, lows, conv, i);
    kijun[i] = midpoint(highs, lows, base, i);
    spanA[i] = tenkan[i] !== null && kijun[i] !== null ? (tenkan[i] + kijun[i]) / 2 : null;
    spanB[i] = midpoint(highs, lows, spanBPeriod, i);
  }
  for (let i = 0; i < n; i++) {
    const j = i - displacement;
    const a = j >= 0 ? spanA[j] : null;
    const b = j >= 0 ? spanB[j] : null;
    cloudTop[i] = a !== null && b !== null ? Math.max(a, b) : null;
    cloudBottom[i] = a !== null && b !== null ? Math.min(a, b) : null;
  }
  return { tenkan, kijun, spanA, spanB, cloudTop, cloudBottom, displacement };
}

/** a が b を上抜け(+1) / 下抜け(-1) した位置の一覧 */
export function crosses(a, b) {
  const out = [];
  for (let i = 1; i < a.length; i++) {
    if ([a[i], b[i], a[i - 1], b[i - 1]].some((v) => v === null || v === undefined)) continue;
    if (a[i - 1] <= b[i - 1] && a[i] > b[i]) out.push({ index: i, dir: 1 });
    else if (a[i - 1] >= b[i - 1] && a[i] < b[i]) out.push({ index: i, dir: -1 });
  }
  return out;
}
