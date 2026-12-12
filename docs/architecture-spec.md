# BitePulse Core 2.0：全量代碼審查與高擴展性長期架構規格書 (Spec)

**審查與設計日期**：2026-12-12  
**定位**：從「功能堆疊原型」升級為「**高內聚、四層解耦、零漏同步、算法全測試覆蓋**」的長期產品級架構（**BitePulse Core 2.0**），確保日後新增任何身體指標、微量營養素、AI 能力、穿戴裝置或雲端功能時，只需在單一職責模組擴充，永不再出現「改一處壞三處」或「2,000 行單體檔案改不動」的技術債。

---

## 一、 現有架構的四大結構性病根（為何小 Bug 會反覆出現？）

透過全倉 45 個檔案（18,500 行）逐行審查，所有表面 Bug（包含體脂率消失、首頁顯示最舊體重、雲端漏同步、分包更新不覆蓋等 18 項問題）背後其實源自 **4 個底層架構缺陷**：

1. **手寫位置參數 SQL + 零散 `ALTER TABLE` 遷移（最易漏欄位）**
   - 現狀：`database.ts` 裡每加一個欄位，必須手動同步修改 `CREATE TABLE`、`PRAGMA table_info` 檢查、`updateUserProfile` 的 **26 個 `?` 位置參數**、`importAllDataFromJson` 的位置參數。只要漏改一處（例如 `importAllDataFromJson` 漏了 `dietary_exclusions` 和 `confidence_tier`），資料就會靜默丟失。
2. **頁面直接跨層寫 SQLite，缺乏統一「資料變更事件匯流排（Mutation Bus）」**
   - 現狀：有的操作走 `useAppStore`，有的頁面（`food-detail`、`food-editor`、`scanner`、`profile-setting`）直接呼叫 `database.ts`，且必須在每個函數結尾「人腦記得」加 `scheduleAutoCloudSync`。結果 `patchProfile`（改體脂率/目標/忌口）、複製昨日餐次、套用套餐全部漏了雲端同步！
3. **業務規則與 SQL 耦合，缺乏「單一真相領域層（Pure Domain Layer）」**
   - 現狀：`weight_logs` 與 `user_profile.current_weight_kg / body_fat_pct` 的同步規則散落在 `useAppStore.ts`（預設傳 `null`）與 `database.ts`（判斷 `!== undefined`），導致每次記體重就把體脂率抹成 `NULL`，補記歷史體重也會覆蓋當前最新體重；且 `tdee.ts` 等算法沒有任何自動化單元測試保護。
4. **超大型單體檔案（Monolithic God Files）**
   - `app/(tabs)/index.tsx` 膨脹至 **2,130 行**、`src/db/database.ts` 膨脹至 **1,917 行**、`app/profile-setting.tsx` 膨脹至 **1,279 行**。狀態、樣式、SQL 與彈窗全部塞在同一檔案，任何新功能都會增加狀態衝突風險。

---

## 二、 逐行審查揪出的 18 項具體缺陷（將在本工程 100% 根除）

### A. 身體數據與體脂率生命週期（6 項）
- **A1 [CRITICAL]**：`useAppStore.logWeight` 預設 `bodyFatPct = null` + `addWeightLog` 判斷 `!== undefined`，導致每次在趨勢頁記體重都將 `user_profile.body_fat_pct` 強制抹除為 `NULL`，Katch-McArdle 公式失效。
- **A2 [HIGH]**：`logWeight` 誤用首頁日曆 `selectedDate` 且無條件覆蓋 `current_weight_kg`（補記歷史體重會蓋掉今天體重）；`weight_logs` 未按 `log_date` 唯一化，同日記多次會重複插入。
- **A3 [HIGH]**：`getWeightLogs` 為 `DESC` 倒序（`[0]` 最新），但首頁 `index.tsx:177` 誤取 `weightLogs[length - 1]`（顯示最舊體重）。
- **A4 [CRITICAL]**：`patchProfile` 等設定修改未觸發 `scheduleAutoCloudSync`，雲端快照長期停留在舊的 `body_fat_pct: null`。
- **A5 [HIGH]**：`importAllDataFromJson` 漏還原 `dietary_exclusions`、`confidence_tier`、`source_ref`，且未執行 `rebuildFoodsFts`；`importExcelRecords` 匯入體重/體脂後未同步回 `user_profile`。
- **A6 [MEDIUM]**：`profile-setting.tsx` 未校驗體脂率合理區間（4%–60%）、未顯示當前啟用的 BMR 公式、硬編碼 `v0.1.0`；`onboarding.tsx` 缺 `very_active` 與選填體脂率。

### B. 代謝與營養算法精準度（6 項）
- **B1 [HIGH]**：`calculateWeightMovingAverage` 取「前 7 筆陣列元素」而非「近 7 個自然日 `[date - 6d, date]`」，斷更後嚴重滯後，同日多筆時加倍權重並導致 `WeightTrendChart` 重複 `key`。
- **B2 [HIGH]**：`calculateAdaptiveTDEE` 的飲食視窗（近 28 天）與體重視窗（近 28 筆，可能橫跨 80 天）錯位，且未排除 `< 600 kcal` 的明顯漏記日（如只記一杯咖啡）。
- **B3 [MEDIUM]**：填入體脂率後，高體脂用戶的蛋白質目標仍按「總體重 × 1.8g」而非瘦體重（`LBM`）計算，導致蛋白質目標過高。
- **B4 [MEDIUM]**：統計頁 `CalorieBarChart` 一律用靜態 `base_calories` 判定超標，未計入當日運動折算回饋（`workout_calories × ratio`），與首頁圓環判定矛盾。
- **B5 [MEDIUM]**：`getWeightLogs(60)` 截斷導致超過 60 天後「起點體重」漂移；`stats.tsx` 頂部 `localInsight` 未隨所選 `7d / 14d / 30d` 區間連動。
- **B6 [MEDIUM]**：`orderModifiers.ts` 的港式客製（如少飯 `-95 kcal`）未隨份數倍率（如 `2 份`）等比縮放。

### C. SQLite 資料完整性與日常體驗（6 項）
- **C1 [HIGH]**：`importFoodPack` 用 `INSERT OR IGNORE`，導致日後更新數據包無法修正既有菜品營養值（應改用 `ON CONFLICT(id) DO UPDATE` 並保留 `is_pinned`、`use_count`、`created_at`）。
- **C2 [MEDIUM]**：`saveCustomFood` 用 `INSERT OR REPLACE`，編輯食物時把常吃次數 `use_count` 清零。
- **C3 [MEDIUM]**：App 跨午夜常駐背景切回前景時，`selectedDate` 卡在昨天。
- **C4 [MEDIUM]**：複製昨日餐次、套用/刪除組合餐、收藏/編輯自訂食物漏觸發雲端自動同步。
- **C5 [LOW]**：`openFoodFacts.ts` 食鹽轉鈉係數為 `400`（全站標準為 `393.4`），且用 `> 0` 判斷欄位存在性對零卡無糖飲品不嚴謹。
- **C6 [ARCHITECTURE]**：`index.tsx`（2,130 行）、`database.ts`（1,917 行）、`profile-setting.tsx`（1,279 行）急需模組化拆解並建立自動化測試防線。

---

## 三、 BitePulse Core 2.0 四層目標架構設計

```mermaid
flowchart TD
    subgraph L4["Layer 4: Focused UI Screens & Section Components (< 500 lines/file)"]
        Today["app/(tabs)/index.tsx (~420L)"]
        TodayMods["src/components/today/* (HeroNutritionCard, MealTimelineCard, FoodLogDetailModal, QuickFoodEntryModal)"]
        Profile["app/profile-setting.tsx (~180L)"]
        ProfileSecs["src/components/settings/* (BodyProfileSection, GoalsSection, AiEngineSection, CloudSyncSection, BackupSection, AboutSection)"]
        OtherTabs["food.tsx / workout.tsx / stats.tsx / food-detail.tsx / ai-assistant.tsx"]
    end

    subgraph L3["Layer 3: Reactive Store & App Lifecycle"]
        Store["src/stores/useAppStore.ts"]
        Lifecycle["app/_layout.tsx (Midnight Date Rollover + 3h Silent Watch Sync + Mutation Listener)"]
    end

    subgraph L2["Layer 2: Modular SQLite Repositories + Versioned Migrations + Mutation Bus"]
        Client["src/db/client.ts (WAL Connection + PRAGMA user_version Runner + DbMutationBus)"]
        Mig["src/db/migrations.ts (Declarative v1..vN Schema Migrations)"]
        SqlHelp["src/db/sqlHelpers.ts (Whitelisted Dynamic Partial UPDATE Builder)"]
        Repos["src/db/repos/* (profileRepo, weightRepo, foodRepo, logRepo, statsRepo, backupRepo)"]
        Barrel["src/db/database.ts (Clean Public Barrel Facade)"]
    end

    subgraph L1["Layer 1: Pure Zero-Dependency Domain & Math Core (100% node --test Verified)"]
        Meta["src/domain/metabolism.ts (BMR, LBM Macros, 7d Calendar Avg, Windowed Adaptive TDEE, Forecast)"]
        Nutri["src/domain/nutrition.ts (Scaling, Order Modifiers, Unit Conversions, Sanity Guards)"]
        Body["src/domain/bodyMetrics.ts (Weight <-> Profile Single-Truth Reconciliation Rules)"]
        Rec["src/domain/recommendations.ts (Allergen Filter & Macro-Gap Scorer)"]
    end

    Today --> TodayMods
    Profile --> ProfileSecs
    L4 --> L3
    L3 --> Barrel
    L3 --> L1
    Barrel --> Repos
    Repos --> Client
    Repos --> SqlHelp
    Repos --> L1
    Client --> Mig
    Client -. "emitDbMutation() -> Auto 4s Cloud Sync" .-> L3
```

### 四大核心架構機制（確保未來擴充「零阻力、少 Bug」）

1. **宣告式版本遷移引擎（`PRAGMA user_version` + `src/db/migrations.ts`）+ 動態白名單 `UPDATE`（`src/db/sqlHelpers.ts`）**
   - 未來新增任何設定欄位或資料表：只需在 `migrations.ts` 加一段 `version: N` SQL，並在 `USER_PROFILE_COLUMNS` 白名單加一個欄位名。
   - `updateUserProfile(patch)` 自動根據 `patch` 裡實際傳入的鍵生成參數化 `UPDATE`（未傳入的欄位**絕對不會被觸碰或覆寫為 `NULL`**；明確傳入 `{ body_fat_pct: null }` 時才會清空），徹底消滅 26 個 `?` 對齊錯誤！
2. **資料庫級別「變更事件匯流排（`DbMutationBus`）」**
   - 所有寫入 Repository（`profileRepo`、`weightRepo`、`foodRepo`、`logRepo`、`backupRepo`）在寫入完成後統一呼叫 `emitDbMutation(scope)`。
   - `useAppStore` 只需在啟動時訂閱一次 `onDbMutation`：任何用戶資料變更（無論來自哪個頁面或未來新增的功能）**100% 自動觸發 4 秒防抖雲端 D1 同步**（匯入雲端備份本身標記 `source: 'cloud_pull'` 免迴圈觸發），永遠不再漏同步！
3. **`user_profile` ↔ `weight_logs` 單一真相契約（`src/domain/bodyMetrics.ts` + `weightRepo.ts`）**
   - `weight_logs` 建立 `UNIQUE(log_date)` 唯一索引（遷移時自動合併歷史同日重複記錄，保留當日最新體重與非空體脂率）。
   - **鐵律 1（防抹除）**：日常只記體重（未填體脂率）時，`body_fat_pct` 傳 `undefined`，`user_profile.body_fat_pct` **原封不動保留**。
   - **鐵律 2（防倒退）**：補記過去日期的體重時，`user_profile.current_weight_kg` 始終取 `weight_logs` 中**日期最新（`MAX(log_date)`）**的一筆，絕不被舊日期覆蓋。
   - **鐵律 3（雙向同步）**：在「編輯身體資料」修改目前體重或體脂率時，自動同步 Upsert 今日的 `weight_logs`（反之亦然），讓首頁、趨勢頁、設定頁永遠 100% 一致。
4. **純函數領域層（`src/domain/*`）+ Node v26 原生零依賴測試防線（`npm test`）**
   - 所有代謝、營養換算、點餐客製、體重均線、體脂對帳規則全部抽入無 React Native / Expo 依賴的 `src/domain/*` 純 TypeScript 模組。
   - 直接用 Node v26 內建 `node --test tests/*.test.ts` 毫秒級執行完整數學與邊界測試，不裝 Jest、不膨脹 `node_modules`、不影響 APK 編譯速度。

---

## 四、 相容性與安全承諾

- **本機資料 100% 無損平滑升級**：現有手機上的 `bitepulse.db` 升級安裝新版 APK 後，遷移引擎會自動補齊 `UNIQUE(log_date)` 並將 `user_version` 推進至最新，所有歷史飲食、自訂食物、運動、體重、飲水、雲端登入 Token 100% 保留。
- **雲端 D1 快照 100% 相容**：維持 `schema_version: 1` JSON 結構向後相容，舊快照可無縫還原並自動補建 FTS5 索引與同步體脂率。
