<div align="center">

<img src="assets/images/favicon.png" width="84" alt="BitePulse icon" />

# BitePulse

**本地優先、算法嚴謹的飲食營養與動態代謝追蹤應用。**

內置 SQLite WAL + FTS5 毫秒級食物檢索、雙 BMR 公式與 28 日自適應 TDEE 引擎、
多模型 AI 視覺識餐與淨重標籤 OCR，以及可自建的 Cloudflare D1 雲端自動備份。

[![Release](https://img.shields.io/github/v/release/tonyso0428/BitePulse?label=release&color=10b981)](https://github.com/tonyso0428/BitePulse/releases)
[![Expo](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white)](app.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0%20strict-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![SQLite](https://img.shields.io/badge/SQLite-WAL%20%2B%20FTS5-003B57?logo=sqlite&logoColor=white)](src/db/client.ts)
[![Cloudflare](https://img.shields.io/badge/Sync-Cloudflare%20D1-F38020?logo=cloudflare&logoColor=white)](cloudflare-worker/README.md)

[快速開始](#快速開始) · [核心機制](#核心機制) · [架構分層](#架構分層) · [自建雲端與中轉](#自建-ai-邀請碼中轉與-d1-雲端同步) · [編譯 APK](#編譯獨立-android-apk) · [English](README.md) · **繁體中文** · [简体中文](README.zh-CN.md)

</div>

---

BitePulse 是一款基於 React Native 0.88、Expo SDK 58 與 `expo-sqlite` 構建的本地優先（Local-First）飲食、運動與體態管理應用。所有食物檢索、份量換算與代謝推演均在手機本地毫秒級完成，無需註冊帳號即可離線運行。雲端能力採完全自願接入：你可填入個人視覺模型 API Key（阿里雲百煉 Qwen-VL、Google Gemini 或任意 OpenAI 相容端點），或連接自建的 Cloudflare Worker 啟用親友邀請碼中轉與加密 D1 雲端同步。

- **6,400+ 香港與亞洲本地食物庫（SQLite FTS5 毫秒檢索）。** 涵蓋麥當勞 HK、譚仔三哥、大家樂、大快活、美心 MX、KFC、Subway、壽司郎、薩莉亞、7-Eleven、兩餸飯、港式點心，以及台灣 TFDA、中國食物成分表與日本 MEXT 2020 官方數據。支援簡繁英跨語系即時命中，並標註 `L1`（官方公開）、`L2`（標準成分庫）與 `L3`（結構化估算）可信度分級。
- **4+3 七項營養模型與港式點餐加扣項。** 同步追蹤熱量、蛋白質、碳水、脂肪與膳食纖維、鈉、糖。針對港式碟頭飯、米線及茶飲支援「少飯、走汁、走甜、轉飲品」等點餐選項，按實際份量倍率即時換算熱量與鈉糖增減；另附帶支援海鮮、堅果、乳製品等過敏原排除的「剩餘熱量吃什麼？」零延遲本地推薦。
- **結合體脂率與真實日曆窗的代謝算法。** 填入體脂率時自動切換為 Katch-McArdle 瘦體重公式（並按瘦體重收斂高體脂減脂期蛋白上限），未填時採用標準 Mifflin-St Jeor 公式。體重趨勢採用嚴格「近 7 個自然日」移動平均線，28 日自適應真實 TDEE 校準會自動對齊日期區間並剔除 `< 600 kcal` 的未記完日期。
- **三檔深度 AI 拍照識餐與自動淨重標籤 OCR。** 相機直拍餐點採保守（約 85 分位）熱量推算，提供「極速 / 標準 / 深度思考」三檔切換以兼顧回應速度與 Token 成本；拍攝香港常見「每 100g」營養標籤時可自動辨識包裝淨重（g/ml）並換算整包攝取量。
- **完整資料主權與跨裝置同步。** 支援四工作表 `.xlsx` 試算表雙向匯出與防重複匯入（每日彙總、飲食明細、運動明細、體重記錄）、API Key 自動脫敏的 JSON 快照、Android Health Connect 手錶步數防重複同步，以及本地寫入 4 秒後自動防抖備份至 Cloudflare D1。

---

## 快速開始

```bash
git clone https://github.com/tonyso0428/BitePulse.git
cd BitePulse
npm install
npm test              # 執行純函數領域、動態 SQL 與架構行數測試（Node 22+）
npm run typecheck     # 執行 TypeScript 6.0 嚴格型別檢查
npx expo start
```

使用 Expo Development Build 掃描 QR Code，或按 `a` 在 Android 實機／模擬器啟動。`react-native-health-connect` 手錶同步與相機條碼掃描需使用原生編譯的 Android APK（見下方 [編譯獨立 Android APK](#編譯獨立-android-apk)）。

## 核心機制

### 純函數代謝與營養核心（`src/domain/`）

| 模組 | 職責說明 |
| :--- | :--- |
| [`bodyMetrics.ts`](src/domain/bodyMetrics.ts) | 嚴格校驗 `[4%, 60%]` 體脂率區間、單日體重自動去重並保留有效體脂，按操作意圖（日常記錄、刪除、Excel 匯入、雲端還原）對帳 `user_profile`，杜絕日常記體重或補記舊體重覆蓋現有體脂與最新體重。 |
| [`metabolism.ts`](src/domain/metabolism.ts) | 計算 Mifflin-St Jeor / Katch-McArdle BMR、套用運動消耗折算比例（預設 `0.8` 抵銷穿戴裝置高估）、計算稀疏記錄下的 7 自然日均線，以及反推 28 日自適應 TDEE（`7,700 kcal/kg`）與目標達成日預測。 |
| [`nutrition.ts`](src/domain/nutrition.ts) | 處理份數與克數換算、`393.4 mg` 鹽轉鈉係數（`4.184 kJ/kcal`），以及「鈉／糖填反」（`糖 > 150g` 且 `鈉 < 100mg`）自動偵測保護。 |
| [`syncScheduler.ts`](src/domain/syncScheduler.ts) | 負責背景雲端備份防抖排程，於計時器觸發當下延遲讀取最新已提交的 Store 憑證，防止舊 Token 或登出後殘留寫入。 |

### 本地優先持久化層（`src/db/`）

SQLite 預設啟用 `WAL` 模式、透過 `PRAGMA user_version` 管理結構遷移，並以列白名單動態更新器（[`sqlHelpers.ts`](src/db/sqlHelpers.ts)）生成部分 `UPDATE` 語句：`undefined` 欄位完全不進入 SQL，顯式 `null` 則精準清空選填欄位。所有 Repository 寫入皆透過 `DbMutationBus`（[`client.ts`](src/db/client.ts)）廣播，自動驅動 4 秒防抖的 Cloudflare D1 雲端備份。

## 架構分層

```text
app/                        Expo Router 路由頁面（單檔嚴格 < 500 行）
  (tabs)/                   今日 Bento 儀表盤、FTS5 食物庫、運動 MET、統計趨勢、個人設定
  ai-assistant.tsx          相機拍照識餐 & 每 100g + 自動淨重營養標籤 OCR
  scanner.tsx               EAN/UPC 條碼掃描（本地 SQLite + Open Food Facts 兜底）
src/
  domain/                   零外部依賴的代謝、營養、體態對帳與同步排程純函數核心
  db/                       WAL 連線、user_version 遷移、動態 SQL 生成器與 6 個領域 Repo
  services/                 多引擎 AI 適配器、港式點餐加扣項、過敏原推薦引擎、Excel 匯出入
  stores/                   接入 DbMutationBus 的 Zustand 響應式狀態層
  components/               模組化首頁、設定分區與 SVG 柱狀圖／雙折線圖元件
cloudflare-worker/          可選自建的親友 AI 邀請碼中轉 + PBKDF2/D1 雲端備份服務
tests/                      Node 原生 TypeScript 單元測試與架構約束測試
```

## 自建 AI 邀請碼中轉與 D1 雲端同步

BitePulse 可完全離線使用，或直接填入僅存於本機 SQLite 的個人 API Key。若希望透過邀請碼分享 AI 額度給親友，或在 Cloudflare 免費額度上開啟跨手機自動雲端備份，可部署 [`cloudflare-worker/`](cloudflare-worker/README.md)：

1. 建立免費 Cloudflare Worker 與 D1 資料庫（`bitepulse-sync`）。
2. 將阿里雲百煉或 OpenAI 相容 API Key 存入 Worker Secret（`wrangler secret put DASHSCOPE_API_KEY`）。
3. 在 App「個人 -> 雲端帳號與自動同步」登入帳號，或在「AI 營養引擎設定」貼上 `BITEPULSE-INVITE|https://...|CODE` 邀請字串。

## 編譯獨立 Android APK

- **GitHub Actions 雲端編譯（推薦，約 6–8 分鐘產出 `arm64-v8a` 正式版 APK）：** 將 [`scripts/github-workflow-build-apk.yml`](scripts/github-workflow-build-apk.yml) 複製至 `.github/workflows/build-apk.yml` 並手動觸發 `workflow_dispatch`。App 啟動時亦會自動檢查 GitHub Releases 是否有新版 APK 可供一鍵下載更新。
- **Expo EAS 編譯：**
  ```bash
  npx eas-cli login
  npm run build:android:apk
  ```

## 項目文檔

- [Core 2.0 架構設計規範](docs/architecture-spec.md)
- [產品需求分析與規劃報告](docs/product-analysis.md)
- [香港連鎖餐廳新品發掘與營養推敲 SOP](docs/ai-nutrition-discovery-sop.md)
- [Cloudflare Worker 部署指南](cloudflare-worker/README.md)

## 數據來源與免責聲明

- 條碼商品兜底查詢來源於 [Open Food Facts](https://world.openfoodfacts.org/)（依 Open Database License, ODbL 1.0 授權使用）。
- 本地餐飲與食材數據參考香港食物安全中心（CFS）、連鎖品牌公開營養表、台灣 TFDA、中國食物成分表及日本 MEXT 2020 標準資料庫。
- 本應用所有計算結果與 AI 估算僅供日常健康管理參考，不構成醫療或臨床營養意見。
