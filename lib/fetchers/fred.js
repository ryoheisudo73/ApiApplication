// FRED API（国債利回りのフォールバック用）
import { fetchWithTimeout, normalizeBars } from "./common.js";

export async function fetchFred(seriesId, count, apiKey) {
  if (!apiKey) throw new Error("FRED_API_KEY 未設定");
  const url = `https://api.stlouisfed.org/fred/series/observations?series_id=${encodeURIComponent(seriesId)}&api_key=${encodeURIComponent(apiKey)}&file_type=json&sort_order=desc&limit=${count}`;
  const json = await (await fetchWithTimeout(url)).json();
  if (!Array.isArray(json.observations)) throw new Error(`FRED: ${json.error_message || "データなし"}`);
  const bars = json.observations.map((o) => ({ time: o.date, close: parseFloat(o.value) })); // 欠損値 "." は除外される
  return normalizeBars(bars, count);
}
