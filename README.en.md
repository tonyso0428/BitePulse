# BitePulse

🌐 [繁體中文（香港）](README.md) | **English** | [简体中文](README.zh-CN.md)

> A **Local-First** diet, workout, and AI-assisted nutrition tracking app built for sustainable fat loss, lean bulking, and everyday health management.
> 100% Offline SQLite · 6,400+ Hong Kong & Asian Food Database · Multi-Provider AI Photo & Nutrition Label OCR · Multi-Sheet Excel (`.xlsx`) Export.

---

## Key Features

- **Emerald Bento 2.0 Dashboard**
  - **Swipeable 8-Week Calendar Strip**: Auto check-in dots for logged days, streak tracking, and one-tap jump back to today.
  - **No-Shame Calorie Ring & "4+3" Nutrition Model**: Tracks **Calories, Protein, Carbs, Fat** alongside **Fiber, Sodium, and Sugar**. Swipe horizontally right inside the Hero card to flip between Macros and Health Limits, with gentle amber indicators instead of harsh red alerts.
  - **Thumb-Zone 3 Core Quick Actions**: Direct-camera **AI Photo Scan**, **Log Food**, and **Log Workout** with tactile haptic feedback (`expo-haptics`).
  - **Low-Friction Daily Logging**: Hydration tracker, collapsible meal timeline, tap any logged entry to adjust quantity in place, copy yesterday's meal, and reusable meal presets.
- **6,400+ Hong Kong & Asian Food Database (SQLite FTS5)**
  - Covers McDonald's HK, TamJai SamGor, Café de Coral, Fairwood, Maxim's MX, KFC, Subway, Starbucks, Sushiro, Yoshinoya, Saizeriya, 7-Eleven, Circle K, HK two-dish rice, dim sum, TFDA/Chinese Food Composition staples, and the Japan MEXT 2020 official database.
  - **Cross-Script Search**: Search seamlessly in Traditional Chinese, Simplified Chinese, or English.
  - **8-Tile Swipeable Restaurant Picker**: Bundled with 32 real brand logos and custom color-coded badges; minimal list cards keep browsing clean, while the detail screen provides full 7-nutrient editing, deletion, and `0.5x / 1x / 1.5x / 2x` quick-serving presets.
  - **Over-the-Air Data Pack Sync**: Pull updated food packs from GitHub Raw with automatic offline bundled fallback.
- **Multi-Provider AI Vision, OCR & Invite-Code Proxy**
  - Launches the native camera directly for meal photo recognition or nutrition-label OCR, automatically resizing images before extracting all 7 nutrients.
  - Supports **Alibaba Cloud Model Studio (`qwen3.8-flash`)**, **Google Gemini**, any **OpenAI-compatible vision endpoint**, and a built-in **Cloudflare Worker Invite-Code Proxy** (so friends can use AI with daily quotas without setting up their own API keys).
- **Workouts & Adaptive Trends**
  - **26-Activity MET Workout Library** (with `15 / 30 / 45 / 60 min` quick pills) + direct calorie input, plus customizable workout calorie feedback ratio (default `80%`, `0–100%`).
  - **7-Day Moving Average Weight SVG Chart**, **Adaptive Real TDEE Calibration**, **zero-latency local insight banner**, and **AI period coaching**.
- **Full Data Ownership & Export**
  - **Multi-Sheet Excel (`.xlsx`) Export**: Generates 4 sheets (`Daily Summary`, `Food Logs`, `Workout Logs`, `Weight Logs`) for today, last 30 days, any custom date range, or all history.
  - Full JSON backup & restore (API keys automatically stripped on export).
  - **System / Light / Dark Mode** and trilingual UI (**zh-HK / zh-CN / English**).

---

## Tech Stack

- **Framework**: React Native 0.88 + Expo SDK 58 + TypeScript + Expo Router
- **Local Storage & State**: `expo-sqlite` (with FTS5 full-text search) + Zustand
- **Native Modules**: `expo-camera`, `expo-image-picker`, `expo-image-manipulator`, `expo-haptics`, `expo-file-system`, `expo-sharing`, `react-native-svg`, `xlsx`, `i18next`
- **AI & Proxy**: Alibaba Cloud Model Studio (OpenAI-compatible) / `@google/genai` / Cloudflare Workers ([cloudflare-worker/](cloudflare-worker/README.md))

---

## Getting Started

### 1. Local Development
```bash
git clone https://github.com/tonyso0428/BitePulse.git
cd BitePulse
npm install
npx expo start
```

### 2. Build Standalone Android APK
- **Option A (Recommended — Free & No Queue)**: Use the GitHub Actions workflow template ([scripts/github-workflow-build-apk.yml](scripts/github-workflow-build-apk.yml)) to compile `app-release.apk` in ~6–8 minutes on `ubuntu-latest`.
- **Option B (Expo EAS Cloud Build)**:
  ```bash
  npx eas-cli login
  npm run build:android:apk
  ```

### 3. Deploy Free Cloudflare Worker AI Proxy (Optional)
See [cloudflare-worker/README.md](cloudflare-worker/README.md) to keep your upstream API key safely in Cloudflare Secrets and issue daily-limited invite codes to friends.

---

## Documentation

- [Product Analysis & Roadmap](docs/product-analysis.md)
- [Competitive Research & Front-Step Report](docs/front-step-report.md)
- [Middle-Step Health Check Report](docs/middle-step-report.md)
- [6,400+ Full Food & HK Chain Database Plan](docs/full-food-database-plan.md)
- [UI/UX 2.0 Redesign Plan](docs/ui-ux-v2-plan.md)

---

## Privacy & Disclaimer

- BitePulse is **Local-First**: all food, workout, water, and weight records live solely in your device's local SQLite database with no account tracking or analytics.
- Data is sent over the network only when you explicitly trigger AI photo/OCR analysis, period coaching, or food pack updates.
- Nutrition and TDEE calculations are for everyday fitness reference only and do not constitute medical advice.
