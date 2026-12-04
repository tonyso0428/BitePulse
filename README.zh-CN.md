# BitePulse

🌐 [繁體中文（香港）](README.md) | [English](README.en.md) | **简体中文**

> 一款专为日常减脂、增肌与健康管理打造的 **本地优先（Local-First）** 饮食记录、运动追踪与 AI 视觉营养管理 App。
> 100% 离线 SQLite 存储 · 6,400+ 香港／亚洲本地食物库 · 多引擎 AI 拍照识餐与标签 OCR · 多工作表 Excel (`.xlsx`) 导出。

---

## 核心亮点

- **清爽翡翠绿 Bento 2.0 仪表盘**
  - **可左右滑动 8 周微日历**：每日自动打卡绿点、连续打卡天数统计与一键「回今天」。
  - **无羞耻感热量环 + 4+3 完整营养模型**：同时追踪 **卡路里、蛋白质、碳水、脂肪** 与 **膳食纤维、钠、糖**，主卡片支持**左右横滑**切换两组营养指标，超标采用温和琥珀色提示而非刺眼警报红。
  - **单手拇指热区 3 大核心按钮**：**拍照识餐（直开相机）**、**记录饮食**、**记录运动** 一按即达，全站整合细腻触觉反馈（Haptics）。
  - **高频低摩擦记录**：今日饮水打卡、可折叠餐次时间轴、点击已记饮食直接微调份量、一键复制昨日餐次、组合餐模板。
- **6,400+ 香港与亚洲本地食物库（SQLite FTS5 毫秒检索）**
  - 覆盖麦当劳 HK、谭仔三哥、大家乐、大快活、美心 MX、KFC、Subway、Starbucks、寿司郎、吉野家、萨莉亚、7-Eleven、OK 便利店、两餸饭、港式点心、台湾 TFDA／中国食物成分表基础食材与日本 MEXT 2020 官方食物库。
  - **简繁互通搜索**：输入简体、繁体或英文均可即时命中。
  - **按餐厅选择 8 格大图弹窗**：内置 32 个真实品牌 Logo 与专属色徽章，左右滑动翻页筛选；列表卡片极简通透，点进详情页支持 7 项完整营养编辑、删除与 `0.5 / 1 / 1.5 / 2 份` 快选。
  - **云端热更新**：一键从 GitHub Raw 同步最新分包与每月新品餐单，离线时自动回退至内置数据包。
- **多引擎 AI 视觉识餐、营养标签 OCR 与亲友中转**
  - 点击「拍照识餐」或「营养标签 OCR」直接拉起系统相机，拍完自动缩图并识别 7 项营养与份量。
  - 支持 **阿里云百炼（`qwen3.8-flash`，香港直连）**、**Google Gemini**、**自定义 OpenAI 兼容接口**，以及内置 **Cloudflare Worker 亲友邀请码限额中转**（亲友免注册 API Key，一键粘贴邀请字串即可使用）。
- **灵活运动与科学趋势分析**
  - **26 项热门运动 MET 数据库**（含 `15 / 30 / 45 / 60 分钟` 快选）＋ 手动输入卡路里双模式；支持自定义运动消耗回馈比例（默认 `80%`，`0–100%` 可调）。
  - **7 日体重移动平均线 SVG 图表**、**自适应真实 TDEE 校准**、**本地 0 延迟区间身体洞察横幅** 与 **AI 周期复盘建议**。
- **完整数据主权与导出**
  - 支持 **多工作表 Excel (`.xlsx`) 导出**（内含 `每日汇总`、`饮食明细`、`运动明细`、`体重记录` 四张工作表，可选今日／近 30 天／任意自定义区间／全部记录）。
  - 支持 JSON 全量备份与还原（自动脱敏 API Key，不外泄私钥）。
  - 支持 **深色／浅色／跟随系统主题** 与 **繁体中文／简体中文／English** 三语切换。

---

## 技术栈

- **框架**：React Native 0.88 + Expo SDK 58 + TypeScript + Expo Router
- **本地数据库与状态**：`expo-sqlite`（含 SQLite FTS5 全文检索）+ Zustand
- **原生与工具模块**：`expo-camera`、`expo-image-picker`、`expo-image-manipulator`、`expo-haptics`、`expo-file-system`、`expo-sharing`、`react-native-svg`、`xlsx`、`i18next`
- **AI 与中转**：阿里云百炼 OpenAI 兼容接口 / `@google/genai` / Cloudflare Workers（[cloudflare-worker/](cloudflare-worker/README.md)）

---

## 快速开始

### 1. 本地开发运行
```bash
git clone https://github.com/tonyso0428/BitePulse.git
cd BitePulse
npm install
npx expo start
```

### 2. 编译独立 Android APK
- **方式 A（推荐，免费零排队）**：通过仓库内的 GitHub Actions 工作流（[scripts/github-workflow-build-apk.yml](scripts/github-workflow-build-apk.yml)）在云端 6–8 分钟直接编译出 `app-release.apk`。
- **方式 B（Expo EAS 云端编译）**：
  ```bash
  npx eas-cli login
  npm run build:android:apk
  ```

### 3. 部署免费 Cloudflare Worker 亲友 AI 中转（可选）
详见 [cloudflare-worker/README.md](cloudflare-worker/README.md)，支持将 API Key 安全存放于 Worker Secret，并以邀请码限制每人每日调用次数。

---

## 项目文档

- [产品需求分析与规划报告](docs/product-analysis.md)
- [前期综合调研与竞品评价报告（Front-Step Report）](docs/front-step-report.md)
- [中期阶段复盘与运行体检报告（Middle-Step Report）](docs/middle-step-report.md)
- [6,400+ 全量食物与香港连锁餐厅数据库建设计划](docs/full-food-database-plan.md)
- [UI/UX 2.0 全面改良设计规划报告](docs/ui-ux-v2-plan.md)

---

## 隐私与免责声明

- BitePulse 为 **Local-First 本地优先** 应用，所有饮食、体重、饮水与运动记录均保存在你的设备本地 SQLite 中，不设后端账号或遥测追踪。
- 仅在你主动触发 AI 拍照识餐、OCR 或周期建议时，相关图片或统计摘要才会发送至你自行设置的 AI 供应商或个人中转 Worker。
- 本应用提供的热量、营养成分与 TDEE 数据仅供日常健康管理参考，不构成医疗或专业营养诊断建议。
