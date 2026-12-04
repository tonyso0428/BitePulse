# BitePulse 免費 Cloudflare Worker AI 中轉代理

讓身邊親友**無需註冊阿里雲或設定 API Key**，只需填入你的中轉網址與專屬邀請碼即可使用 AI 拍照識餐、營養標籤 OCR 與週期建議，並自動限制每人每日使用次數。

## 5 分鐘免費部署步驟

1. **登入 Cloudflare**（免費方案每日提供 100,000 次請求，親友團綽綽有餘）：
   ```bash
   cd cloudflare-worker
   npx wrangler login
   ```

2. **（可選，推薦）建立 KV 命名空間以精準持久計算每日額度**：
   ```bash
   npx wrangler kv namespace create QUOTA_KV
   ```
   將輸出的 `id` 貼到 `wrangler.jsonc` 中的 `kv_namespaces` 區塊並取消註解。

3. **設定安全密鑰（不會進 Git，也不會暴露在 App 內）**：
   ```bash
   npx wrangler secret put DASHSCOPE_API_KEY
   # 貼上你的阿里雲百煉 API Key

   npx wrangler secret put INVITE_CODES
   # 輸入給朋友們的邀請碼，逗號分隔，例如：INVITE2026,VIP88,FRIEND66
   ```

4. **一鍵部署**：
   ```bash
   npx wrangler deploy
   ```
   部署完成後會獲得一個網址，例如：`https://bitepulse-ai-proxy.<你的子網域>.workers.dev`。

5. **分享給朋友**：
   把下面這段「一鍵導入碼」發到微信 / WhatsApp，朋友在 BitePulse **個人 → AI 引擎設定 → 親友邀請碼模式** 貼上即可立刻使用：
   ```
   BITEPULSE-INVITE|https://bitepulse-ai-proxy.<你的子網域>.workers.dev/v1|ALEX88
   ```
