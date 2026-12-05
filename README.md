# BitePulse

🌐 **繁體中文（香港）** | [English](README.en.md) | [简体中文](README.zh-CN.md)

> 一款專為日常減脂、增肌與健康管理打造的 **本地優先（Local-First）** 飲食記錄、運動追蹤與 AI 視覺營養管理 App。
> 100% 離線 SQLite 儲存 · 6,400+ 香港／亞洲本地食物庫 · 多引擎 AI 拍照識餐與標籤 OCR · 多工作表 Excel (`.xlsx`) 匯出。

---

## 核心亮點

- **清爽翡翠綠 Bento 2.0 儀表盤**
  - **可左右滑動 8 週微日曆**：每日自動打卡綠點、連續打卡天數統計與一鍵「回今天」。
  - **無羞恥感熱量環 + 4+3 完整營養模型**：同時追蹤 **卡路里、蛋白質、碳水、脂肪** 與 **膳食纖維、鈉、糖**，主卡片支援**左右橫滑**切換兩組營養指標，超標以溫和琥珀色提示而非刺眼紅燈。
  - **單手拇指熱區 3 大核心按鈕**：**拍照識餐（直開相機）**、**記錄飲食**、**記錄運動** 一按即達，全站整合細膩觸覺回饋（Haptics）。
  - **日常高頻便利功能**：今日飲水打卡、可摺疊餐次時間軸、點擊已記飲食直接微調份量、一鍵複製昨日餐次、組合餐模板。
- **6,400+ 香港與亞洲本地食物庫（SQLite FTS5 毫秒檢索）**
  - 涵蓋麥當勞 HK、譚仔三哥、大家樂、大快活、美心 MX、KFC、Subway、Starbucks、壽司郎、吉野家、薩莉亞、7-Eleven、OK 便利店、兩餸飯、港式點心、台灣 TFDA／中國食物成分表基礎食材與日本 MEXT 2020 官方食物庫。
  - **簡繁互通搜尋**：輸入簡體、繁體或英文皆可即時命中。
  - **按餐廳選擇 8 格大圖彈窗**：內置 32 個真實品牌 Logo 與專屬色徽章，左右滑動翻頁篩選；列表卡片極簡通透，點進詳情頁支援 7 項完整營養編輯、刪除與 `0.5 / 1 / 1.5 / 2 份` 快選。
  - **雲端熱更新**：一鍵從 GitHub Raw 同步最新分包與每月新品餐單，離線時自動回退至內置數據包。
- **多引擎 AI 視覺識餐、營養標籤 OCR 與親友中轉**
  - 點擊「拍照識餐」或「營養標籤 OCR」直接開啟系統相機，拍完自動縮圖並辨識 7 項營養與份量。
  - 支援 **阿里雲百煉（`qwen3.8-flash`，香港直連）**、**Google Gemini**、**自訂 OpenAI 相容介面**，以及內置 **Cloudflare Worker 親友邀請碼限額中轉**（親友免註冊 API Key，一鍵貼上邀請字串即用）。
- **靈活運動與科學趨勢分析**
  - **26 項熱門運動 MET 資料庫**（含 `15 / 30 / 45 / 60 分鐘` 快選）＋ 手動輸入卡路里雙模式；支援自訂運動消耗回饋比例（預設 `80%`，`0–100%` 可調）。
  - **7 日體重移動平均線 SVG 圖表**、**自適應真實 TDEE 校準**、**本地 0 延遲區間身體洞察橫幅** 與 **AI 週期復盤建議**。
- **完整資料主權與匯出**
  - 支援 **多工作表 Excel (`.xlsx`) 匯出**（內含 `每日彙總`、`飲食明細`、`運動明細`、`體重記錄` 四張工作表，可選今日／近 30 天／任意自訂區間／全部記錄）。
  - 支援 JSON 全量備份與還原（自動脫敏 API Key，不外洩私鑰）。
  - 支援 **深色／淺色／跟隨系統主題** 與 **繁體中文／簡體中文／English** 三語切換。

---

## 技術棧

- **框架**：React Native 0.88 + Expo SDK 58 + TypeScript + Expo Router
- **本地資料庫與狀態**：`expo-sqlite`（含 SQLite FTS5 全文檢索）+ Zustand
- **原生與工具模組**：`expo-camera`、`expo-image-picker`、`expo-image-manipulator`、`expo-haptics`、`expo-file-system`、`expo-sharing`、`react-native-svg`、`xlsx`、`i18next`
- **AI 與中轉**：阿里雲百煉 OpenAI 相容介面 / `@google/genai` / Cloudflare Workers（[cloudflare-worker/](cloudflare-worker/README.md)）

---

## 快速開始

### 1. 本機開發運行
```bash
git clone https://github.com/tonyso0428/BitePulse.git
cd BitePulse
npm install
npx expo start
```

### 2. 編譯獨立 Android APK
- **方式 A（推薦，免費零排隊）**：透過倉庫內的 GitHub Actions 工作流（[scripts/github-workflow-build-apk.yml](scripts/github-workflow-build-apk.yml)）在雲端 6–8 分鐘直接編譯出 `app-release.apk`。
- **方式 B（Expo EAS 雲端編譯）**：
  ```bash
  npx eas-cli login
  npm run build:android:apk
  ```

### 3. 部署免費 Cloudflare Worker 親友 AI 中轉（可選）
詳見 [cloudflare-worker/README.md](cloudflare-worker/README.md)，支援將 API Key 安全存放於 Worker Secret，並以邀請碼限制每人每日調用次數。

---

## 項目文檔

- [產品需求分析與規劃報告](docs/product-analysis.md)
- [前期綜合調研與競品評價報告（Front-Step Report）](docs/front-step-report.md)
- [中期階段復盤與運行體檢報告（Middle-Step Report）](docs/middle-step-report.md)
- [6,400+ 全量食物與香港連鎖餐廳資料庫建設計劃](docs/full-food-database-plan.md)
- [UI/UX 2.0 全面改良設計規劃報告](docs/ui-ux-v2-plan.md)
- [AI 香港連鎖新品發掘與營養推敲標準手冊（AI SOP）](docs/ai-nutrition-discovery-sop.md)
- [App 內一鍵 AI 自動搜新品更新系統規劃](docs/in-app-ai-menu-updater-plan.md)
- [香港連鎖 Gym 餐與港式點餐客製化試算器規劃](docs/hk-gym-meals-and-order-modifiers-plan.md)

---

## 隱私與免責聲明

- BitePulse 為 **Local-First 本地優先** 應用程式，所有飲食、體重、飲水與運動記錄皆儲存在你的裝置本地 SQLite 中，不設有後端帳號或遙測追蹤。
- 僅在你主動觸發 AI 拍照識餐、OCR 或週期建議時，相關圖片或統計摘要才會發送至你自行設定的 AI 供應商或個人中轉 Worker。
- 本應用程式提供之熱量、營養成分與 TDEE 數據僅供日常健康管理參考，不構成醫療或專業營養診斷建議。
