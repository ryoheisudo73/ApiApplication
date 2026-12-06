// =============================================================
// GitHub Pages 用のデータスナップショットを作成する
//   npm run snapshot  →  snapshot/market-data.json
// GitHub Pages ではサーバー（server.js）が動かないため、
// 手元で取得した日足データを JSON として公開し、画面はそれを読み込んで表示する。
// ファイルに含まれるのは市場データのみ（APIキーは含まれない）。
// =============================================================
import { writeFile, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "../lib/env.js";
import { ASSETS } from "../lib/symbols.js";
import { fetchAsset, assetMeta } from "../lib/market.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv(join(ROOT, ".env"));
loadEnv(join(ROOT, ".env.local"));

const OUT = join(ROOT, "snapshot", "market-data.json");

const results = await Promise.allSettled(ASSETS.map(fetchAsset));
const assets = ASSETS.map((a, i) => {
  const r = results[i];
  if (r.status === "fulfilled") {
    console.log(`✔ ${a.name.padEnd(12)} ${r.value.source} ${r.value.bars.length}本 〜${r.value.bars.at(-1).time}`);
    return { ...assetMeta(a), source: r.value.source, fetchedAt: r.value.fetchedAt, bars: r.value.bars };
  }
  console.log(`✖ ${a.name.padEnd(12)} ${r.reason.message}`);
  return { ...assetMeta(a), error: r.reason.message };
});

if (!assets.some((a) => a.bars)) {
  console.error("1銘柄も取得できなかったため、スナップショットを更新しませんでした。");
  process.exit(1);
}

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify({ generatedAt: Date.now(), assets }));
console.log(`\nスナップショットを保存しました: snapshot/market-data.json`);
