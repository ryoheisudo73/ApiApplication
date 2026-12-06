// =============================================================
// マルチアセット・テクニカルシグナル監視アプリ ― ローカルサーバー
//  - index.html / css/ / js/ / snapshot/ を配信（それ以外のファイルは配信しない）
//  - GET /api/signals ：9銘柄のデータ取得・キャッシュ制御・シグナル計算
//    （ブラウザから直接呼べない Yahoo / 財務省CSV の CORS 回避と APIキー保護のため）
// 依存パッケージなし（Node.js v20 以降）
// =============================================================
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import { join, normalize, extname, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { loadEnv } from "./lib/env.js";
import { ASSETS } from "./lib/symbols.js";
import { fetchAsset, assetMeta } from "./lib/market.js";
import { evaluate, MA_PRESETS, DEFAULT_MA } from "./js/signals.js";

const ROOT = dirname(fileURLToPath(import.meta.url));
loadEnv(join(ROOT, ".env"));
loadEnv(join(ROOT, ".env.local"));

const PORT = Number(process.env.PORT) || 3000;
const TTL_MS = (Number(process.env.CACHE_TTL_MINUTES) || 15) * 60 * 1000;
const CACHE_FILE = join(ROOT, "data", "cache.json");
// ブラウザに配信してよいもの（.env や server.js などは配信しない）
const PUBLIC_FILES = ["index.html"];
const PUBLIC_DIRS = ["css", "js", "snapshot"];

// ---------------------------------------------------------------
// ローカルキャッシュ（data/cache.json）
// ---------------------------------------------------------------
let cache = { assets: {} };
try {
  cache = JSON.parse(await readFile(CACHE_FILE, "utf8"));
} catch {
  /* 初回起動時はキャッシュなし */
}

async function saveCache() {
  await mkdir(dirname(CACHE_FILE), { recursive: true });
  await writeFile(CACHE_FILE, JSON.stringify(cache));
}

// 同時に複数のリロードが来ても外部APIへの取得は1回にまとめる
let inflight = null;

async function refreshAssets(force) {
  const now = Date.now();
  const targets = ASSETS.filter((a) => force || !cache.assets[a.id] || now - cache.assets[a.id].fetchedAt > TTL_MS);
  if (!targets.length) return { fetched: 0, errors: {} };

  // 9銘柄を並列取得。1銘柄が失敗しても他の銘柄・既存キャッシュの表示は止めない
  const results = await Promise.allSettled(targets.map(fetchAsset));
  const errors = {};
  results.forEach((r, i) => {
    const id = targets[i].id;
    if (r.status === "fulfilled") cache.assets[id] = r.value;
    else errors[id] = r.reason.message;
  });
  cache.savedAt = Date.now();
  await saveCache().catch((e) => console.error("キャッシュ保存失敗:", e.message));
  return { fetched: targets.length, errors };
}

async function handleSignals(url) {
  const force = url.searchParams.get("refresh") === "1";
  const ma = MA_PRESETS[url.searchParams.get("ma")] ? url.searchParams.get("ma") : DEFAULT_MA;

  inflight ??= refreshAssets(force).finally(() => (inflight = null));
  const { fetched, errors } = await inflight;

  const assets = ASSETS.map((a) => {
    const meta = assetMeta(a);
    const c = cache.assets[a.id];
    if (!c) return { ...meta, error: errors[a.id] || "データがありません" };
    return {
      ...meta,
      source: c.source,
      fetchedAt: c.fetchedAt,
      stale: !!errors[a.id], // 最新取得に失敗し、前回キャッシュを表示中
      error: errors[a.id] || null,
      bars: c.bars,
      signal: evaluate(c.bars, ma),
    };
  });

  return {
    ma,
    ttlMinutes: TTL_MS / 60000,
    cacheHit: fetched === 0,
    fetchedAt: Math.max(0, ...assets.map((a) => a.fetchedAt || 0)),
    assets,
  };
}

// ---------------------------------------------------------------
// HTTP サーバー
// ---------------------------------------------------------------
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

// Live Server（VS Code拡張）など、ローカルの別ポートから開いた画面にもAPIを返す
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

function sendJson(res, status, body, origin) {
  const headers = { "Content-Type": MIME[".json"], "Cache-Control": "no-store" };
  if (origin && LOCAL_ORIGIN.test(origin)) headers["Access-Control-Allow-Origin"] = origin;
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

async function serveStatic(pathname, res) {
  const rel = normalize(decodeURIComponent(pathname === "/" ? "/index.html" : pathname)).replace(/^([/\\])+/, "");
  const file = join(ROOT, rel);
  const allowed = PUBLIC_FILES.includes(rel) || PUBLIC_DIRS.some((d) => rel.startsWith(d + sep));
  if (!allowed || !file.startsWith(ROOT + sep) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Not Found");
  }
  res.writeHead(200, { "Content-Type": MIME[extname(file)] || "application/octet-stream" });
  res.end(await readFile(file));
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === "/api/signals" && req.method === "GET") {
      return sendJson(res, 200, await handleSignals(url), req.headers.origin);
    }
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method Not Allowed" });
    await serveStatic(url.pathname, res);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) sendJson(res, 500, { error: err.message }, req.headers.origin);
  }
}).listen(PORT, "127.0.0.1", () => {
  console.log(`📈 Market Signal Monitor: http://localhost:${PORT}`);
  console.log(`   Twelve Data: ${process.env.TWELVE_DATA_API_KEY ? "有効" : "未設定（任意）"} / FRED: ${process.env.FRED_API_KEY ? "有効" : "未設定（任意）"}`);
});
