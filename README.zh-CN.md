<div align="center">

<img src="assets/images/favicon.png" width="84" alt="BitePulse icon" />

# BitePulse

**本地优先、算法严谨的饮食营养与动态代谢追踪应用。**

内置 SQLite WAL + FTS5 毫秒级食物检索、双 BMR 公式与 28 日自适应 TDEE 引擎、
多模型 AI 视觉识餐与净重标签 OCR，以及可自建的 Cloudflare D1 云端自动备份。

[![Release](https://img.shields.io/github/v/release/tonyso0428/BitePulse?label=release&color=10b981)](https://github.com/tonyso0428/BitePulse/releases)
[![Expo](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white)](app.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0%20strict-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![SQLite](https://img.shields.io/badge/SQLite-WAL%20%2B%20FTS5-003B57?logo=sqlite&logoColor=white)](src/db/client.ts)
[![Cloudflare](https://img.shields.io/badge/Sync-Cloudflare%20D1-F38020?logo=cloudflare&logoColor=white)](cloudflare-worker/README.md)

[快速开始](#快速开始) · [核心机制](#核心机制) · [架构分层](#架构分层) · [自建云端与中转](#自建-ai-邀请码中转与-d1-云端同步) · [编译 APK](#编译独立-android-apk) · [English](README.md) · [繁體中文](README.zh-HK.md) · **简体中文**

</div>

---

BitePulse 是一款基于 React Native 0.88、Expo SDK 58 与 `expo-sqlite` 构建的本地优先（Local-First）饮食、运动与体态管理应用。所有食物检索、份量换算与代谢推演均在手机本地毫秒级完成，无需注册账号即可离线运行。云端能力采用自愿接入设计：你可以填入个人视觉模型 API Key（阿里云百炼 Qwen-VL、Google Gemini 或任意 OpenAI 兼容端点），或连接自建的 Cloudflare Worker 启用亲友邀请码中转与加密 D1 云端同步。

- **6,400+ 香港与亚洲本地食物库（SQLite FTS5 毫秒检索）。** 涵盖麦当劳 HK、谭仔三哥、大家乐、大快活、美心 MX、KFC、Subway、寿司郎、萨莉亚、7-Eleven、两餸饭、港式点心，以及台湾 TFDA、中国食物成分表与日本 MEXT 2020 官方数据。支持简繁英跨语系即时命中，并标注 `L1`（官方公开）、`L2`（标准成分库）与 `L3`（结构化估算）可信度分级。
- **4+3 七项营养模型与港式点餐加扣项。** 同步追踪热量、蛋白质、碳水、脂肪与膳食纤维、钠、糖。针对港式碟头饭、米线及茶饮支持“少饭、走汁、走甜、转饮品”等点餐选项，按实际份量倍率即时换算热量与钠糖增减；另附带支持海鲜、坚果、乳制品等过敏原排除的“剩余热量吃什么？”零延迟本地推荐。
- **结合体脂率与真实日历窗的代谢算法。** 填入体脂率时自动切换为 Katch-McArdle 瘦体重公式（并按瘦体重收敛高体脂减脂期蛋白上限），未填时采用标准 Mifflin-St Jeor 公式。体重趋势采用严格“近 7 个自然日”移动平均线，28 日自适应真实 TDEE 校准会自动对齐日期区间并剔除 `< 600 kcal` 的未记完日期。
- **三档深度 AI 拍照识餐与自动净重标签 OCR。** 相机直拍餐点采用保守（约 85 分位）热量推算，提供“极速 / 标准 / 深度思考”三档切换以兼顾响应速度与 Token 成本；拍摄常见的“每 100g”营养标签时可自动识别包装净重（g/ml）并换算整包摄入量。
- **完整数据主权与跨设备同步。** 支持四工作表 `.xlsx` 电子表格双向导出与防重复导入（每日汇总、饮食明细、运动明细、体重记录）、API Key 自动脱敏的 JSON 快照、Android Health Connect 手表步数防重复同步，以及本地写入 4 秒后自动防抖备份至 Cloudflare D1。

---

## 快速开始

```bash
git clone https://github.com/tonyso0428/BitePulse.git
cd BitePulse
npm install
npm test              # 运行纯函数领域、动态 SQL 与架构行数测试（Node 22+）
npm run typecheck     # 运行 TypeScript 6.0 严格类型检查
npx expo start
```

使用 Expo Development Build 扫描二维码，或按 `a` 在 Android 真机／模拟器启动。`react-native-health-connect` 手表同步与相机条码扫描需使用原生编译的 Android APK（见下方 [编译独立 Android APK](#编译独立-android-apk)）。

## 核心机制

### 纯函数代谢与营养核心（`src/domain/`）

| 模块 | 职责说明 |
| :--- | :--- |
| [`bodyMetrics.ts`](src/domain/bodyMetrics.ts) | 严格校验 `[4%, 60%]` 体脂率区间、单日体重自动去重并保留有效体脂，按操作意图（日常记录、删除、Excel 导入、云端还原）对账 `user_profile`，杜绝日常记体重或补记旧体重覆盖现有体脂与最新体重。 |
| [`metabolism.ts`](src/domain/metabolism.ts) | 计算 Mifflin-St Jeor / Katch-McArdle BMR、应用运动消耗折算比例（默认 `0.8` 抵消穿戴设备高估）、计算稀疏记录下的 7 自然日均线，以及反推 28 日自适应 TDEE（`7,700 kcal/kg`）与目标达成日预测。 |
| [`nutrition.ts`](src/domain/nutrition.ts) | 处理份数与克数换算、`393.4 mg` 盐转钠系数（`4.184 kJ/kcal`），以及“钠／糖填反”（`糖 > 150g` 且 `钠 < 100mg`）自动检测保护。 |
| [`syncScheduler.ts`](src/domain/syncScheduler.ts) | 负责后台云端备份防抖排程，在计时器触发当下延迟读取最新已提交的 Store 凭证，防止旧 Token 或登出后残留写入。 |

### 本地优先持久化层（`src/db/`）

SQLite 默认启用 `WAL` 模式、通过 `PRAGMA user_version` 管理结构迁移，并以列白名单动态更新器（[`sqlHelpers.ts`](src/db/sqlHelpers.ts)）生成部分 `UPDATE` 语句：`undefined` 字段完全不进入 SQL，显式 `null` 则精准清空选填字段。所有 Repository 写入均通过 `DbMutationBus`（[`client.ts`](src/db/client.ts)）广播，自动驱动 4 秒防抖的 Cloudflare D1 云端备份。

## 架构分层

```text
app/                        Expo Router 路由页面（单文件严格 < 500 行）
  (tabs)/                   今日 Bento 仪表盘、FTS5 食物库、运动 MET、统计趋势、个人设置
  ai-assistant.tsx          相机拍照识餐 & 每 100g + 自动净重营养标签 OCR
  scanner.tsx               EAN/UPC 条码扫描（本地 SQLite + Open Food Facts 兜底）
src/
  domain/                   零外部依赖的代谢、营养、体态对账与同步排程纯函数核心
  db/                       WAL 连接、user_version 迁移、动态 SQL 生成器与 6 个领域 Repo
  services/                 多引擎 AI 适配器、港式点餐加扣项、过敏原推荐引擎、Excel 导入导出
  stores/                   接入 DbMutationBus 的 Zustand 响应式状态层
  components/               模块化首页、设置分区与 SVG 柱状图／双折线图组件
cloudflare-worker/          可选自建的亲友 AI 邀请码中转 + PBKDF2/D1 云端备份服务
tests/                      Node 原生 TypeScript 单元测试与架构约束测试
```

## 自建 AI 邀请码中转与 D1 云端同步

BitePulse 可完全离线使用，或直接填入仅存于本机 SQLite 的个人 API Key。若希望通过邀请码分享 AI 额度给亲友，或在 Cloudflare 免费额度上开启跨手机自动云端备份，可部署 [`cloudflare-worker/`](cloudflare-worker/README.md)：

1. 创建免费 Cloudflare Worker 与 D1 数据库（`bitepulse-sync`）。
2. 将阿里云百炼或 OpenAI 兼容 API Key 存入 Worker Secret（`wrangler secret put DASHSCOPE_API_KEY`）。
3. 在 App“个人 -> 云端账号与自动同步”登录账号，或在“AI 营养引擎设置”粘贴 `BITEPULSE-INVITE|https://...|CODE` 邀请字串。

## 编译独立 Android APK

- **GitHub Actions 云端编译（推荐，约 6–8 分钟产出 `arm64-v8a` 正式版 APK）：** 将 [`scripts/github-workflow-build-apk.yml`](scripts/github-workflow-build-apk.yml) 复制至 `.github/workflows/build-apk.yml` 并手动触发 `workflow_dispatch`。App 启动时也会自动检查 GitHub Releases 是否有新版 APK 可供一键下载更新。
- **Expo EAS 编译：**
  ```bash
  npx eas-cli login
  npm run build:android:apk
  ```

## 项目文档

- [Core 2.0 架构设计规范](docs/architecture-spec.md)
- [产品需求分析与规划报告](docs/product-analysis.md)
- [香港连锁餐厅新品发掘与营养推敲 SOP](docs/ai-nutrition-discovery-sop.md)
- [Cloudflare Worker 部署指南](cloudflare-worker/README.md)

## 数据来源与免责声明

- 条码商品兜底查询来源于 [Open Food Facts](https://world.openfoodfacts.org/)（依 Open Database License, ODbL 1.0 授权使用）。
- 本地餐饮与食材数据参考香港食物安全中心（CFS）、连锁品牌公开营养表、台湾 TFDA、中国食物成分表及日本 MEXT 2020 标准数据库。
- 本应用所有计算结果与 AI 估算仅供日常健康管理参考，不构成医疗或临床营养意见。
