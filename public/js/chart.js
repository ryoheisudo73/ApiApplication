// =============================================================
// 詳細チャート（TradingView Lightweight Charts v4）
//  メイン：ローソク足（日本国債10年は折れ線）＋一目均衡表＋移動平均線＋GC/DCマーカー
//  サブ1：RSI(14) と 70/30 基準線 ／ サブ2：MACD・シグナル・ヒストグラム
// =============================================================
import { sma, rsi, macd, ichimoku, crosses } from "./indicators.js";
import { MA_PRESETS } from "./signals.js";

const COLORS = {
  up: "#10b981",
  down: "#e11d48",
  text: "#aab4c8",
  grid: "rgba(148, 163, 184, 0.08)",
  tenkan: "#38bdf8",
  kijun: "#f472b6",
  spanA: "rgba(16, 185, 129, 0.55)",
  spanB: "rgba(225, 29, 72, 0.55)",
  chikou: "rgba(250, 204, 21, 0.8)",
  maShort: "#fbbf24",
  maLong: "#a78bfa",
  rsi: "#60a5fa",
  macd: "#38bdf8",
  signal: "#f97316",
};

let current = null; // { charts, ichimokuSeries, maSeries, cloud, ... }

const $ = (sel) => document.querySelector(sel);

// ---------------------------------------------------------------
// 一目均衡表の雲（先行スパン1・2の間を半透明で塗る Series Primitive）
// ---------------------------------------------------------------
class CloudPrimitive {
  constructor(points) {
    this.points = points; // [{ time, a, b }]
    this.visible = true;
    const self = this;
    this._view = {
      zOrder: () => "bottom",
      renderer: () => ({ draw: (target) => self.draw(target) }),
    };
  }
  attached({ chart, series, requestUpdate }) {
    this.chart = chart;
    this.series = series;
    this.requestUpdate = requestUpdate;
  }
  detached() {
    this.chart = this.series = null;
  }
  updateAllViews() {}
  paneViews() {
    return [this._view];
  }
  setVisible(v) {
    this.visible = v;
    this.requestUpdate?.();
  }
  draw(target) {
    if (!this.visible || !this.chart) return;
    const ts = this.chart.timeScale();
    const pts = this.points
      .map((p) => ({ x: ts.timeToCoordinate(p.time), ya: this.series.priceToCoordinate(p.a), yb: this.series.priceToCoordinate(p.b), bull: p.a >= p.b }))
      .filter((p) => p.x !== null && p.ya !== null && p.yb !== null);
    target.useBitmapCoordinateSpace(({ context: ctx, horizontalPixelRatio: hr, verticalPixelRatio: vr }) => {
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i - 1];
        const q = pts[i];
        ctx.fillStyle = q.bull ? "rgba(16, 185, 129, 0.16)" : "rgba(225, 29, 72, 0.16)";
        ctx.beginPath();
        ctx.moveTo(p.x * hr, p.ya * vr);
        ctx.lineTo(q.x * hr, q.ya * vr);
        ctx.lineTo(q.x * hr, q.yb * vr);
        ctx.lineTo(p.x * hr, p.yb * vr);
        ctx.closePath();
        ctx.fill();
      }
    });
  }
}

// ---------------------------------------------------------------
// ヘルパー
// ---------------------------------------------------------------
/** 先行スパン描画用に、最終日の先 n 本ぶんの日付を作る（24時間市場以外は土日を除く） */
function futureDates(lastTime, n, includeWeekends) {
  const out = [];
  const d = new Date(`${lastTime}T00:00:00Z`);
  while (out.length < n) {
    d.setUTCDate(d.getUTCDate() + 1);
    const wd = d.getUTCDay();
    if (!includeWeekends && (wd === 0 || wd === 6)) continue;
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

/** null を除いた {time, value} 配列 */
const toLine = (times, values) => values.map((v, i) => (v === null || v === undefined ? null : { time: times[i], value: v })).filter(Boolean);

function baseOptions(el, height) {
  return {
    width: el.clientWidth,
    height,
    layout: { background: { type: "solid", color: "transparent" }, textColor: COLORS.text, fontFamily: "-apple-system, BlinkMacSystemFont, sans-serif" },
    grid: { vertLines: { color: COLORS.grid }, horzLines: { color: COLORS.grid } },
    rightPriceScale: { borderColor: "rgba(148,163,184,0.2)", minimumWidth: 72 },
    timeScale: { borderColor: "rgba(148,163,184,0.2)", rightOffset: 4 },
    crosshair: { mode: 1 },
    localization: { locale: "ja-JP" },
  };
}

// ---------------------------------------------------------------
// 詳細モーダルを開く
// ---------------------------------------------------------------
export function openDetail(asset, maKey) {
  const dialog = $("#detail");
  $("#detailTitle").textContent = `${asset.name}（${asset.ticker}）`;
  $("#detailSub").textContent = `${asset.source} ・ 日足 ${asset.bars.length}本 ・ 最終 ${asset.bars.at(-1).time}${asset.isYield ? " ・ 利回り(%)：上昇シグナル＝金利上昇（債券価格下落）" : ""}`;
  dialog.showModal();
  destroyCharts();

  if (!window.LightweightCharts) {
    $("#mainChart").innerHTML = `<p class="chart-error">チャートライブラリ（lightweight-charts）を読み込めませんでした。ネットワーク接続を確認してください。</p>`;
    return;
  }
  const LC = window.LightweightCharts;
  const bars = asset.bars;
  const times = bars.map((b) => b.time);
  const closes = bars.map((b) => b.close);
  const ich = ichimoku(bars.map((b) => b.high), bars.map((b) => b.low), closes);
  const future = futureDates(times.at(-1), ich.displacement, asset.market === "24h");
  const allTimes = [...times, ...future];
  const whitespace = allTimes.map((time) => ({ time }));

  // ----- メインチャート -----
  const mainEl = $("#mainChart");
  const main = LC.createChart(mainEl, baseOptions(mainEl, mainEl.clientHeight || 420));
  // 全チャートの時間軸を揃えるための空データ（先行スパンの未来日付を含む）
  main.addLineSeries({ visible: false, lastValueVisible: false, priceLineVisible: false }).setData(whitespace);

  let priceSeries;
  if (asset.lineOnly) {
    priceSeries = main.addLineSeries({ color: "#e2e8f0", lineWidth: 2, priceFormat: { type: "price", precision: 3, minMove: 0.001 } });
    priceSeries.setData(toLine(times, closes));
  } else {
    const precision = asset.isYield ? 3 : closes.at(-1) < 10 ? 4 : 2;
    priceSeries = main.addCandlestickSeries({
      upColor: COLORS.up, downColor: COLORS.down, borderVisible: false,
      wickUpColor: COLORS.up, wickDownColor: COLORS.down,
      priceFormat: { type: "price", precision, minMove: 1 / 10 ** precision },
    });
    priceSeries.setData(bars);
  }

  // 一目均衡表
  const lineOpts = { lineWidth: 1, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false };
  const spanTimes = allTimes.slice(ich.displacement); // 計算日 j の値を j+26 本目に描く
  const spanA = toLine(spanTimes, ich.spanA);
  const spanB = toLine(spanTimes, ich.spanB);
  const ichimokuSeries = [
    main.addLineSeries({ ...lineOpts, color: COLORS.tenkan, title: "転換線" }),
    main.addLineSeries({ ...lineOpts, color: COLORS.kijun, title: "基準線" }),
    main.addLineSeries({ ...lineOpts, color: COLORS.spanA }),
    main.addLineSeries({ ...lineOpts, color: COLORS.spanB }),
    main.addLineSeries({ ...lineOpts, color: COLORS.chikou, lineStyle: 2, title: "遅行" }),
  ];
  ichimokuSeries[0].setData(toLine(times, ich.tenkan));
  ichimokuSeries[1].setData(toLine(times, ich.kijun));
  ichimokuSeries[2].setData(spanA);
  ichimokuSeries[3].setData(spanB);
  ichimokuSeries[4].setData(toLine(times.slice(0, -ich.displacement), closes.slice(ich.displacement)));

  const bByTime = new Map(spanB.map((p) => [p.time, p.value]));
  const cloud = new CloudPrimitive(spanA.filter((p) => bByTime.has(p.time)).map((p) => ({ time: p.time, a: p.value, b: bByTime.get(p.time) })));
  ichimokuSeries[2].attachPrimitive(cloud);

  // 移動平均線と GC / DC マーカー
  const { short, long } = MA_PRESETS[maKey];
  const sShort = sma(closes, short);
  const sLong = sma(closes, long);
  const maSeries = [
    main.addLineSeries({ color: COLORS.maShort, lineWidth: 2, lastValueVisible: false, priceLineVisible: false, title: `SMA${short}` }),
    main.addLineSeries({ color: COLORS.maLong, lineWidth: 2, lastValueVisible: false, priceLineVisible: false, title: `SMA${long}` }),
  ];
  maSeries[0].setData(toLine(times, sShort));
  maSeries[1].setData(toLine(times, sLong));
  const maMarkers = crosses(sShort, sLong).map(({ index, dir }) => ({
    time: times[index],
    position: dir > 0 ? "belowBar" : "aboveBar",
    color: dir > 0 ? COLORS.up : COLORS.down,
    shape: dir > 0 ? "arrowUp" : "arrowDown",
    text: dir > 0 ? "▲ GC" : "▼ DC",
  }));

  // ----- RSI -----
  const rsiEl = $("#rsiChart");
  const rsiChart = LC.createChart(rsiEl, baseOptions(rsiEl, rsiEl.clientHeight || 140));
  rsiChart.addLineSeries({ visible: false, lastValueVisible: false, priceLineVisible: false }).setData(whitespace);
  const rsiSeries = rsiChart.addLineSeries({ color: COLORS.rsi, lineWidth: 2, priceFormat: { type: "price", precision: 1, minMove: 0.1 } });
  rsiSeries.setData(toLine(times, rsi(closes, 14)));
  rsiSeries.createPriceLine({ price: 70, color: COLORS.down, lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: "70" });
  rsiSeries.createPriceLine({ price: 30, color: COLORS.up, lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: "30" });

  // ----- MACD -----
  const macdEl = $("#macdChart");
  const macdChart = LC.createChart(macdEl, baseOptions(macdEl, macdEl.clientHeight || 140));
  macdChart.addLineSeries({ visible: false, lastValueVisible: false, priceLineVisible: false }).setData(whitespace);
  const m = macd(closes);
  const prec = { type: "price", precision: 3, minMove: 0.001 };
  const hist = macdChart.addHistogramSeries({ priceFormat: prec, priceLineVisible: false });
  hist.setData(
    m.hist
      .map((v, i) => (v === null ? null : { time: times[i], value: v, color: v >= 0 ? "rgba(16,185,129,0.55)" : "rgba(225,29,72,0.55)" }))
      .filter(Boolean)
  );
  macdChart.addLineSeries({ color: COLORS.macd, lineWidth: 2, priceFormat: prec, title: "MACD" }).setData(toLine(times, m.macd));
  macdChart.addLineSeries({ color: COLORS.signal, lineWidth: 1, priceFormat: prec, title: "Signal", priceLineVisible: false }).setData(toLine(times, m.signal));
  const macdMarkers = crosses(m.macd, m.signal).slice(-12).map(({ index, dir }) => ({
    time: times[index],
    position: dir > 0 ? "belowBar" : "aboveBar",
    color: dir > 0 ? COLORS.up : COLORS.down,
    shape: "circle",
    size: 0.6,
  }));
  hist.setMarkers(macdMarkers);

  // ----- 3チャートの時間軸を同期 -----
  const charts = [main, rsiChart, macdChart];
  let syncing = false;
  for (const c of charts) {
    c.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (syncing || !range) return;
      syncing = true;
      for (const other of charts) if (other !== c) other.timeScale().setVisibleLogicalRange(range);
      syncing = false;
    });
  }
  // 初期表示：直近約1年 + 先行スパン
  main.timeScale().setVisibleLogicalRange({ from: allTimes.length - 260, to: allTimes.length + 2 });

  const resize = new ResizeObserver(() => {
    for (const [c, el] of [[main, mainEl], [rsiChart, rsiEl], [macdChart, macdEl]]) c.resize(el.clientWidth, el.clientHeight);
  });
  [mainEl, rsiEl, macdEl].forEach((el) => resize.observe(el));

  $("#detailLegend").innerHTML = [
    ["転換線(9)", COLORS.tenkan], ["基準線(26)", COLORS.kijun], ["先行スパン1", COLORS.up], ["先行スパン2", COLORS.down],
    ["遅行スパン", COLORS.chikou], [`SMA ${short}日`, COLORS.maShort], [`SMA ${long}日`, COLORS.maLong],
  ].map(([t, c]) => `<span><i style="background:${c}"></i>${t}</span>`).join("");

  current = { charts, resize, ichimokuSeries, cloud, maSeries, priceSeries, maMarkers };
  setDetailToggles();
}

/** 一目均衡表 / 移動平均線 の表示ON/OFF */
export function setDetailToggles() {
  if (!current) return;
  const showIchimoku = $("#ichimokuToggle").checked;
  const showMa = $("#maToggle").checked;
  current.ichimokuSeries.forEach((s) => s.applyOptions({ visible: showIchimoku }));
  current.cloud.setVisible(showIchimoku);
  current.maSeries.forEach((s) => s.applyOptions({ visible: showMa }));
  current.priceSeries.setMarkers(showMa ? current.maMarkers : []);
}

function destroyCharts() {
  if (!current) return;
  current.resize.disconnect();
  current.charts.forEach((c) => c.remove());
  current = null;
  ["#mainChart", "#rsiChart", "#macdChart"].forEach((s) => ($(s).innerHTML = ""));
}

export function closeDetail() {
  const dialog = $("#detail");
  if (dialog.open) dialog.close();
  destroyCharts();
}
