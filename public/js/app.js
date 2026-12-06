// =============================================================
// ダッシュボード UI（ヘッダー・9銘柄カード・詳細モーダル）
// =============================================================
import { openDetail, closeDetail, setDetailToggles } from "./chart.js";

const $ = (sel) => document.querySelector(sel);
const REFRESH_INTERVAL_MS = 15 * 60 * 1000;

// データAPIの場所：npm run dev のサーバーから開いた場合は同じサーバー、
// Live Server など別のサーバーから開いた場合は http://localhost:3000 のAPIサーバーを使う
const SERVER_URL = "http://localhost:3000";
const API_BASE = location.pathname.includes("/public/") || location.port === "5500" ? SERVER_URL : "";

const state = {
  ma: localStorage.getItem("ma") || "25-75",
  sort: "default",
  data: null,
  loading: false,
};

const INDICATOR_NAMES = { ichimoku: "一目均衡表", rsi: "RSI", macd: "MACD", ma: "移動平均" };

// ---------------------------------------------------------------
// データ取得
// ---------------------------------------------------------------
async function load({ refresh = false } = {}) {
  if (state.loading) return;
  state.loading = true;
  const btn = $("#refreshBtn");
  btn.disabled = true;
  btn.textContent = refresh ? "⟳ 取得中…" : btn.textContent;
  document.body.classList.add("loading");
  try {
    let res;
    try {
      res = await fetch(`${API_BASE}/api/signals?ma=${state.ma}${refresh ? "&refresh=1" : ""}`);
    } catch {
      throw new Error(`データサーバー（${API_BASE || location.origin}）に接続できません。ターミナルでプロジェクトのフォルダに移動し「npm run dev」を実行してから、ページを再読み込みしてください。`);
    }
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
    state.data = await res.json();
    showMessage("");
    render();
  } catch (err) {
    console.error(err);
    showMessage(`データを取得できませんでした：${err.message}`, "error");
  } finally {
    state.loading = false;
    btn.disabled = false;
    btn.textContent = "⟳ データ更新";
    document.body.classList.remove("loading");
  }
}

function showMessage(text, type = "info") {
  const el = $("#message");
  el.hidden = !text;
  el.textContent = text;
  el.className = `message ${type}`;
}

// ---------------------------------------------------------------
// 表示用フォーマット
// ---------------------------------------------------------------
const FX_DIGITS = { usdjpy: 3 };

function formatPrice(asset, v) {
  if (v === null || v === undefined) return "--";
  if (asset.isYield) return `${v.toFixed(3)}%`;
  const digits = FX_DIGITS[asset.id] ?? 2;
  return v.toLocaleString("ja-JP", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function formatChange(asset, s) {
  if (s.changePct === null) return "";
  const sign = s.changePct > 0 ? "+" : "";
  const abs = asset.isYield ? `${s.changeAbs > 0 ? "+" : ""}${(s.changeAbs * 100).toFixed(1)}bp` : `${s.changeAbs > 0 ? "+" : ""}${formatPrice(asset, s.changeAbs)}`;
  return `${abs}（${sign}${s.changePct.toFixed(2)}%）`;
}

const scoreText = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "±0");
const toneOf = (score) => (score > 0 ? "up" : score < 0 ? "down" : "flat");

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function sparkline(values, tone) {
  if (!values?.length) return "";
  const w = 240, h = 44, pad = 3;
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [pad + (i * (w - pad * 2)) / (values.length - 1), pad + (h - pad * 2) * (1 - (v - min) / span)]);
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${pad},${h - pad} ${line} ${w - pad},${h - pad}`;
  return `
    <svg class="spark ${tone}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-label="直近30営業日の終値推移">
      <polygon points="${area}" class="spark-area"/>
      <polyline points="${line}" class="spark-line"/>
      <circle cx="${pts.at(-1)[0]}" cy="${pts.at(-1)[1]}" r="2.6" class="spark-dot"/>
    </svg>`;
}

// ---------------------------------------------------------------
// 描画
// ---------------------------------------------------------------
function render() {
  const { data } = state;
  if (!data) return;

  $("#fetchedAt").textContent = data.fetchedAt
    ? `${new Date(data.fetchedAt).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} JST${data.cacheHit ? "（キャッシュ）" : ""}`
    : "--";
  document.querySelectorAll("#maSeg button").forEach((b) => b.classList.toggle("active", b.dataset.ma === state.ma));

  const assets = [...data.assets];
  if (state.sort !== "default") {
    const dir = state.sort === "desc" ? -1 : 1;
    assets.sort((a, b) => ((a.signal?.total ?? 0) - (b.signal?.total ?? 0)) * dir);
  }
  $("#board").innerHTML = assets.map(cardHtml).join("");
}

function cardHtml(a) {
  if (!a.signal) {
    return `
      <article class="card error-card">
        <header><h2>${escapeHtml(a.name)}</h2><span class="ticker">${escapeHtml(a.ticker)}</span></header>
        <p class="err">取得できませんでした<br><small>${escapeHtml(a.error || "")}</small></p>
      </article>`;
  }
  const s = a.signal;
  const changeTone = s.changePct > 0 ? "up" : s.changePct < 0 ? "down" : "flat";
  const rows = Object.entries(s.indicators)
    .map(([key, ind]) => `
      <li class="${toneOf(ind.score)} ${ind.fresh ? "fresh" : ""}">
        <span class="ind-name">${INDICATOR_NAMES[key]}</span>
        <span class="ind-label">${ind.fresh ? "★ " : ""}${escapeHtml(ind.label)}</span>
        <span class="ind-score">${scoreText(ind.score)}</span>
      </li>`)
    .join("");

  return `
    <article class="card lv-${s.level.key}" data-id="${a.id}" tabindex="0" role="button" aria-label="${escapeHtml(a.name)} の詳細チャートを開く">
      <header>
        <h2>${escapeHtml(a.name)}</h2>
        <span class="ticker">${escapeHtml(a.ticker)}</span>
        <span class="src" title="データ取得元">${escapeHtml(a.source)}${a.stale ? " ⚠ 前回データ" : ""}</span>
      </header>
      <div class="price-row">
        <span class="price">${formatPrice(a, s.last)}</span>
        <span class="chg ${changeTone}">${formatChange(a, s)}</span>
        <span class="date">${s.lastDate}</span>
      </div>
      <div class="badge lv ${s.level.key}">
        <span>${s.level.label}<small>${s.level.en}</small></span>
        <b>${scoreText(s.total)}</b>
      </div>
      ${a.isYield ? `<p class="yield-note">↑上昇シグナル＝金利上昇（債券価格下落）／↓下落シグナル＝金利低下（債券価格上昇）</p>` : ""}
      <ul class="indicators">${rows}</ul>
      ${sparkline(s.spark, changeTone === "flat" ? "flat" : s.spark.at(-1) >= s.spark[0] ? "up" : "down")}
      ${a.stale ? `<p class="stale" title="${escapeHtml(a.error || "")}">最新データの取得に失敗したため、前回のキャッシュを表示しています</p>` : ""}
    </article>`;
}

// ---------------------------------------------------------------
// 市場ステータス（祝日は考慮しない簡易判定）
// ---------------------------------------------------------------
function zonedParts(timeZone) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value])
  );
  return { weekday: p.weekday, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

function marketStatus(timeZone, sessions, breaks = []) {
  const { weekday, minutes } = zonedParts(timeZone);
  if (weekday === "Sat" || weekday === "Sun") return { text: "休場（週末）", cls: "closed" };
  if (breaks.some(([s, e]) => minutes >= s && minutes < e)) return { text: "昼休み", cls: "break" };
  if (sessions.some(([s, e]) => minutes >= s && minutes < e)) return { text: "取引中", cls: "open" };
  return { text: "取引時間外", cls: "closed" };
}

function updateMarketStatus() {
  const tokyo = marketStatus("Asia/Tokyo", [[9 * 60, 15 * 60 + 30]], [[11 * 60 + 30, 12 * 60 + 30]]);
  const ny = marketStatus("America/New_York", [[9 * 60 + 30, 16 * 60]]);
  for (const [id, st, hours] of [["#tokyoStatus", tokyo, "9:00–15:30 JST"], ["#nyStatus", ny, "9:30–16:00 ET"]]) {
    const el = $(id);
    el.textContent = st.text;
    el.className = `mkt ${st.cls}`;
    el.title = `通常取引 ${hours}`;
  }
}

// ---------------------------------------------------------------
// イベント
// ---------------------------------------------------------------
$("#maSeg").addEventListener("click", (e) => {
  const ma = e.target.closest("button")?.dataset.ma;
  if (!ma || ma === state.ma) return;
  state.ma = ma;
  localStorage.setItem("ma", ma);
  load(); // キャッシュ内データでサーバーが再計算（ミリ秒で応答）
});

$("#sortSelect").addEventListener("change", (e) => {
  state.sort = e.target.value;
  render();
});

$("#refreshBtn").addEventListener("click", () => load({ refresh: true }));

function openCard(card) {
  const asset = state.data?.assets.find((a) => a.id === card.dataset.id);
  if (asset?.bars) openDetail(asset, state.ma);
}
$("#board").addEventListener("click", (e) => {
  const card = e.target.closest(".card[data-id]");
  if (card) openCard(card);
});
$("#board").addEventListener("keydown", (e) => {
  const card = e.target.closest(".card[data-id]");
  if (card && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    openCard(card);
  }
});

$("#closeDetail").addEventListener("click", closeDetail);
$("#detail").addEventListener("close", closeDetail);
$("#ichimokuToggle").addEventListener("change", setDetailToggles);
$("#maToggle").addEventListener("change", setDetailToggles);

// ---------------------------------------------------------------
updateMarketStatus();
setInterval(updateMarketStatus, 30 * 1000);
load();
setInterval(() => load(), REFRESH_INTERVAL_MS);
