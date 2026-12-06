# ①課題名
Gs課題：マルチアセット・テクニカルシグナル監視アプリ（仕様：[specification.md](specification.md)）

## ②課題内容（どんな作品か）
主要9銘柄（日経平均・TOPIX・S&P500・米国債10年・日本国債10年・WTI原油・Bitcoin・USD/JPY・金）の日足データをAPIで取得し、一目均衡表・RSI・MACD・移動平均クロスから上昇／下落シグナルを判定して一覧表示するダッシュボードです。

## ③アプリのデプロイURL
[https://ryoheisudo73.github.io/ApiApplication/]

## ④アプリのログイン用IDまたはPassword（ある場合）
- ID: 今回はなし
- PW: 今回はなし

## ⑤工夫した点・こだわった点
- APIキーなどの秘匿情報はGitIgnoreファイルに記載しGitHubの管理対象外に設定。

## ⑥難しかった点・次回トライしたいこと（又は機能）
- データベースに蓄積して、色々な分析ができるように変更したい。もっとたくさんの銘柄を取れるようにしたいです。

## ⑦フリー項目（感想、シェアしたいこと等なんでも）
- [感想]
APIを色々と調べているうちに時間がなくなってしまいました。いったん、これがあったら便利かな、というものを作りました。


# 以下アプリ仕様
## 構成
HTML / CSS / JavaScript のみで作成しています（ビルド不要・npmパッケージのインストール不要）。

- **フロントエンド**（`index.html`・`css/`・`js/`）：HTML・CSS・JavaScript（ES Modules）。チャートは TradingView Lightweight Charts（CDN）
- **ローカルサーバー**（`server.js`）：Node.js 標準機能だけで書いた JavaScript。Yahoo Finance や財務省CSVはブラウザから直接取得できない（CORS）ため、またAPIキーをブラウザに出さないため、サーバー経由で取得します

## 使用しているAPI・データ
| 銘柄 | プライマリ | フォールバック（.env にキーがある場合） |
| --- | --- | --- |
| 日経平均・S&P500・WTI・Bitcoin・USD/JPY・金・TOPIX（1306.T） | Yahoo Finance chart API | Twelve Data |
| 米国債10年利回り | Yahoo Finance（`^TNX`） | FRED（`DGS10`） |
| 日本国債10年利回り | 財務省「国債金利情報」CSV（Shift-JIS） | FRED（`IRLTLT01JPM156N`・月次） |

Yahoo Finance と財務省CSVはAPIキー不要なので、キーを設定しなくても全9銘柄が表示されます。

## 起動方法（Node.js v20 以降）
```bash
# （任意）フォールバック用APIキーを設定 ― .env は .gitignore 済み
cp .env.example .env

npm run dev
```
ブラウザで http://localhost:3000 を開きます（VS Code の Live Server で `index.html` を開いても、`npm run dev` が起動していれば最新データを表示します）。

## GitHub Pages での公開
GitHub Pages ではサーバー（`server.js`）が動かないため、手元で取得したデータを `snapshot/market-data.json` として公開し、それを表示します（APIキーは含まれません）。公開データを最新にするには、次を実行してからコミット・プッシュします。
```bash
npm run snapshot
```

## 機能
- 9銘柄カード：現在値・前日比、総合シグナル（−8〜+8・5段階）、4指標の状態、直近30営業日のスパークライン
- 移動平均の期間切替：`5日/25日`・`25日/75日`・`50日/200日`
- 「データ更新」ボタン：キャッシュを使わず最新データを再取得
- カードをクリックすると詳細チャート：ローソク足（日本国債は折れ線）、一目均衡表の雲、移動平均線と GC/DC マーカー、RSI、MACD
- キャッシュ：取得データを `data/cache.json` に保存し、15分間はキャッシュから即座に返す（`.env` の `CACHE_TTL_MINUTES` で変更可）
- エラー耐性：9銘柄を並列取得し、1銘柄が失敗しても他の銘柄や前回キャッシュの表示は継続

## シグナルの採点
| 指標 | +2 | +1 | −1 | −2 |
| --- | --- | --- | --- | --- |
| 一目均衡表 | 三役好転 | 雲上抜け／雲上 | 雲下抜け／雲下 | 三役逆転 |
| RSI(14) | – | 30上抜け反発／30未満 | 70下抜け反落／70超 | – |
| MACD(12,26,9) | ゼロ下でGC（直近3日） | GC（直近3日）／強気継続 | DC（直近3日）／弱気継続 | ゼロ上でDC（直近3日） |
| 移動平均クロス | GC（直近3日） | 上昇トレンド | 下降トレンド | DC（直近3日） |

国債利回りは「上昇シグナル＝金利上昇（債券価格下落）」です。本アプリは投資助言ではありません。

## ファイル構成
```
index.html                ダッシュボード画面（GitHub Pages のトップページ）
css/style.css             ダークテーマ
js/app.js                 カード一覧・ヘッダー・市場ステータス・データ取得先の切替
js/chart.js               詳細チャート（Lightweight Charts）
js/indicators.js          SMA / EMA / RSI / MACD / 一目均衡表の計算
js/signals.js             シグナル判定と総合スコア
snapshot/market-data.json GitHub Pages 用の保存データ（npm run snapshot で更新）
server.js                 ローカルサーバー（静的配信 + /api/signals）
scripts/snapshot.js       保存データの作成スクリプト
lib/symbols.js            9銘柄と取得元の定義
lib/market.js             取得元の切替（プライマリ → フォールバック）
lib/env.js                .env 読み込み
lib/fetchers/             yahoo.js / mofJgb.js / twelveData.js / fred.js
.env.example              APIキー設定のひな形（.env は .gitignore）
```
