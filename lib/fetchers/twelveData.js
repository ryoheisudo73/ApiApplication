// Twelve Data REST API（フォールバック用）
// 無料枠：8リクエスト/分・800リクエスト/日 → Yahoo 失敗時のみ使用
import { fetchWithTimeout, normalizeBars } from "./common.js";

export async function fetchTwelveData(symbol, count, apiKey) {
  if (!apiKey) throw new Error("TWELVE_DATA_API_KEY 未設定");
  const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=1day&outputsize=${count}&apikey=${encodeURIComponent(apiKey)}`;
  const json = await (await fetchWithTimeout(url)).json();
  if (json.status === "error" || !Array.isArray(json.values)) {
    throw new Error(`Twelve Data: ${json.message || "データなし"}`);
  }
  const bars = json.values.map((v) => ({
    time: v.datetime.slice(0, 10),
    open: parseFloat(v.open),
    high: parseFloat(v.high),
    low: parseFloat(v.low),
    close: parseFloat(v.close),
  }));
  return normalizeBars(bars, count);
}
