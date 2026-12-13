<div align="center">

<img src="assets/images/favicon.png" width="84" alt="BitePulse icon" />

# BitePulse

**Local-first nutrition and metabolic tracking with deterministic math.**

On-device SQLite WAL + FTS5 food index, dual BMR and 28-day adaptive TDEE engine,
multi-LLM meal vision and label OCR, and optional self-hosted Cloudflare D1 sync.

[![Release](https://img.shields.io/github/v/release/tonyso0428/BitePulse?label=release&color=10b981)](https://github.com/tonyso0428/BitePulse/releases)
[![Expo](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white)](app.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0%20strict-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![SQLite](https://img.shields.io/badge/SQLite-WAL%20%2B%20FTS5-003B57?logo=sqlite&logoColor=white)](src/db/client.ts)
[![Cloudflare](https://img.shields.io/badge/Sync-Cloudflare%20D1-F38020?logo=cloudflare&logoColor=white)](cloudflare-worker/README.md)

[Quick start](#quick-start) · [How it works](#how-it-works) · [Architecture](#architecture) · [Cloud Worker](#self-hosted-ai-proxy-and-d1-sync) · [Build APK](#building-the-android-apk) · **English** · [繁體中文](README.zh-HK.md) · [简体中文](README.zh-CN.md)

</div>

---

BitePulse is an offline-first mobile nutrition, workout, and body-composition tracker built with React Native 0.88, Expo SDK 58, and `expo-sqlite`. All food search, macro scaling, and metabolic calculations execute locally on the device in single-digit milliseconds. Cloud services are strictly opt-in: you bring your own vision model endpoint (Alibaba Bailian Qwen-VL, Google Gemini, or any OpenAI-compatible API) or point the app at a single self-hosted Cloudflare Worker for invite-gated AI inference and encrypted D1 backups.

- **6,400+ localized foods indexed in SQLite FTS5.** Covers Hong Kong chains (McDonald's HK, TamJai SamGor, Café de Coral, Fairwood, Maxim's MX, KFC, Subway, Sushiro, Saizeriya, 7-Eleven), two-dish rice, dim sum, Taiwan TFDA, China FCT, and Japan MEXT 2020 tables. Queries match across Traditional Chinese, Simplified Chinese, and English with `L1` (official), `L2` (lab/standard), and `L3` (structured estimate) confidence tags.
- **4+3 nutrient model with real restaurant modifiers.** Every entry tracks calories, protein, carbs, and fat alongside dietary fiber, sodium, and sugar. Hong Kong dining modifiers (`少飯` less rice, `走汁` no sauce, `走甜` unsweetened, drink swaps) compute portion-scaled macro and sodium deltas before logging, paired with an offline allergen-filtered recommender for remaining daily calories.
- **Metabolic math that respects body composition and calendar time.** Switches automatically between Katch-McArdle (when body fat % is recorded, with lean-mass protein bounds) and Mifflin-St Jeor. Weight trends use a strict 7-calendar-day moving average, and the 28-day Adaptive TDEE solver aligns intake against weight delta while discarding partial log days under `600 kcal`.
- **3-tier AI meal vision and net-weight label OCR.** Direct camera capture estimates multi-dish meals at conservative ~85th-percentile calorie bounds, with selectable scan depth (`Fast` / `Balanced` / `Deep Thinking`) to control latency and token spend. Nutrition-label OCR extracts per-100g facts plus package net weight in one pass.
- **Zero-lock-in data ownership.** Exports and re-imports 4-sheet `.xlsx` workbooks (`Daily Summary`, `Food Logs`, `Workout Logs`, `Weight Logs`) with duplicate protection, exports API-key-redacted JSON snapshots, syncs steps and active calories from Android Health Connect, and backs up to Cloudflare D1 four seconds after any local write.

---

## Quick start

```bash
git clone https://github.com/tonyso0428/BitePulse.git
cd BitePulse
npm install
npm test              # runs pure domain, SQL builder & architecture tests (Node 22+)
npm run typecheck     # runs TypeScript 6.0 strict check
npx expo start
```

Scan the QR code with an Expo development build, or press `a` to launch on an Android device or emulator. Native modules such as `react-native-health-connect` and camera barcode scanning require a compiled Android build (see [Building the Android APK](#building-the-android-apk)).

## How it works

### Metabolic and nutrition domain (`src/domain/`)

| Module | Behavior |
| :--- | :--- |
| [`bodyMetrics.ts`](src/domain/bodyMetrics.ts) | Enforces `[4%, 60%]` body-fat bounds, deduplicates same-day weigh-ins while preserving recorded body fat, and reconciles `user_profile` across routine weigh-ins, backdated entries, deletions, and restores without clobbering existing body-fat settings. |
| [`metabolism.ts`](src/domain/metabolism.ts) | Computes Mifflin-St Jeor or Katch-McArdle BMR, applies workout eat-back ratios (default `0.8` to offset wearable overestimation), calculates 7-calendar-day moving averages across sparse logs, and solves 28-day Adaptive TDEE (`7,700 kcal/kg`) plus target-date forecasts. |
| [`nutrition.ts`](src/domain/nutrition.ts) | Handles serving/gram scaling, `393.4 mg` salt-to-sodium conversion (`4.184 kJ/kcal`), and automatic detection of swapped sodium/sugar inputs (`sugar > 150g` with `sodium < 100mg`). |
| [`syncScheduler.ts`](src/domain/syncScheduler.ts) | Debounces background cloud pushes and evaluates committed store credentials lazily when the timer fires, preventing stale-token or post-logout writes. |

### Local-first persistence (`src/db/`)

BitePulse runs SQLite in `WAL` mode with `PRAGMA user_version` migrations and a whitelisted partial `UPDATE` builder ([`sqlHelpers.ts`](src/db/sqlHelpers.ts)), where `undefined` fields are omitted from generated SQL and explicit `null` values clear optional columns cleanly. Every repository write emits on an internal `DbMutationBus` ([`client.ts`](src/db/client.ts)), which schedules a debounced 4-second snapshot push when Cloudflare D1 sync is active.

## Architecture

```text
app/                        Expo Router screens (< 500 lines per file)
  (tabs)/                   Today Bento dashboard, Food FTS5 browser, Workout METs, Stats, Settings
  ai-assistant.tsx          Camera meal estimation & per-100g + net-weight label OCR
  scanner.tsx               EAN/UPC barcode scanner (local SQLite + Open Food Facts fallback)
src/
  domain/                   Zero-dependency metabolic, nutrition, body-metric & sync-scheduler core
  db/                       WAL client, user_version migrations, SQL builder & 6 domain repositories
  services/                 AI provider adapters, HK order modifiers, allergen recommender, Excel I/O
  stores/                   Zustand reactive state wired to DbMutationBus
  components/               Modular Today, Settings, SVG CalorieBarChart & WeightTrendChart views
cloudflare-worker/          Optional self-hosted AI invite proxy + PBKDF2/D1 cloud backup API
tests/                      Native Node TypeScript unit & architectural invariant suite
```

## Self-hosted AI proxy and D1 sync

You can use BitePulse completely offline or with a direct API key stored only in on-device SQLite. To share AI quota via invite codes or enable cross-device cloud backup on Cloudflare's free tier, deploy [`cloudflare-worker/`](cloudflare-worker/README.md):

1. Provision a Cloudflare Worker and D1 database (`bitepulse-sync`).
2. Store your upstream Alibaba Bailian or OpenAI-compatible key in Worker Secrets (`wrangler secret put DASHSCOPE_API_KEY`).
3. Sign in from **Settings -> Cloud Account & Auto Sync** in the app, or paste a `BITEPULSE-INVITE|https://...|CODE` bundle under **AI Engine Settings**.

## Building the Android APK

- **GitHub Actions (recommended, ~6-8 min `arm64-v8a` release APK):** Copy [`scripts/github-workflow-build-apk.yml`](scripts/github-workflow-build-apk.yml) to `.github/workflows/build-apk.yml` and trigger `workflow_dispatch`. The app includes an in-app GitHub Releases updater that checks for newer APKs on launch.
- **Expo EAS Build:**
  ```bash
  npx eas-cli login
  npm run build:android:apk
  ```

## Documentation

- [Core 2.0 Architecture Specification](docs/architecture-spec.md)
- [Product Requirements & Analysis](docs/product-analysis.md)
- [HK Restaurant Nutrition Discovery SOP](docs/ai-nutrition-discovery-sop.md)
- [Cloudflare Worker Deployment Guide](cloudflare-worker/README.md)

## Data sources and disclaimer

- Barcode product lookups fall back to [Open Food Facts](https://world.openfoodfacts.org/) under the Open Database License (ODbL 1.0).
- Regional food packs reference published nutrition tables from the Hong Kong Centre for Food Safety (CFS), official restaurant disclosures, Taiwan TFDA, China FCT, and Japan MEXT 2020.
- Nutritional figures and AI estimates are provided for personal tracking reference and do not constitute medical advice.
