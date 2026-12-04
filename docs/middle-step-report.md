# BitePulse 中期阶段复盘与运行体检报告（Middle-Step Report）

> **报告日期**：2026-12-04  
> **当前阶段**：Phase 1（MVP 核心闭环）+ Phase 2（AI 赋能）已全部完成并在 Android 真机验证通过  
> **关联文档**：[README.md](../README.md) · [产品需求分析](product-analysis.md) · [前期综合调研报告](front-step-report.md)

---

## 一、阶段成果总览（Phase 1 & Phase 2 实机跑通）

截至目前，**BitePulse** 已从零完成本地优先架构搭建、核心营养闭环与多模态 AI 赋能，并在小米 Android 真机（Expo Go）上完整验证通过：

| 阶段 | 已落地核心能力 | 真机验证状态 |
| :--- | :--- | :--- |
| **Phase 1：基础闭环** | Expo SDK 58 + React Native 0.88（Fabric + Hermes）+ 本地 SQLite 5 张核心表 | ✅ 已验证 |
| **Phase 1：动态 TDEE & 4+3 营养** | Mifflin-St Jeor / Katch-McArdle 公式、0%/50%/100% 运动折算、蛋白质/碳水/脂肪 + 纤维/钠/糖进度条与高钠预警 | ✅ 已验证 |
| **Phase 1：香港本地化与简繁互通** | 预置 9 大香港高频连锁与茶餐厅基础库、三语实时切换（`zh-HK` / `zh-CN` / `en`）、简繁混输秒命中 | ✅ 已验证 |
| **Phase 1：条码与备份** | `expo-camera` 实时扫码 + Open Food Facts v2 + `0.5/1/1.5/2 份` 与 `100g` 一键切换 + 身体档案表单 + JSON 备份恢复 | ✅ 已验证 |
| **体验加项：深色模式** | 跟随系统 / 浅色模式 / 深色模式三档即时切换并持久化 | ✅ 已验证 |
| **Phase 2：AI 多模态赋能** | 升级为**多引擎 AI 架构**，香港原生直连 **阿里云百炼国际站（`qwen3.8-flash`）**，跑通拍照识餐、营养标签 OCR 绑定条码、餐厅新品估算、SVG 体重 7 日均线折线图与自由日期区间 AI 周期复盘 | ✅ 已验证 |

---

## 二、真机运行 Console 日志体检与隐藏优化点

结合最新真机启动日志，对当前运行态做如下逐项体检：

### 1. 运行底座健康度：优秀
- **`"fabric": true` + `transform.engine=hermes`**：App 已原生运行在 React Native 最新 **New Architecture（Fabric）** 与 **Hermes 字节码引擎** 上，无旧架构兼容警告，启动与列表滚动性能处于最佳状态。
- **`sdkVersion: 58.0.0`**：所有原生模块（`expo-sqlite`、`expo-camera`、`expo-image-picker`、`react-native-svg`）均与 SDK 58 严格对齐，TypeScript 严格模式（`tsc --noEmit`）零错误。

### 2. 发现的 4 个隐藏点与处理建议

| 编号 | 现象 / 隐藏点 | 严重程度 | 原因分析与优化建议 |
| :--- | :--- | :--- | :--- |
| **#1** | `console.js:667 Cannot connect to Expo CLI (URL: 192.168.0.133:8081)` | 🟢 低（仅开发期） | 手机切后台/锁屏或 Windows 防火墙拦截 Metro 调试回连所致，**不影响 App 本身运行**。开发时若遇热重载断开，放行 Windows 防火墙 8081 端口或改用 `npx expo start --tunnel` 即可。 |
| **#2** | `permissions` 自动包含 `android.permission.RECORD_AUDIO` | 🟡 中（上架/打包前） | `expo-camera` 插件默认会附带录音权限，但 BitePulse 仅拍照/扫码、不录视频。后续打正式 APK（Development Build / Production Build）前，在 `app.json` 的 `expo-camera` 插件中补充 `"recordAudioAndroid": false` 即可去除多余麦克风权限。 |
| **#3** | 高像素手机原图直传 AI 体积偏大 | 🟡 中（体验与成本） | 目前已设置 `quality: 0.7`，但小米等高像素主摄原图分辨率仍较高。Phase 3 可引入图片尺寸缩放（限制长边 ≤ 1024px），预计可将拍照识餐响应速度再提升 **1.5–2 倍**并显著节省 Token 消耗。 |
| **#4** | `expo-image-picker` 尚未显式写入 `app.json` `plugins` | 🟢 低（打包前） | Expo Go 中可直接使用；Phase 3 切换至 **Expo Development Build**（接入 Android Health Connect 时必用）前，需把 `expo-image-picker` 中文权限文案补齐进 `app.json`。 |

---

## 三、关键架构决策复盘（Phase 2 实战收获）

1. **香港地区 AI 引擎选型落地**：
   - 实测发现 Google AI Studio API 在香港直连受区域限制（`400 User location is not supported`）。
   - 迅速切换为**多引擎架构**，默认接入 **阿里云百炼国际站（新加坡 `ap-southeast-1`）+ `qwen3.8-flash`**，不仅在香港原生零障碍直连，且对中餐/港式茶餐厅菜品与中文营养成分表理解更贴地，同时保留 Gemini 与自定义 OpenAI 兼容入口，架构弹性极高。
2. **安全与隐私底线**：
   - API Key 仅存储在本地 SQLite，且 JSON 导出备份时已自动脱敏清空 `ai_api_key` 与 `gemini_api_key`，杜绝备份文件意外泄漏密钥。

---

## 四、Phase 3 下一阶段行动清单（建议优先级）

1. **极速降摩擦日常体验（高 ROI，立竿见影）**
   - 首页轻量级 **`+250ml` 饮水打卡卡片**（联动 `user_profile.daily_water_goal_ml`）。
   - **一键复制昨日同餐** & **常吃组合餐模板（Meal Presets）**，大幅降低每天重复记早餐/便利店餐的时间。
   - **拍照前自动缩图（≤ 1024px）**，让 `qwen3.8-flash` 识图更快更省。
2. **科学进阶：自适应真实 TDEE**
   - 结合连续 14–28 天真实饮食摄入与 7 日体重移动平均线斜率，自动反推个人真实 TDEE（对标 MacroFactor 核心卖点）。
3. **专项扩充：香港全量连锁餐厅数据库**
   - 按 [front-step-report.md](front-step-report.md) 第五节规划，系统化整理香港食安中心（CFS）与麦当劳 HK、大快活、大家樂、美心MX、譚仔三哥、薩莉亞 HK、吉野家 HK、7-Eleven / OK 便利店全量餐单数据包并支持版本化增量导入。
4. **设备生态联动（需切换至 Expo Development Build）**
   - 清理 `app.json` 权限配置（移除 `RECORD_AUDIO`、补齐 `expo-image-picker` 与 `Health Connect` 权限）。
   - 接入 **Android Health Connect**，自动同步小米运动健康（Mi Fitness）/ 红米手表的步数与运动消耗。
