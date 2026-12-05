import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Card } from '@/src/components/Card';
import { exportAllDataAsJson, importAllDataFromJson } from '@/src/db/database';
import { AI_PROVIDER_PRESETS } from '@/src/services/ai';
import {
  loginCloudAccount,
  logoutCloudAccount,
  normalizeCloudSyncUrl,
  pullCloudBackup,
  pushCloudBackup,
  registerCloudAccount,
} from '@/src/services/cloudSync';
import { exportRecordsToExcel, pickAndImportExcelRecords } from '@/src/services/excelExport';
import { calculateDailyTargets } from '@/src/services/tdee';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { formatDateISO, shiftDateISO } from '@/src/utils/date';
import {
  ActivityLevel,
  AIProvider,
  BiologicalSex,
  GoalType,
  WorkoutCalorieRatio,
} from '@/src/types/models';

type SettingSection = 'body' | 'goals' | 'ai' | 'cloud' | 'backup' | 'about';

const ACTIVITY_OPTIONS: Array<{ code: ActivityLevel; label: string }> = [
  { code: 'sedentary', label: '久坐' },
  { code: 'light', label: '輕度活動' },
  { code: 'moderate', label: '中度活動' },
  { code: 'active', label: '經常運動' },
  { code: 'very_active', label: '高強度訓練' },
];

const GOALS: GoalType[] = ['cut', 'recomp', 'maintain', 'bulk'];
const RATIO_PRESETS: WorkoutCalorieRatio[] = [0, 0.5, 0.7, 0.8, 1];
const WATER_PRESETS = [1500, 2000, 2500, 3000];

const SECTION_TITLES: Record<SettingSection, string> = {
  body: '編輯身體資料',
  goals: '營養與運動目標',
  ai: 'AI 營養引擎設定',
  cloud: '雲端帳號與自動同步',
  backup: '本地資料備份與還原',
  about: '數據來源與版本資訊',
};

export default function ProfileSettingDetailScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ section?: string }>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const section: SettingSection =
    params.section === 'goals' ||
    params.section === 'ai' ||
    params.section === 'cloud' ||
    params.section === 'backup' ||
    params.section === 'about'
      ? params.section
      : 'body';

  const profile = useAppStore((s) => s.profile);
  const patchProfile = useAppStore((s) => s.patchProfile);
  const bootstrap = useAppStore((s) => s.bootstrap);

  // Body profile states
  const [nickname, setNickname] = useState(profile?.nickname ?? 'BitePulse 用戶');
  const [sex, setSex] = useState<BiologicalSex>(profile?.sex ?? 'male');
  const [heightStr, setHeightStr] = useState(String(profile?.height_cm ?? 172));
  const [birthYearStr, setBirthYearStr] = useState(String(profile?.birth_year ?? 1995));
  const [weightStr, setWeightStr] = useState(String(profile?.current_weight_kg ?? 72));
  const [targetWeightStr, setTargetWeightStr] = useState(String(profile?.target_weight_kg ?? 66));
  const [bodyFatStr, setBodyFatStr] = useState(
    profile?.body_fat_pct !== null && profile?.body_fat_pct !== undefined
      ? String(profile.body_fat_pct)
      : ''
  );
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(
    profile?.activity_level ?? 'light'
  );

  // Goals states
  const [customRatioStr, setCustomRatioStr] = useState(
    String(Math.round((profile?.workout_calorie_ratio ?? 0.8) * 100))
  );
  const [waterGoalStr, setWaterGoalStr] = useState(String(profile?.daily_water_goal_ml ?? 2000));

  // AI states
  const [aiProvider, setAiProvider] = useState<AIProvider>(profile?.ai_provider ?? 'qwen_intl');
  const [aiApiKey, setAiApiKey] = useState(
    profile?.ai_api_key ?? profile?.gemini_api_key ?? ''
  );
  const [aiModel, setAiModel] = useState(
    profile?.ai_model ?? AI_PROVIDER_PRESETS[profile?.ai_provider ?? 'qwen_intl'].defaultModel
  );
  const [aiBaseUrl, setAiBaseUrl] = useState(profile?.ai_base_url ?? '');
  const [inviteBundleText, setInviteBundleText] = useState('');
  const [showKeyText, setShowKeyText] = useState(false);

  // Cloud Sync states（預設填入已上線的 BitePulse 官方雲端 Worker 網址，免手動輸入）
  const [cloudUrl, setCloudUrl] = useState(
    profile?.cloud_sync_url ??
      (profile?.ai_provider === 'invite_proxy' && profile?.ai_base_url
        ? normalizeCloudSyncUrl(profile.ai_base_url)
        : 'https://bitepulse-ai-proxy.bitepulse-tony.workers.dev')
  );
  const [cloudUsernameInput, setCloudUsernameInput] = useState(profile?.cloud_username ?? '');
  const [cloudPasswordInput, setCloudPasswordInput] = useState('');
  const [cloudBusy, setCloudBusy] = useState(false);

  // Backup states
  const [showImportBox, setShowImportBox] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setNickname(profile.nickname || 'BitePulse 用戶');
    setSex(profile.sex);
    setHeightStr(String(profile.height_cm));
    setBirthYearStr(String(profile.birth_year));
    setWeightStr(String(profile.current_weight_kg));
    setTargetWeightStr(String(profile.target_weight_kg));
    setBodyFatStr(profile.body_fat_pct !== null ? String(profile.body_fat_pct) : '');
    setActivityLevel(profile.activity_level);
    setCustomRatioStr(String(Math.round(profile.workout_calorie_ratio * 100)));
    setWaterGoalStr(String(profile.daily_water_goal_ml || 2000));

    const provider = profile.ai_provider ?? 'qwen_intl';
    setAiProvider(provider);
    setAiApiKey(profile.ai_api_key ?? profile.gemini_api_key ?? '');
    setAiModel(profile.ai_model ?? AI_PROVIDER_PRESETS[provider].defaultModel);
    setAiBaseUrl(profile.ai_base_url ?? '');
  }, [profile]);

  const targets = useMemo(() => {
    if (!profile) return null;
    return calculateDailyTargets(profile, 0);
  }, [profile]);

  if (!profile || !targets) return null;

  const flashNotice = (msg: string) => {
    setStatusBanner(msg);
    setTimeout(() => setStatusBanner(null), 2200);
  };

  const handleSaveBodyProfile = async () => {
    const height = Number(heightStr);
    const birthYear = Number(birthYearStr);
    const currentWeight = Number(weightStr);
    const targetWeight = Number(targetWeightStr);
    const bodyFat = bodyFatStr.trim() ? Number(bodyFatStr) : null;

    if (!Number.isFinite(height) || height < 100 || height > 240) {
      Alert.alert('數值無效', '請輸入合理身高（100–240 cm）');
      return;
    }
    if (!Number.isFinite(birthYear) || birthYear < 1925 || birthYear > 2020) {
      Alert.alert('數值無效', '請輸入合理出生年份');
      return;
    }
    if (!Number.isFinite(currentWeight) || currentWeight < 25 || currentWeight > 250) {
      Alert.alert('數值無效', '請輸入合理體重（25–250 kg）');
      return;
    }

    await patchProfile({
      nickname: nickname.trim() || 'BitePulse 用戶',
      sex,
      height_cm: height,
      birth_year: Math.round(birthYear),
      current_weight_kg: currentWeight,
      target_weight_kg:
        Number.isFinite(targetWeight) && targetWeight > 25 ? targetWeight : currentWeight,
      body_fat_pct: bodyFat !== null && Number.isFinite(bodyFat) ? bodyFat : null,
      activity_level: activityLevel,
    });
    flashNotice('✓ 身體資料已儲存，BMR 與 TDEE 已即時重算');
  };

  const handleSelectProvider = (next: AIProvider) => {
    setAiProvider(next);
    setAiModel(AI_PROVIDER_PRESETS[next].defaultModel);
    if (next !== 'custom_openai') {
      setAiBaseUrl('');
    }
  };

  const handleSaveAIConfig = async () => {
    const cleanKey = aiApiKey.trim() || null;
    await patchProfile({
      ai_provider: aiProvider,
      ai_api_key: cleanKey,
      gemini_api_key: aiProvider === 'gemini' ? cleanKey : profile.gemini_api_key,
      ai_model: aiModel.trim() || AI_PROVIDER_PRESETS[aiProvider].defaultModel,
      ai_base_url: aiProvider === 'gemini' ? null : aiBaseUrl.trim() || null,
    });
    flashNotice('✓ AI 引擎設定已儲存');
  };

  const handleExportExcelPreset = async (mode: 'today' | '30d' | 'all') => {
    try {
      const today = formatDateISO();
      if (mode === 'today') {
        const res = await exportRecordsToExcel({
          startDate: today,
          endDate: today,
          label: today,
        });
        flashNotice(`✓ 已匯出今日 Excel：${res.fileName}`);
      } else if (mode === '30d') {
        const start = shiftDateISO(today, -29);
        const res = await exportRecordsToExcel({
          startDate: start,
          endDate: today,
          label: `${start}_to_${today}`,
        });
        flashNotice(`✓ 已匯出近 30 天 Excel：${res.fileName}`);
      } else {
        const res = await exportRecordsToExcel({
          label: `ALL_${today}`,
        });
        flashNotice(`✓ 已匯出全部紀錄 Excel：${res.fileName}`);
      }
    } catch (err) {
      Alert.alert(
        '匯出 Excel 失敗',
        err instanceof Error ? err.message : '無法產生 .xlsx 檔案，請重試。'
      );
    }
  };

  const handleCloudAuth = async (mode: 'login' | 'register') => {
    if (cloudBusy) return;
    const cleanUrl = normalizeCloudSyncUrl(cloudUrl);
    if (!cleanUrl.startsWith('http')) {
      Alert.alert('請輸入中轉網址', '請輸入你部署的 Cloudflare Worker 網址（以 https:// 開頭）。');
      return;
    }
    if (!cloudUsernameInput.trim() || !cloudPasswordInput) {
      Alert.alert('請填寫帳號密碼', '請輸入帳號與至少 6 位密碼。');
      return;
    }

    setCloudBusy(true);
    try {
      const auth =
        mode === 'register'
          ? await registerCloudAccount(cleanUrl, cloudUsernameInput.trim(), cloudPasswordInput)
          : await loginCloudAccount(cleanUrl, cloudUsernameInput.trim(), cloudPasswordInput);

      await patchProfile({
        cloud_sync_url: cleanUrl,
        cloud_username: auth.username,
        cloud_auth_token: auth.token,
        cloud_last_sync_at: auth.lastSyncAt,
      });
      setCloudPasswordInput('');

      if (mode === 'login' && auth.recordCount > 0) {
        Alert.alert(
          `歡迎回來 @${auth.username}`,
          `偵測到雲端已有 ${auth.recordCount} 條歷史記錄，是否立即還原到這台手機？`,
          [
            {
              text: '稍後再說',
              style: 'cancel',
              onPress: () => flashNotice(`✓ 已登入雲端帳號 @${auth.username}`),
            },
            {
              text: '立即還原雲端資料',
              onPress: async () => {
                try {
                  const pulled = await pullCloudBackup(cleanUrl, auth.token);
                  await bootstrap();
                  flashNotice(
                    `✓ 已從雲端還原 ${pulled.imported?.foodLogs ?? 0} 條飲食、${pulled.imported?.workoutLogs ?? 0} 條運動與 ${pulled.imported?.weightLogs ?? 0} 條體重！`
                  );
                } catch (err) {
                  Alert.alert('還原失敗', err instanceof Error ? err.message : '請稍後重試');
                }
              },
            },
          ]
        );
      } else {
        // 新註冊帳號或雲端為空：立即上傳一次本機資料作為初始雲端快照
        const pushed = await pushCloudBackup(cleanUrl, auth.token);
        await patchProfile({ cloud_last_sync_at: pushed.updatedAt });
        flashNotice(
          `✓ 已${mode === 'register' ? '註冊並' : ''}開啟雲端自動同步（已備份 ${pushed.recordCount} 條記錄）`
        );
      }
    } catch (err) {
      Alert.alert(
        mode === 'register' ? '註冊失敗' : '登入失敗',
        err instanceof Error ? err.message : '請檢查網路與 Worker 網址是否正確。'
      );
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCloudPushNow = async () => {
    if (!profile?.cloud_sync_url || !profile?.cloud_auth_token || cloudBusy) return;
    setCloudBusy(true);
    try {
      const res = await pushCloudBackup(profile.cloud_sync_url, profile.cloud_auth_token);
      await patchProfile({ cloud_last_sync_at: res.updatedAt });
      flashNotice(`✓ 已同步 ${res.recordCount} 條記錄至 Cloudflare D1 雲端！`);
    } catch (err) {
      Alert.alert('雲端備份失敗', err instanceof Error ? err.message : '請檢查網路連線');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCloudPullNow = () => {
    if (!profile?.cloud_sync_url || !profile?.cloud_auth_token || cloudBusy) return;
    Alert.alert(
      '確認從雲端還原？',
      '將會以雲端最新備份覆蓋本機的飲食、運動、體重與飲水記錄，確定繼續嗎？',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '確定還原',
          onPress: async () => {
            if (!profile.cloud_sync_url || !profile.cloud_auth_token) return;
            setCloudBusy(true);
            try {
              const res = await pullCloudBackup(profile.cloud_sync_url, profile.cloud_auth_token);
              if (!res.hasSnapshot) {
                Alert.alert('雲端尚無備份', '請先在舊手機點擊「立即備份到雲端」。');
              } else {
                await bootstrap();
                flashNotice(
                  `✓ 已從雲端還原 ${res.imported?.foodLogs ?? 0} 條飲食、${res.imported?.workoutLogs ?? 0} 條運動與 ${res.imported?.weightLogs ?? 0} 條體重！`
                );
              }
            } catch (err) {
              Alert.alert('還原失敗', err instanceof Error ? err.message : '請檢查網路連線');
            } finally {
              setCloudBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleCloudLogout = async () => {
    if (!profile) return;
    if (profile.cloud_sync_url && profile.cloud_auth_token) {
      await logoutCloudAccount(profile.cloud_sync_url, profile.cloud_auth_token);
    }
    await patchProfile({
      cloud_username: null,
      cloud_auth_token: null,
      cloud_last_sync_at: null,
    });
    flashNotice('已登出雲端帳號（本機資料仍完整保留）');
  };

  const handleImportExcel = async () => {
    try {
      const result = await pickAndImportExcelRecords();
      if (result.canceled || !result.summary) return;
      await bootstrap();
      const s = result.summary;
      const parts = [
        `飲食 ${s.importedFoods} 筆`,
        `運動 ${s.importedWorkouts} 筆`,
      ];
      if (s.importedWeights > 0) parts.push(`體重 ${s.importedWeights} 筆`);
      if (s.importedWaterDays > 0) parts.push(`飲水 ${s.importedWaterDays} 天`);
      const dupHint = s.skippedDuplicates > 0 ? `（自動跳過 ${s.skippedDuplicates} 筆重複）` : '';
      flashNotice(`✓ 已從 Excel 匯入：${parts.join('、')}${dupHint}`);
    } catch (err) {
      Alert.alert(
        '匯入 Excel 失敗',
        err instanceof Error ? err.message : '無法解析此 .xlsx 檔案，請確認格式正確。'
      );
    }
  };

  const handleExportBackup = async () => {
    try {
      const json = await exportAllDataAsJson();
      await Share.share({
        title: 'BitePulse JSON 備份',
        message: json,
      });
      flashNotice('已匯出 JSON 備份（API Key 已自動脫敏）');
    } catch {
      flashNotice('匯出失敗，請重試');
    }
  };

  const handleImportBackup = async () => {
    if (!importJson.trim()) return;
    try {
      const stats = await importAllDataFromJson(importJson.trim());
      await bootstrap();
      setImportJson('');
      setShowImportBox(false);
      flashNotice(
        `還原成功：食物 ${stats.foods}、飲食 ${stats.foodLogs}、運動 ${stats.workoutLogs}、體重 ${stats.weightLogs}`
      );
    } catch (err) {
      Alert.alert(
        '還原失敗',
        err instanceof Error ? err.message : '請確認貼上的 JSON 格式完整無誤。'
      );
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.title}>{SECTION_TITLES[section]}</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {statusBanner && (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>{statusBanner}</Text>
          </View>
        )}

        {/* 1. 編輯身體資料 */}
        {section === 'body' && (
          <Card style={styles.card}>
            <View style={styles.formulaGrid}>
              <View style={styles.formulaBox}>
                <Text style={styles.formulaLabel}>{t('settings.bmrLabel')}</Text>
                <Text style={styles.formulaValue}>{targets.bmr} kcal</Text>
              </View>
              <View style={styles.formulaBox}>
                <Text style={styles.formulaLabel}>{t('settings.tdeeLabel')}</Text>
                <Text style={styles.formulaValue}>{targets.tdee} kcal</Text>
              </View>
            </View>

            <Text style={styles.fieldLabel}>個人暱稱</Text>
            <TextInput
              style={styles.input}
              value={nickname}
              onChangeText={setNickname}
              placeholder="輸入你的暱稱"
              placeholderTextColor={colors.textMuted}
            />

            <Text style={styles.fieldLabel}>生理性別</Text>
            <View style={styles.chipRow}>
              {(['male', 'female'] as BiologicalSex[]).map((s) => {
                const active = sex === s;
                return (
                  <Pressable
                    key={s}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setSex(s)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {s === 'male' ? '男' : '女'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>身高 (cm)</Text>
                <TextInput
                  style={styles.input}
                  value={heightStr}
                  onChangeText={setHeightStr}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>出生年份</Text>
                <TextInput
                  style={styles.input}
                  value={birthYearStr}
                  onChangeText={setBirthYearStr}
                  keyboardType="number-pad"
                />
              </View>
            </View>

            <View style={styles.threeCol}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>目前體重 (kg)</Text>
                <TextInput
                  style={styles.input}
                  value={weightStr}
                  onChangeText={setWeightStr}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>目標體重 (kg)</Text>
                <TextInput
                  style={styles.input}
                  value={targetWeightStr}
                  onChangeText={setTargetWeightStr}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>體脂 % (選填)</Text>
                <TextInput
                  style={styles.input}
                  value={bodyFatStr}
                  onChangeText={setBodyFatStr}
                  keyboardType="decimal-pad"
                  placeholder="如 18"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
            </View>

            <Text style={styles.fieldLabel}>日常活動量</Text>
            <View style={styles.chipRow}>
              {ACTIVITY_OPTIONS.map((opt) => {
                const active = activityLevel === opt.code;
                return (
                  <Pressable
                    key={opt.code}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setActivityLevel(opt.code)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable style={styles.primaryBtn} onPress={handleSaveBodyProfile}>
              <Text style={styles.primaryBtnText}>儲存身體資料並重算目標</Text>
            </Pressable>
          </Card>
        )}

        {/* 2. 營養與運動目標 */}
        {section === 'goals' && (
          <Card style={styles.card}>
            <Text style={styles.fieldLabel}>{t('settings.goalType')}</Text>
            <View style={styles.chipRow}>
              {GOALS.map((goal) => {
                const active = profile.goal_type === goal;
                return (
                  <Pressable
                    key={goal}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => {
                      patchProfile({ goal_type: goal });
                      flashNotice('✓ 已切換目標類型');
                    }}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {t(`settings.goals.${goal}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.divider} />

            <Text style={styles.fieldLabel}>
              {t('settings.workoutRatio')}（推薦 80%，抵銷手錶約 20% 誤差）
            </Text>
            <View style={styles.chipRow}>
              {RATIO_PRESETS.map((ratio) => {
                const active =
                  Math.round(profile.workout_calorie_ratio * 100) === Math.round(ratio * 100);
                return (
                  <Pressable
                    key={ratio}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => {
                      setCustomRatioStr(String(Math.round(ratio * 100)));
                      patchProfile({ workout_calorie_ratio: ratio });
                      flashNotice(`✓ 運動折算比例已設為 ${Math.round(ratio * 100)}%`);
                    }}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {Math.round(ratio * 100)}%
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.inlineRow}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={customRatioStr}
                onChangeText={setCustomRatioStr}
                keyboardType="number-pad"
                placeholder="自訂 0–100"
                placeholderTextColor={colors.textMuted}
              />
              <Pressable
                style={styles.secondaryBtn}
                onPress={() => {
                  const pct = Math.max(0, Math.min(100, Math.round(Number(customRatioStr) || 0)));
                  setCustomRatioStr(String(pct));
                  patchProfile({ workout_calorie_ratio: pct / 100 });
                  flashNotice(`✓ 運動折算比例已設為 ${pct}%`);
                }}
              >
                <Text style={styles.secondaryBtnText}>套用 %</Text>
              </Pressable>
            </View>

            <View style={styles.divider} />

            <Text style={styles.fieldLabel}>每日飲水目標 (ml)</Text>
            <View style={styles.chipRow}>
              {WATER_PRESETS.map((ml) => {
                const active = profile.daily_water_goal_ml === ml;
                return (
                  <Pressable
                    key={ml}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => {
                      setWaterGoalStr(String(ml));
                      patchProfile({ daily_water_goal_ml: ml });
                      flashNotice(`✓ 每日飲水目標已設為 ${ml} ml`);
                    }}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{ml} ml</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.inlineRow}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={waterGoalStr}
                onChangeText={setWaterGoalStr}
                keyboardType="number-pad"
                placeholder="例如 2200"
                placeholderTextColor={colors.textMuted}
              />
              <Pressable
                style={styles.secondaryBtn}
                onPress={() => {
                  const ml = Math.max(500, Math.min(6000, Math.round(Number(waterGoalStr) || 2000)));
                  setWaterGoalStr(String(ml));
                  patchProfile({ daily_water_goal_ml: ml });
                  flashNotice(`✓ 每日飲水目標已設為 ${ml} ml`);
                }}
              >
                <Text style={styles.secondaryBtnText}>套用 ml</Text>
              </Pressable>
            </View>
          </Card>
        )}

        {/* 3. AI 營養引擎設定 */}
        {section === 'ai' && (
          <Card style={styles.card}>
            <Text style={styles.fieldLabel}>選擇 AI 供應商（親友推薦邀請碼模式，自用推薦阿里雲百煉）</Text>
            <View style={styles.chipRow}>
              {(
                [
                  'invite_proxy',
                  'qwen_intl',
                  'qwen_hk',
                  'qwen_cn',
                  'custom_openai',
                  'gemini',
                ] as AIProvider[]
              ).map((p) => {
                const active = aiProvider === p;
                return (
                  <Pressable
                    key={p}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => handleSelectProvider(p)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {AI_PROVIDER_PRESETS[p].label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.hintText}>{AI_PROVIDER_PRESETS[aiProvider].hint}</Text>

            {aiProvider === 'invite_proxy' && (
              <View style={{ marginBottom: 8 }}>
                <Text style={styles.fieldLabel}>一鍵貼上親友邀請字串（選填，免手動填網址）</Text>
                <View style={styles.inlineRow}>
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    value={inviteBundleText}
                    onChangeText={setInviteBundleText}
                    placeholder="BITEPULSE-INVITE|https://...|ALEX88"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  <Pressable
                    style={styles.secondaryBtn}
                    onPress={() => {
                      const raw = inviteBundleText.trim();
                      const parts = raw.split('|').map((s) => s.trim());
                      if (parts.length >= 3 && parts[0].toUpperCase() === 'BITEPULSE-INVITE') {
                        setAiBaseUrl(parts[1]);
                        setAiApiKey(parts[2]);
                        setAiModel('qwen3.8-flash');
                        setInviteBundleText('');
                        flashNotice('✓ 已自動解析中轉網址與邀請碼，請點擊下方「儲存 AI 設定」');
                      } else {
                        Alert.alert(
                          '格式不正確',
                          '請貼上完整邀請字串，例如：\nBITEPULSE-INVITE|https://xxx.workers.dev/v1|ALEX88'
                        );
                      }
                    }}
                  >
                    <Text style={styles.secondaryBtnText}>解析</Text>
                  </Pressable>
                </View>
              </View>
            )}

            <Text style={styles.fieldLabel}>
              {aiProvider === 'invite_proxy'
                ? '專屬邀請碼'
                : 'API Key（僅保存在本機 SQLite，匯出備份時自動脫敏）'}
            </Text>
            <View style={styles.inlineRow}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={aiApiKey}
                onChangeText={setAiApiKey}
                placeholder={
                  aiProvider === 'invite_proxy'
                    ? '輸入朋友給你的邀請碼（如 ALEX88）'
                    : aiProvider.startsWith('qwen')
                    ? '貼上阿里雲百煉 API Key (sk-...)'
                    : '貼上你的 API Key'
                }
                placeholderTextColor={colors.textMuted}
                secureTextEntry={!showKeyText && aiProvider !== 'invite_proxy'}
                autoCapitalize={aiProvider === 'invite_proxy' ? 'characters' : 'none'}
                autoCorrect={false}
              />
              {aiProvider !== 'invite_proxy' && (
                <Pressable style={styles.eyeBtn} onPress={() => setShowKeyText((v) => !v)}>
                  <Ionicons
                    name={showKeyText ? 'eye-off-outline' : 'eye-outline'}
                    size={18}
                    color={colors.textSecondary}
                  />
                </Pressable>
              )}
            </View>

            <Text style={styles.fieldLabel}>視覺模型名稱</Text>
            <TextInput
              style={styles.input}
              value={aiModel}
              onChangeText={setAiModel}
              placeholder="例如：qwen3.8-flash"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
            />

            {aiProvider.startsWith('qwen') && (
              <View style={[styles.chipRow, { marginTop: 8 }]}>
                {['qwen3.8-flash', 'qwen3.8-plus', 'qwen-vl-plus'].map((m) => (
                  <Pressable
                    key={m}
                    style={[styles.chip, aiModel === m && styles.chipActive]}
                    onPress={() => setAiModel(m)}
                  >
                    <Text style={[styles.chipText, aiModel === m && styles.chipTextActive]}>
                      {m}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}

            {aiProvider !== 'gemini' && (
              <>
                <Text style={styles.fieldLabel}>
                  {aiProvider === 'invite_proxy'
                    ? 'Cloudflare Worker 中轉網址'
                    : aiProvider === 'custom_openai'
                    ? '自訂 Base URL'
                    : '專屬空間 Base URL（選填，留空使用預設域名）'}
                </Text>
                <TextInput
                  style={styles.input}
                  value={aiBaseUrl}
                  onChangeText={setAiBaseUrl}
                  placeholder={AI_PROVIDER_PRESETS[aiProvider].baseUrl}
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </>
            )}

            <Pressable style={styles.primaryBtn} onPress={handleSaveAIConfig}>
              <Text style={styles.primaryBtnText}>儲存 AI 引擎設定</Text>
            </Pressable>
          </Card>
        )}

        {/* 3.5 雲端帳號與自動同步（Cloudflare Worker + D1） */}
        {section === 'cloud' && (
          <Card style={styles.card}>
            {profile.cloud_auth_token && profile.cloud_username ? (
              <>
                <View style={styles.banner}>
                  <Text style={styles.bannerText}>
                    ✓ 已登入雲端帳號：@{profile.cloud_username}（自動靜默備份已開啟）
                  </Text>
                </View>
                <Text style={styles.aboutText}>
                  伺服器：{profile.cloud_sync_url}
                  {'\n'}
                  上次同步：
                  {profile.cloud_last_sync_at
                    ? new Date(profile.cloud_last_sync_at).toLocaleString()
                    : '尚未同步'}
                </Text>
                <Text style={styles.hintText}>
                  每次記錄飲食、運動、體重或飲水後 4 秒，App 會自動在背景把資料備份到你的 Cloudflare D1 雲端資料庫。換新手機或安裝新版 APK 時，登入同一個帳號即可一鍵完整還原！
                </Text>

                <Pressable
                  style={[styles.primaryBtn, cloudBusy && { opacity: 0.6 }]}
                  disabled={cloudBusy}
                  onPress={handleCloudPushNow}
                >
                  <Text style={styles.primaryBtnText}>
                    {cloudBusy ? '同步處理中...' : '立即備份到雲端'}
                  </Text>
                </Pressable>

                <Pressable
                  style={[styles.importToggleBtn, { marginTop: 10 }, cloudBusy && { opacity: 0.6 }]}
                  disabled={cloudBusy}
                  onPress={handleCloudPullNow}
                >
                  <Ionicons name="cloud-download-outline" size={16} color={colors.primaryDark} />
                  <Text style={styles.importToggleText}>從雲端還原到這台手機</Text>
                </Pressable>

                <Pressable
                  style={[styles.secondaryBtn, { marginTop: 12, alignSelf: 'center' }]}
                  onPress={handleCloudLogout}
                >
                  <Text style={styles.secondaryBtnText}>登出雲端帳號</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={styles.aboutSubheading}>開啟 Cloudflare D1 免費雲端備份</Text>
                <Text style={styles.aboutText}>
                  登入後，你的飲食、運動、體重、打卡天數與自訂食物將自動同步至個人專屬雲端空間，換手機或升級不同簽名 APK 永不遺失資料。
                </Text>

                <Text style={styles.fieldLabel}>Cloudflare Worker 雲端網址</Text>
                <TextInput
                  style={styles.input}
                  value={cloudUrl}
                  onChangeText={setCloudUrl}
                  placeholder="https://bitepulse-ai-proxy.xxx.workers.dev"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                />

                <Text style={styles.fieldLabel}>帳號（3–40 位英數字或 Email）</Text>
                <TextInput
                  style={styles.input}
                  value={cloudUsernameInput}
                  onChangeText={setCloudUsernameInput}
                  placeholder="例如：tonyso"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                />

                <Text style={styles.fieldLabel}>密碼（至少 6 位，雲端以 PBKDF2 加密存儲）</Text>
                <TextInput
                  style={styles.input}
                  value={cloudPasswordInput}
                  onChangeText={setCloudPasswordInput}
                  placeholder="輸入密碼"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                />

                <View style={styles.backupBtnRow}>
                  <Pressable
                    style={[styles.exportBtn, cloudBusy && { opacity: 0.6 }]}
                    disabled={cloudBusy}
                    onPress={() => handleCloudAuth('login')}
                  >
                    <Ionicons name="log-in-outline" size={16} color={colors.textInverse} />
                    <Text style={styles.exportBtnText}>
                      {cloudBusy ? '連線中...' : '登入帳號'}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.importToggleBtn, cloudBusy && { opacity: 0.6 }]}
                    disabled={cloudBusy}
                    onPress={() => handleCloudAuth('register')}
                  >
                    <Ionicons name="person-add-outline" size={16} color={colors.primaryDark} />
                    <Text style={styles.importToggleText}>註冊新帳號</Text>
                  </Pressable>
                </View>
              </>
            )}
          </Card>
        )}

        {/* 4. 本地備份與還原 + Excel (.xlsx) 匯出 */}
        {section === 'backup' && (
          <>
            <Card style={styles.card}>
              <Text style={styles.aboutSubheading}>Excel 試算表雙向匯出與匯入 (.xlsx)</Text>
              <Text style={styles.aboutText}>
                統一固定格式（含「飲食明細 / 運動明細 / 體重記錄 / 每日彙總」工作表）。你可匯出備份，換新版 APK 或新手機時直接選取同一份 .xlsx 檔案自動按日期與餐次匯入，並自動跳過重複記錄！
              </Text>
              <View style={[styles.chipRow, { marginTop: Spacing.md }]}>
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => handleExportExcelPreset('today')}
                >
                  <Text style={styles.secondaryBtnText}>匯出今日 (.xlsx)</Text>
                </Pressable>
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => handleExportExcelPreset('30d')}
                >
                  <Text style={styles.secondaryBtnText}>匯出近 30 天 (.xlsx)</Text>
                </Pressable>
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => handleExportExcelPreset('all')}
                >
                  <Text style={styles.secondaryBtnText}>匯出全部 (.xlsx)</Text>
                </Pressable>
              </View>

              <Pressable
                style={[styles.primaryBtn, { marginTop: Spacing.md, flexDirection: 'row', gap: 6 }]}
                onPress={handleImportExcel}
              >
                <Ionicons name="document-attach-outline" size={17} color={colors.textInverse} />
                <Text style={styles.primaryBtnText}>從 Excel (.xlsx) 匯入飲食與運動記錄</Text>
              </Pressable>
            </Card>

            <Card style={styles.card}>
              <Text style={styles.aboutSubheading}>完整 JSON 備份與還原</Text>
              <Text style={styles.aboutText}>
                BitePulse 採用本地優先（Local-First）SQLite 架構，所有飲食、運動、體重、飲水與自訂套餐均保存在你的手機本機。建議定期匯出 JSON 備份。
              </Text>
              <View style={styles.backupBtnRow}>
                <Pressable style={styles.exportBtn} onPress={handleExportBackup}>
                  <Ionicons name="share-outline" size={16} color={colors.textInverse} />
                  <Text style={styles.exportBtnText}>匯出 JSON 備份</Text>
                </Pressable>
                <Pressable
                  style={styles.importToggleBtn}
                  onPress={() => setShowImportBox((v) => !v)}
                >
                  <Ionicons name="download-outline" size={16} color={colors.primaryDark} />
                  <Text style={styles.importToggleText}>從 JSON 還原</Text>
                </Pressable>
              </View>

              {showImportBox && (
                <View style={{ marginTop: Spacing.md }}>
                  <TextInput
                    style={styles.jsonTextarea}
                    multiline
                    numberOfLines={6}
                    value={importJson}
                    onChangeText={setImportJson}
                    placeholder="在此貼上先前匯出的 BitePulse JSON 備份內容..."
                    placeholderTextColor={colors.textMuted}
                    textAlignVertical="top"
                  />
                  <Pressable style={styles.primaryBtn} onPress={handleImportBackup}>
                    <Text style={styles.primaryBtnText}>確認覆蓋並還原資料</Text>
                  </Pressable>
                </View>
              )}
            </Card>
          </>
        )}

        {/* 5. 關於與數據來源 */}
        {section === 'about' && (
          <Card style={styles.card}>
            <Text style={styles.aboutHeading}>BitePulse v0.1.0</Text>
            <Text style={styles.aboutText}>
              為日常減脂與健康管理打造的本地優先飲食與運動追蹤應用，專注香港本地化餐飲資料庫、簡繁互通秒搜、完整「4+3」七項營養追蹤與多引擎 AI 輔助分析。
            </Text>
            <View style={styles.divider} />
            <Text style={styles.aboutSubheading}>數據來源與開源署名</Text>
            <Text style={styles.aboutText}>
              • 條碼商品資料部分來源於 Open Food Facts（依據 Open Database License, ODbL 1.0 協議授權使用）。{'\n'}
              • 香港本地連鎖及茶餐廳參考香港食物安全中心（CFS）公開營養資料、官方營養表及結構化估算（於卡片標示 L1/L2/L3 可信度分級）。{'\n'}
              • 本應用營養數據與 AI 建議僅供日常健康管理參考，不構成專業醫療意見。
            </Text>
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderSubtle,
    },
    title: {
      fontSize: 17,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    content: {
      padding: Spacing.lg,
      paddingBottom: 40,
    },
    banner: {
      backgroundColor: colors.primaryLight,
      borderRadius: Radius.md,
      padding: 12,
      marginBottom: Spacing.md,
    },
    bannerText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    card: {
      marginBottom: Spacing.lg,
    },
    formulaGrid: {
      flexDirection: 'row',
      gap: 10,
      marginBottom: Spacing.sm,
    },
    formulaBox: {
      flex: 1,
      backgroundColor: colors.primaryLight,
      borderRadius: Radius.md,
      padding: 12,
    },
    formulaLabel: {
      fontSize: 12,
      color: colors.primaryDark,
      fontWeight: '600',
    },
    formulaValue: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
      marginTop: 4,
    },
    fieldLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
      marginTop: Spacing.sm,
      marginBottom: 6,
    },
    hintText: {
      fontSize: 12,
      color: colors.primaryDark,
      marginTop: 6,
      lineHeight: 18,
    },
    twoCol: {
      flexDirection: 'row',
      gap: 10,
    },
    threeCol: {
      flexDirection: 'row',
      gap: 8,
    },
    input: {
      height: 42,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: Radius.md,
      paddingHorizontal: 10,
      fontSize: 14,
      color: colors.textPrimary,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    chip: {
      paddingHorizontal: 13,
      paddingVertical: 8,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
    },
    chipActive: {
      backgroundColor: colors.primary,
    },
    chipText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
      includeFontPadding: false,
    },
    chipTextActive: {
      color: colors.textInverse,
    },
    inlineRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 10,
    },
    secondaryBtn: {
      height: 42,
      paddingHorizontal: 14,
      borderRadius: Radius.md,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    eyeBtn: {
      width: 42,
      height: 42,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryBtn: {
      marginTop: Spacing.md,
      backgroundColor: colors.primary,
      borderRadius: Radius.md,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textInverse,
    },
    divider: {
      height: 1,
      backgroundColor: colors.borderSubtle,
      marginVertical: Spacing.md,
    },
    backupBtnRow: {
      flexDirection: 'row',
      gap: 10,
      marginTop: Spacing.md,
    },
    exportBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.primary,
      height: 44,
      borderRadius: Radius.md,
    },
    exportBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textInverse,
    },
    importToggleBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.primaryLight,
      height: 44,
      borderRadius: Radius.md,
    },
    importToggleText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    jsonTextarea: {
      minHeight: 120,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: Radius.md,
      padding: 10,
      fontSize: 12,
      color: colors.textPrimary,
    },
    aboutHeading: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
      marginBottom: 8,
    },
    aboutSubheading: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: 6,
    },
    aboutText: {
      fontSize: 13,
      color: colors.textSecondary,
      lineHeight: 21,
    },
  });
