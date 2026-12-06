// 1銘柄の日足取得（プライマリ → フォールバックの順に試す）
// server.js とスナップショット作成スクリプトの共通処理
import { BAR_COUNT } from "./symbols.js";
import { fetchYahoo } from "./fetchers/yahoo.js";
import { fetchMofJgb10y } from "./fetchers/mofJgb.js";
import { fetchTwelveData } from "./fetchers/twelveData.js";
import { fetchFred } from "./fetchers/fred.js";

function sourcesFor(asset) {
  const { TWELVE_DATA_API_KEY: twelveKey, FRED_API_KEY: fredKey } = process.env;
  const list = [];
  if (asset.mof) list.push({ name: "財務省CSV", run: () => fetchMofJgb10y(BAR_COUNT) });
  if (asset.yahoo) list.push({ name: "Yahoo Finance", run: () => fetchYahoo(asset.yahoo, BAR_COUNT, { isYield: asset.isYield }) });
  if (asset.twelve && twelveKey) list.push({ name: "Twelve Data", run: () => fetchTwelveData(asset.twelve, BAR_COUNT, twelveKey) });
  if (asset.fred && fredKey) list.push({ name: "FRED", run: () => fetchFred(asset.fred, BAR_COUNT, fredKey) });
  return list;
}

export async function fetchAsset(asset) {
  const errors = [];
  for (const src of sourcesFor(asset)) {
    try {
      const bars = await src.run();
      return { source: src.name, bars, fetchedAt: Date.now() };
    } catch (err) {
      errors.push(`${src.name}: ${err.message}`);
    }
  }
  throw new Error(errors.join(" / ") || "取得元がありません");
}

/** 画面に返す銘柄の基本情報 */
export const assetMeta = (a) => ({
  id: a.id,
  name: a.name,
  ticker: a.ticker,
  market: a.market,
  isYield: !!a.isYield,
  unit: a.unit || "",
  lineOnly: !!a.lineOnly,
});
