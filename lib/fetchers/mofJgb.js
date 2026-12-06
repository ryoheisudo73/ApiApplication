// 財務省「国債金利情報」公式CSV（Shift-JIS）から日本国債10年利回りを取得
import { fetchWithTimeout, normalizeBars } from "./common.js";

const CURRENT_URL = "https://www.mof.go.jp/jgbs/reference/interest_rate/jgbcm.csv";          // 当月分
const HISTORY_URL = "https://www.mof.go.jp/jgbs/reference/interest_rate/data/jgbcm_all.csv"; // 前月末までの全期間

const ERA_BASE = { M: 1867, T: 1911, S: 1925, H: 1988, R: 2018 };

/** 和暦 "R8.12.1" → "2026-12-01" */
function parseJpDate(s) {
  const m = /^([MTSHR])(\d+)\.(\d+)\.(\d+)$/.exec(s.trim());
  if (!m) return null;
  const y = ERA_BASE[m[1]] + Number(m[2]);
  return `${y}-${m[3].padStart(2, "0")}-${m[4].padStart(2, "0")}`;
}

async function fetchCsv(url) {
  const buf = await (await fetchWithTimeout(url)).arrayBuffer();
  const text = new TextDecoder("shift_jis").decode(buf);
  const lines = text.split(/\r?\n/).map((l) => l.split(","));
  const header = lines.find((cols) => cols[0] === "基準日");
  const col = header ? header.indexOf("10年") : -1;
  if (col === -1) throw new Error("財務省CSV: 10年列が見つかりません");

  const bars = [];
  for (const cols of lines) {
    const time = parseJpDate(cols[0] || "");
    const v = parseFloat(cols[col]);
    if (time && Number.isFinite(v)) bars.push({ time, close: v });
  }
  return bars;
}

export async function fetchMofJgb10y(count) {
  const [history, current] = await Promise.allSettled([fetchCsv(HISTORY_URL), fetchCsv(CURRENT_URL)]);
  if (history.status === "rejected" && current.status === "rejected") throw history.reason;
  const bars = [
    ...(history.status === "fulfilled" ? history.value : []),
    ...(current.status === "fulfilled" ? current.value : []),
  ];
  return normalizeBars(bars, count);
}
