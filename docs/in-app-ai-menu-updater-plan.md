# BitePulse App 內「一鍵 AI 自動搜新品更新」功能規劃報告（Planning）

> **核心目標**：讓用戶在 BitePulse App 內只需按一下按鈕，AI 即可讀取 [AI 營養推敲標準手冊（SOP）](ai-nutrition-discovery-sop.md)，自動聯網搜尋香港知名連鎖餐廳近 2 個月內的真實新品、自動計算完整 7 項營養並嚴格去重，一鍵寫入資料庫（兼顧零重複、低成本、高準確度與多用戶共享緩存）。

---

## 一、關鍵架構思考：怎麼做才不會「瞎編、重複、燒錢」？

若直接讓手機 App 呼叫無聯網的普通 LLM 去「想幾個新品」，會出現 3 個致命問題：① 模型只能背舊訓練資料，根本不知道這兩個月剛上的新品；② 每次點按鈕都重複輸出一樣的舊菜；③ 10 個朋友輪流點就會重複燒 10 倍 API 費。

因此，最佳方案是 **「Cloudflare Worker + D1 雲端共享緩存 + 聯網搜尋 AI（百煉 `enable_search: true`）」三層架構**：

```
[手機 App 點「AI 搜最新香港新品」]
        │  (可選：全部熱門連鎖 / 指定單一餐廳如「大家樂」)
        ▼
[Cloudflare Worker: POST /menu/discover]
        ├─ 1. 檢查 Cloudflare D1 緩存（該品牌 24 小時內是否已搜過？）
        │     ├─ 命中緩存 → 0.2 秒直接返回最新驗證清單（0 AI 費用！）
        │     └─ 未命中 → 繼續執行聯網發掘 ↓
        ├─ 2. 載入 AI SOP 規則（Tier 1/2/3 營養推敲法 + 近 60 天時間窗）
        │     並注入該品牌「現有菜名去重清單」
        ├─ 3. 呼叫阿里雲百煉 qwen3.8-flash（開啟 enable_search: true 聯網搜尋）
        ├─ 4. Worker 端硬性程式碼校驗：
        │     • Atwater 能量守恆檢查（|4P+4C+9F - kcal| <= 15%）
        │     • 繁簡/標點歸一化去重 + 關鍵詞相似度過濾
        │     • 過濾掉不合格式或疑似老菜單的異常項
        └─ 5. 寫入 D1 共享新品池（community_new_menus）並返回 App
        ▼
[手機 App 彈出「發現 X 款近期新品」預覽視窗]
        • 每款清楚標示：菜名、上市月份來源、L1/L2/L3 徽章、7 項營養
        • 與本機 SQLite 再做最後一道去重（已存在項自動灰掉標記「已在庫中」）
        • 用戶勾選想要的新品 → 一鍵寫入本機 SQLite 食物庫（帶 NEW 標籤）！
```

---

## 二、四重防重複防線（確保資料庫永遠乾淨）

| 防線層級 | 執行位置 | 具體機制 |
| :--- | :--- | :--- |
| **防線 1：Prompt 排除清單** | Cloudflare Worker → AI | 呼叫 AI 時直接附上該品牌已有食物名稱（精簡列表），在 System Prompt 中明令禁止重複或僅改繁簡字 |
| **防線 2：歸一化精準去重** | Worker + 本機 SQLite | 轉小寫、去空格/括號/標點、繁轉簡統一後，以 `brand::normalized_name` 做哈希比對 |
| **防線 3：核心詞指紋查重** | Worker + 本機 SQLite | 過濾「走醬/1件/普通/大杯」等修飾詞後，若核心詞與熱量差異同時 `< 5%`，標記為疑似重複並自動跳過 |
| **防線 4：SQLite 主鍵冪等** | 本機 SQLite | `INSERT OR IGNORE` 搭配確定性語義 ID（如 `hk-ai-mcd-matcha-mochi-pie`），重複點擊永不重複插入 |

---

## 三、如何讓這個功能「更好用、更高級」？（進階打磨點）

1. **雙模式觸發（滿足不同場景）**：
   - **「一鍵掃描全港熱門新品」**（位於個人頁「雲端食物庫熱更新」下方）：一次拉取近期已驗證的 18 大香港連鎖新品包（走 D1 共享緩存，極速免費）。
   - **「指定餐廳即時 AI 尋寶」**（位於食物庫 → 按餐廳選擇彈窗或篩選頁頂部）：例如你走進大家樂看到剛出的新品，點一下「AI 搜大家樂最新新品」，10 秒內聯網幫你抓出剛上的限定款並讓你在預覽清單一鍵入庫！
2. **「人在迴路（Human-in-the-Loop）」勾選確認**：
   - AI 搜出來的新品**不直接盲目塞進主庫**，而是先以乾淨卡片呈現（附「2026-12 UFood / 官網」來源與熱量預覽），你覺得靠譜再按「一鍵匯入勾選的 X 項」，完全掌控資料庫潔淨度。
3. **新品時效角標（`NEW`）與自動退場**：
   - 剛入庫的新品在食物庫搜尋結果與該餐廳列表頂部顯示翡翠綠 `NEW` 標籤（保留 60 天），過期後自動轉為普通條目，保持清單新鮮感。
4. **冷卻防刷與共享省費機制**：
   - 同一家餐廳在 Cloudflare D1 中緩存 **24–72 小時**；不管你自己按幾次、或是 10 個朋友輪流按，只消耗 1 次聯網搜尋 AI Token，其餘全部免費毫秒返回！
5. **支援「自帶 Key」與「Cloudflare Worker 中轉」雙軌**：
   - 若用戶已設定自己的阿里雲百煉 Key，也能直接在 App 內開啟 `enable_search: true` 單店搜新品；若使用你的 Cloudflare Worker，則自動享 D1 全員緩存 + 限額保護。

---

## 四、分階段實施路線圖（實作確認後即可開跑）

| 階段 | 範圍 | 涉及檔案 |
| :--- | :--- | :--- |
| **Stage 1：Worker 聯網尋寶端點 + D1 緩存表** | 在 D1 新增 `discovered_menus` 緩存表；在 `cloudflare-worker/src/index.ts` 新增 `POST /menu/discover`（內嵌 SOP 規則、呼叫百煉 `enable_search: true`、Atwater 能量守恆過濾 + 歸一化去重） | `cloudflare-worker/schema.sql`, `cloudflare-worker/src/index.ts` |
| **Stage 2：App 端 AI 新品探索服務與本機去重** | 新建 `src/services/aiMenuDiscovery.ts`，支援走 Worker 緩存或直連百煉 `enable_search`，並在寫入前與本機 SQLite `foods` 做四重去重比對 | `src/services/aiMenuDiscovery.ts`, `src/db/database.ts` |
| **Stage 3：App 內一鍵觸發與預覽勾選 UI** | 在「個人 → 雲端食物庫熱更新」及「食物庫（選中某餐廳時）」加入 **「AI 搜該餐廳最新新品」** 按鈕與預覽勾選 Modal，一鍵寫入本地並即時可搜 | `app/(tabs)/food.tsx`, `app/(tabs)/settings.tsx`, `src/components/AiMenuDiscoveryModal.tsx` |

---

## 五、待您確認
1. 你同意先實裝這套 **「Stage 1–3：Cloudflare Worker + 百煉聯網搜尋 + App 內預覽勾選入庫」** 嗎？
2. 同時，我們前面規劃的 **Batch N2–N4（港式快餐／米線壽司／咖啡便利店 2026年10–12月真新品）**，你想先跑完 N2–N4 把底庫一次補滿，還是先做完這個 App 內一鍵 AI 自動搜新品功能？
