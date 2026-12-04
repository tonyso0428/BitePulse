# BitePulse

🌐 [繁體中文](README.md) | **English** | [简体中文](README.zh-CN.md)

> A local-first mobile app for daily diet logging, workout tracking, and personalized AI weight-management insights.

---

## Overview

**BitePulse** is designed to deliver a faster, cleaner, and more accurate daily nutrition and fitness tracking experience. Built around real-world friction points in existing calorie trackers, it focuses on **Hong Kong local restaurant & convenience store databases, seamless Traditional/Simplified Chinese search, complete nutrition tracking (Calories & Macros + Fiber, Sodium, Sugar), pinned & categorized custom foods, serving-first barcode scanning with OCR fallback, and AI-powered custom-range reviews**.

- **Platform Strategy**: **Android-first**, with full cross-platform **iOS** readiness
- **Tech Stack**: React Native + Expo (TypeScript) + Expo SQLite (Local-First)
- **Language & UI**: Default **Traditional Chinese (HK)** with switchable **English** and **Simplified Chinese**, plus cross-script (TC/SC) search; clean, bright card-based daily UI
- **AI & Wearable Integration**: Powered by **Google Gemini API** (meal photo recognition, nutrition label OCR, periodic coaching) and **Android Health Connect** (syncing steps & workouts from Mi Fitness / Redmi Watch)

---

## Planned Highlights

- **Dynamic Goal & TDEE Engine**: Calculates daily calories, TDEE, and "4+3" nutrition targets from height, weight, activity level, body fat (optional), and goal (fat loss / muscle gain / recomp / maintenance), recalculating automatically as weight updates
- **"4+3" Nutrition Model**: Tracks **Calories, Protein, Carbs, Fat** alongside **Dietary Fiber, Sodium (mg), and Sugar (g)**
- **Hong Kong Local Database & TC/SC Search**: Preloaded chains and local staples (Fairwood, Café de Coral, Maxim's MX, TamJai SamGor, TamJai Yunnan Mixian, McDonald's HK, Saizeriya HK, Yoshinoya HK, 7-Eleven, Circle K, etc.) with unified Traditional/Simplified search
- **Frictionless Custom & Saved Foods**: Pin favorites, organize by custom folders/tags, sort by frequency, and flag one-off entries—built on dedicated screens to avoid accidental bottom-sheet dismissal
- **Serving-First Barcode Scanner + Label OCR**: Defaults to per-serving intake with instant toggle to `100g`; when a Japanese or imported barcode is missing, snap the nutrition label to auto-extract all 7 nutrients and bind the barcode locally
- **Flexible Workout Logging**: Log by activity + duration or enter burned calories (`kcal`) directly, with configurable calorie burn eat-back ratio (`0% / 50% / 100%`)
- **Custom-Range Analytics & AI Coaching**: Analyze any custom date range with a 7-day moving average weight trend and actionable AI dietary feedback

---

## Roadmap

- [x] Initialize GitHub repository and trilingual README
- [x] Finalize tech stack (React Native + Expo + TypeScript + SQLite) and architecture blueprint
- [x] Complete product analysis & pain-point breakdown ([Product Analysis Report](docs/product-analysis.md))
- [ ] **Phase 1 (Core MVP)**: Dynamic TDEE & 4+3 dashboard, HK chain seed DB with TC/SC search, pinned/categorized custom foods, serving-first barcode scanning, dual-mode workouts, 7-day weight trend, and JSON backup
- [ ] **Phase 2 (AI Features)**: Gemini meal photo recognition (full 7 nutrients), nutrition label OCR, AI estimation for new restaurant items, custom-range stats & AI review advice
- [ ] **Phase 3 (Wearables & Polish)**: Android Health Connect sync, meal presets, copy-yesterday quick log, water tracking, adaptive TDEE

---

## Documentation

- [Product Analysis & Planning Report (Chinese)](docs/product-analysis.md)

## Changelog

- **2026-12-04**: Initialized the **BitePulse** repository, finalized product analysis and technical architecture, and added trilingual READMEs (TC / EN / SC).
