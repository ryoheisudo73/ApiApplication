// Yahoo Finance（chart API）による日足OHLC取得 ― プライマリ取得源
import { fetchWithTimeout, normalizeBars } from "./common.js";

export async function fetchYahoo(symbol, count, { isYield = false } = {}) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=2y&interval=1d&includePrePost=false`;
  const json = await (await fetchWithTimeout(url)).json();
  const result = json?.chart?.result?.[0];
  if (!result) throw new Error(json?.chart?.error?.description || "Yahoo Finance: データなし");

  const offset = result.meta?.gmtoffset ?? 0; // 取引所タイムゾーンの日付で日足を区切る
  const q = result.indicators?.quote?.[0] || {};
  const ts = result.timestamp || [];
  let bars = ts.map((t, i) => ({
    time: new Date((t + offset) * 1000).toISOString().slice(0, 10),
    open: q.open?.[i],
    high: q.high?.[i],
    low: q.low?.[i],
    close: q.close?.[i],
  }));

  // ^TNX は過去に「利回り×10」表記だったため、20を超える値は÷10で正規化
  if (isYield) {
    const fix = (v) => (Number.isFinite(v) && v > 20 ? v / 10 : v);
    bars = bars.map((b) => ({ ...b, open: fix(b.open), high: fix(b.high), low: fix(b.low), close: fix(b.close) }));
  }
  return normalizeBars(bars, count);
}
