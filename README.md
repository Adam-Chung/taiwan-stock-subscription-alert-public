# Taiwan Stock Subscription Alert / 台股申購提醒

台股申購提醒是一套以 TypeScript 與 Cloudflare Worker 建立的 LINE 通知工具。它會整理當日截止的股票公開申購案件，取得行情、公司股本與現金增資資訊，計算折價率、股數稀釋率與安全邊際，再將規則型評估結果傳送給指定的 LINE 使用者。

Taiwan Stock Subscription Alert is a LINE notification tool built with TypeScript and Cloudflare Workers. It collects Taiwan stock subscription offerings that close on the current day, retrieves market quotes, company capital, and cash-capital-increase data, calculates the market discount, share dilution, and safety margin, and sends rule-based evaluations to configured LINE recipients.

本工具不只顯示「可申購」案件。當資料不完整時，它會保留所有已確認資訊並明確標示缺漏原因，且不會以公開承銷股數冒充整次新增發行股數。

The tool does more than list offerings that are open for subscription. When data is incomplete, it preserves every verified field, explains what is missing, and never substitutes public-underwriting shares for the complete number of newly issued shares.

> 本專案採用自訂的個人非商業 source-available License。僅允許自然人基於個人、非商業目的查看、複製、執行及修改；商業、組織、代管、公開散布、轉售及再授權用途需要事先取得著作權人的書面許可。完整條款請參閱 [`LICENSE.md`](LICENSE.md)。
>
> This project uses a custom personal non-commercial source-available License. A natural person may view, copy, run, and modify the software only for personal, non-commercial purposes. Commercial, organizational, hosted-service, public redistribution, resale, and sublicensing uses require prior written permission from the copyright holder. See [`LICENSE.md`](LICENSE.md) for the complete terms.

## 功能亮點

### Key features

- 篩選申購截止日為今天、未取消且屬於股票的公開申購案件。<br>
  Filters uncancelled equity subscription offerings whose subscription period ends today.
- 支援上市、上櫃、初上市、初上櫃、第一上市／上櫃與創新板相關案件。<br>
  Supports listed, OTC, initial-listing, initial-OTC, primary-listed or primary-OTC, and Taiwan Innovation Board offering types.
- 上市櫃行情優先使用 TWSE MIS；初上市／初上櫃等尚未正式掛牌案件直接使用 TPEx 興櫃 OpenAPI；Fugle 可作上市、上櫃與興櫃行情的選配備援。<br>
  Uses TWSE MIS as the primary quote source for listed and OTC stocks, the TPEx emerging-stock OpenAPI for pre-listing cases, and Fugle as an optional TSE, OTC, or ESB fallback.
- 取得原已發行股數與產業類型，並從現金增資重大訊息解析整次新增發行股數。<br>
  Retrieves original issued shares and industry type, then parses material cash-capital-increase announcements for the complete number of newly issued shares.
- 顯示案件類型、目前股價、前收、漲跌、承銷價、折價率、近一個月平均交易量、原股本、新增股數、發行後總股數、稀釋率與安全邊際；無最新成交價時可明示使用昨日股價。<br>
  Shows offering type, latest price, previous close, price change, underwriting price, discount, one-month average volume, original shares, new shares, post-issue shares, dilution, and safety margin; when no current trade is available, it can explicitly use the previous trading day's price.
- 以 `✅ 完整符合`、`🟠 可考慮`、`價差符合，但發行資料不足` 與 `資料不足` 區分評估結果。<br>
  Classifies results as `✅ 完整符合` (complete match), `🟠 可考慮` (worth considering), price-qualified with incomplete issuance data, or insufficient data.
- 個別來源失敗時保留其他來源已取得的欄位；符合條件但資料不足的案件仍會列出。<br>
  Preserves fields returned by healthy sources when another source fails, and still reports price-qualified offerings with incomplete data.
- 對暫時性 HTTP、timeout 與 LINE 錯誤執行有限重試；只在核准的同源 HTTPS API 範圍內跟隨有限轉址，不繞過拒絕存取或未知轉址。<br>
  Applies bounded retries to transient HTTP, timeout, and LINE failures, follows only bounded redirects within approved same-origin HTTPS APIs, and never bypasses access denial or unknown redirects.
- 可在 Cloudflare KV 保存有限期 JSON 快照；即時來源暫時失敗時保留可用資料，只有資料日期可能影響判斷時才顯示時效提示。<br>
  Can store time-limited JSON snapshots in Cloudflare KV so valid data remains available during temporary upstream failures, while showing freshness only when the data date may affect the decision.
- 支援正式通知前的無 LINE、無 MOPS 官方行情與公司資料預熱；不解析來源回傳的 HTML 防護頁。<br>
  Supports pre-delivery warmups for official quote and company data without LINE or MOPS access and never parses HTML protection pages as market data.
- 支援多位 LINE 收件者、每日去重、資料改善後的更新通知與逾時拒發。<br>
  Supports multiple LINE recipients, daily deduplication, improved-data follow-up notifications, and a hard deadline that prevents stale sends.
- 當日只要有任何申購案件，不論符合與否都會發送評估；若案件為 0 筆則不發送 LINE。<br>
  Sends an evaluation whenever at least one offering closes that day, regardless of qualification, and sends no LINE message when the offering count is zero.
- 錯誤紀錄會移除 token、原始 LINE userId、URL 查詢參數等敏感資訊。<br>
  Sanitizes tokens, original LINE user IDs, URL query parameters, and other sensitive values from error records.

## 判定規則

### Evaluation rules

#### 計算方式 / Formulas

```text
市價折價率 / Market discount
  =（目前股價 - 實際承銷價）÷ 目前股價 × 100%
  = (current price - underwriting price) / current price × 100%

股數稀釋率 / Share dilution
  = 整次新增發行股數 ÷ 發行後總股數 × 100%
  = complete newly issued shares / post-issue total shares × 100%

安全邊際 / Safety margin
  = 市價折價率 - 股數稀釋率
  = market discount - share dilution
```

#### 結果分類 / Result categories

| 判定 / Result | 條件 / Condition |
|---|---|
| `✅ 完整符合` / Complete match | 市價折價率嚴格大於 20%，且安全邊際嚴格大於 10 個百分點。<br>Market discount is strictly greater than 20%, and the safety margin is strictly greater than 10 percentage points. |
| `🟠 可考慮` / Worth considering | 市價折價率嚴格介於 10% 與 20%、稀釋率嚴格小於 5%，且安全邊際嚴格大於 10 個百分點。<br>Market discount is strictly between 10% and 20%, dilution is strictly below 5%, and the safety margin is strictly greater than 10 percentage points. |
| 價差符合，但發行資料不足 / Price-qualified, incomplete issuance data | 市價折價率嚴格大於 20%，但缺少原股本或整次新增發行股數。<br>Market discount is strictly greater than 20%, but original shares or complete newly issued shares are missing. |
| 資料不足 / Insufficient data | 缺少完成市價評估所需的必要資料，或個別資料來源最終失敗。<br>Required market-evaluation data is missing, or an individual source ultimately failed. |

20%、10% 與 5% 等邊界值採嚴格比較；等於門檻不視為通過。完整判定只使用整次新增發行股數，不以公開申購配售股數替代。

The 20%, 10%, and 5% boundaries use strict comparisons; equality does not pass a threshold. Complete evaluations use only the full new issuance and never replace it with the public-subscription allocation.

## 資料流程

### Data flow

```mermaid
flowchart LR
    A[TWSE 公開申購資料<br/>TWSE subscription data] --> B[篩選今日截止案件<br/>Filter today's deadlines]
    B --> C[TWSE MIS / TPEx 行情<br/>TWSE MIS / TPEx quotes]
    B --> L[Fugle 行情備援與日 K 成交量<br/>Fugle fallback and daily volume]
    B --> D[TWSE / TPEx 公司資料<br/>TWSE / TPEx company data]
    B --> E[MOPS 現金增資資訊<br/>MOPS capital-increase data]
    C --> F[折價率與漲跌計算<br/>Discount and price change]
    L --> F
    D --> G[原股本與產業類型<br/>Original shares and industry]
    E --> H[整次新增發行股數<br/>Complete new issuance]
    F --> I[規則評估<br/>Rule evaluation]
    G --> I
    H --> I
    I --> J[LINE multicast 通知<br/>LINE multicast notification]
    J --> K[Cloudflare KV 去重與完整度紀錄<br/>KV deduplication and completeness]
```

各資料來源的用途與存取邊界請參閱[資料來源與授權邊界](docs/DATA_SOURCES.md)。技術上可存取不代表已取得自動抓取、重製、轉傳或商業使用授權。

See [Data Sources and Authorization Boundaries](docs/DATA_SOURCES.md) for the purpose and access limits of each source. Technical accessibility does not grant permission for automated retrieval, reproduction, redistribution, or commercial use.

## 快速開始

### Getting started

需求：Node.js 24。

Requirement: Node.js 24.

```powershell
npm ci
Copy-Item .env.example .env
npm run check
```

外部來源預設停用。首次執行前，請先閱讀資料來源文件並確認當時有效的條款、授權與使用目的，再依需求啟用 `.env` 設定：

External sources are disabled by default. Before the first run, review the data-source documentation and verify the current terms, authorization, and intended use, then enable only the settings you need in `.env`:

```dotenv
ENABLE_EXTERNAL_FETCH=true
ENABLE_MOPS_FETCH=true
# Optional authenticated Fugle fallback
ENABLE_FUGLE_FETCH=true
FUGLE_API_KEY=...
```

完成設定後執行：

After configuration, run:

```powershell
npm run dry-run
```

Dry run 不需要 LINE 憑證，也不會發送訊息。請勿將 `.env`、token、LINE userId、執行紀錄或 KV 匯出內容提交到 Git。

Dry run does not require LINE credentials and does not send messages. Never commit `.env`, tokens, LINE user IDs, runtime records, or KV exports to Git.

## LINE 與 Cloudflare Worker

### LINE and Cloudflare Workers

LINE 發送至少需要下列 encrypted secrets：

LINE delivery requires at least these encrypted secrets:

```text
LINE_CHANNEL_ACCESS_TOKEN
LINE_TARGET_ID_001
```

其他收件者可依序使用 `LINE_TARGET_ID_002` 至 `LINE_TARGET_ID_005`。Worker 排程流程還需要自行建立 Cloudflare KV binding `ALERT_HISTORY`，並依需求設定 Cron Triggers。範例 `wrangler.jsonc` 不包含帳號專屬的 KV namespace ID、Cron 或憑證。

Additional recipients may use `LINE_TARGET_ID_002` through `LINE_TARGET_ID_005`. The Worker schedule also requires a user-created Cloudflare KV binding named `ALERT_HISTORY` and appropriate Cron Triggers. The example `wrangler.jsonc` contains no account-specific KV namespace ID, Cron configuration, or credentials.

排程邏輯支援：

The scheduling logic supports:

- 12:00 預熱當日行情與公司資料快照；不發 LINE、不查 MOPS、不寫傳送狀態。<br>
  A 12:00 warmup for current-day quote and company snapshots without LINE delivery, MOPS access, or delivery-state writes.
- 第一次執行成功後，以 KV 避免同日重複通知。<br>
  KV-backed same-day deduplication after a successful delivery.
- 第一次結果含資料缺漏時，後續執行會重新評估；只有完整度改善才傳送更新。<br>
  Reevaluation after an incomplete result, with an update sent only when completeness improves.
- `LATEST_SEND_TIME` 預設為台灣時間 13:15，超過期限不再傳送當日申購資訊。<br>
  A default `LATEST_SEND_TIME` of 13:15 Taiwan time, after which current-day subscription alerts are not sent.
- 多位收件者合併為一次 LINE multicast，降低外部請求數量。<br>
  One LINE multicast request for multiple recipients to reduce external subrequests.

部署前必須重新完成資料來源授權、隱私、安全、免費額度與容量評估。Cloudflare Cron 與外部資料來源都不是金融等級 SLA，有限重試與備援排程無法保證每次準時送達。

Before deployment, reassess data-source authorization, privacy, security, free-tier quotas, and capacity. Neither Cloudflare Cron nor upstream data sources provide a financial-grade SLA, so bounded retries and backup schedules cannot guarantee timely delivery every day.

## 安全與隱私

### Security and privacy

- 憑證只應存放在本機環境變數或平台的 encrypted secrets。<br>
  Store credentials only in local environment variables or platform encrypted secrets.
- Cloudflare KV 僅需保存收件者別名、LINE userId 的 SHA-256 雜湊、傳送時間與資料完整度；預設 TTL 為 120 天。<br>
  Cloudflare KV needs only recipient aliases, SHA-256 hashes of LINE user IDs, delivery times, and completeness metadata; the default TTL is 120 days.
- 日誌不得包含 token、原始 userId、完整敏感 response body 或 URL 查詢參數。<br>
  Logs must not contain tokens, original user IDs, complete sensitive response bodies, or URL query parameters.
- 發現安全問題時請依 [Security Policy](SECURITY.md) 私下回報。<br>
  Report security issues privately according to the [Security Policy](SECURITY.md).
- 自行部署者應閱讀 [Privacy](PRIVACY.md)，並依使用情境履行告知與資料權利義務。<br>
  Self-hosters should read [Privacy](PRIVACY.md) and meet applicable notice and data-rights obligations.

## 已知限制

### Known limitations

- MOPS 頁面結構與公告文字沒有固定 API schema；格式改變時可能無法解析新增股數。<br>
  MOPS page structure and announcement wording do not have a stable API schema, so format changes may prevent new-share parsing.
- 官方來源可能暫時回傳 3xx、5xx、空資料或尚未提供新上市股票行情。<br>
  Official sources may temporarily return 3xx, 5xx, empty data, or no quote yet for a newly listed stock.
- 資料不足時只呈現已確認欄位，不推測、補零或以部分股數替代完整資料。<br>
  When data is incomplete, the tool shows only verified fields and does not guess, fill with zero, or substitute partial share counts for complete data.
- 本工具是規則型資訊提醒，不構成投資建議、交易訊號或獲利保證；申購前仍應自行查閱公開說明書與最新市場資訊。<br>
  This tool provides rule-based informational alerts, not investment advice, trading signals, or profit guarantees. Review the prospectus and current market information before subscribing.

## 開發與驗證

### Development and verification

```powershell
npm ci
npm audit --registry=https://registry.npmjs.org
npm run check
```

`npm run check` 會執行 TypeScript build、Cloudflare Worker dry-run bundle 與 Vitest。回報問題或提出建議前請先閱讀 [Contributing](CONTRIBUTING.md)。

`npm run check` performs the TypeScript build, Cloudflare Worker dry-run bundle, and Vitest suite. Read [Contributing](CONTRIBUTING.md) before reporting a problem or suggesting a change.

## 授權

### License

本專案採用 [Personal Non-Commercial Source License 1.0](LICENSE.md)，僅允許自然人基於個人、非商業目的查看、複製、執行及修改。禁止商業或組織使用、營利、代管服務、公開散布、轉售及再授權；其他需求必須事先取得著作權人的書面授權。

This project uses the [Personal Non-Commercial Source License 1.0](LICENSE.md). A natural person may view, copy, run, and modify it only for personal, non-commercial purposes. Commercial or organizational use, monetization, hosted services, public redistribution, resale, and sublicensing are prohibited without prior written permission from the copyright holder.

這是 source-available 授權，不是 OSI 認可的 Open Source License。第三方套件與資料來源仍適用各自的授權及服務條款。

This is a source-available License, not an OSI-approved Open Source License. Third-party packages and data sources remain subject to their own licenses and terms of service.

## Repository 政策

### Repository policies

- 安全問題請依 [`SECURITY.md`](SECURITY.md) 私下回報。<br>
  Report security issues privately according to [`SECURITY.md`](SECURITY.md).
- 回報問題與修改原則請參閱 [`CONTRIBUTING.md`](CONTRIBUTING.md)。<br>
  See [`CONTRIBUTING.md`](CONTRIBUTING.md) for issue reporting and change guidelines.
- 資料處理與保存邊界請參閱 [`PRIVACY.md`](PRIVACY.md)。<br>
  See [`PRIVACY.md`](PRIVACY.md) for data handling and retention boundaries.
- 所有使用與修改都必須遵守 [`LICENSE.md`](LICENSE.md)。<br>
  All use and modification must comply with [`LICENSE.md`](LICENSE.md).
