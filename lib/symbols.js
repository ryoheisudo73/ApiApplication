// 監視対象9銘柄と取得元の定義（仕様書 2章）
export const ASSETS = [
  { id: "n225",  name: "日経平均株価",       ticker: "^N225",   yahoo: "^N225",   twelve: "N225",     market: "tokyo" },
  { id: "topix", name: "TOPIX（1306.T）",    ticker: "1306.T",  yahoo: "1306.T",  twelve: "1306",     market: "tokyo" },
  { id: "spx",   name: "S&P 500",            ticker: "^GSPC",   yahoo: "^GSPC",   twelve: "SPX",      market: "ny" },
  { id: "us10y", name: "米国債10年利回り",   ticker: "^TNX",    yahoo: "^TNX",    fred: "DGS10",      market: "ny",    isYield: true, unit: "%" },
  { id: "jp10y", name: "日本国債10年利回り", ticker: "JGB10Y",  mof: true,        fred: "IRLTLT01JPM156N", market: "tokyo", isYield: true, unit: "%", lineOnly: true },
  { id: "wti",   name: "WTI原油",            ticker: "CL=F",    yahoo: "CL=F",    twelve: "WTI/USD",  market: "ny" },
  { id: "btc",   name: "Bitcoin",            ticker: "BTC-USD", yahoo: "BTC-USD", twelve: "BTC/USD",  market: "24h" },
  { id: "usdjpy",name: "USD/JPY",            ticker: "JPY=X",   yahoo: "JPY=X",   twelve: "USD/JPY",  market: "fx" },
  { id: "gold",  name: "金（Gold）",         ticker: "GC=F",    yahoo: "GC=F",    twelve: "XAU/USD",  market: "ny" },
];

// 移動平均（200日）と一目均衡表（52日＋先行26日）の収束に必要な本数
export const BAR_COUNT = 300;
