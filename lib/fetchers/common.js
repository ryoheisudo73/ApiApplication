// 取得系の共通処理
const TIMEOUT_MS = 15000;

export async function fetchWithTimeout(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { "User-Agent": "Mozilla/5.0 (Macintosh; market-signal-monitor)", ...(options.headers || {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.split("?")[0]}`);
  return res;
}

/** 日付で並べ替え・重複除去（同日は後勝ち）し、直近 count 本に揃える */
export function normalizeBars(bars, count) {
  const byDate = new Map();
  for (const b of bars) {
    if (!b || !b.time || !Number.isFinite(b.close)) continue;
    const close = b.close;
    const open = Number.isFinite(b.open) ? b.open : close;
    const high = Number.isFinite(b.high) ? Math.max(b.high, open, close) : Math.max(open, close);
    const low = Number.isFinite(b.low) ? Math.min(b.low, open, close) : Math.min(open, close);
    byDate.set(b.time, { time: b.time, open, high, low, close });
  }
  const sorted = [...byDate.values()].sort((a, b) => (a.time < b.time ? -1 : 1));
  if (sorted.length < 60) throw new Error(`データ本数が不足しています（${sorted.length}本）`);
  return sorted.slice(-count);
}
