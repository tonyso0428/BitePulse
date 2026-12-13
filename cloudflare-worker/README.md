# BitePulse 免費 Cloudflare Worker（雲端資料庫同步 + AI 邀請碼中轉）

同一個免費 Cloudflare Worker 同時支援兩大能力（香港邊緣節點極速直連）：
1. **雲端帳號與自動資料同步（Cloudflare D1）**：每個帳號各自獨立雲端空間（PBKDF2 加鹽雜湊密碼），換手機或重裝新版 APK 登入即 3 秒還原全部飲食、運動、體重、飲水、打卡與自訂食物。
2. **親友免費 AI 中轉代理**：百煉 API Key 安全存於 Worker Secret，親友憑邀請碼限額使用。

## 5 分鐘免費部署步驟

1. **建立 Cloudflare D1 雲端資料庫**：
   ```bash
   cd cloudflare-worker
   npx wrangler d1 create bitepulse-sync
   ```
   將輸出的 `database_id` 貼進 `wrangler.jsonc` 中的 `d1_databases` 區塊並取消註解。

2. **初始化遠端資料表**：
   ```bash
   npx wrangler d1 execute bitepulse-sync --remote --file=./schema.sql
   ```

3. **（可選）設定 AI 邀請碼中轉密鑰與私有註冊保護**：
   ```bash
   npx wrangler secret put DASHSCOPE_API_KEY
   npx wrangler secret put INVITE_CODES
   # 選填：若不希望公開開放在你的私有 Worker 註冊新雲端帳號，可設定註冊保護碼
   npx wrangler secret put SYNC_REGISTER_CODE
   ```

4. **一鍵部署上線**：
   ```bash
   # 可複製一份 wrangler.local.jsonc（已被 .gitignore 忽略）填入真實 database_id / kv id 後部署：
   npx wrangler deploy -c wrangler.local.jsonc
   ```
   部署後獲得網址（例如 `https://bitepulse-ai-proxy.<你的子網域>.workers.dev`），填入 BitePulse App **個人 → 雲端帳號與同步** 即可註冊登入並開啟自動雲端備份！
