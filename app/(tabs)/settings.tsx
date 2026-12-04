import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import { useTranslation } from 'react-i18next';
import { Card } from '@/src/components/Card';
import { exportAllDataAsJson, importAllDataFromJson } from '@/src/db/database';
import { syncRemoteFoodPacks } from '@/src/services/packUpdater';
import { calculateDailyTargets } from '@/src/services/tdee';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import {
  ActivityLevel,
  AIProvider,
  AppLanguage,
  BiologicalSex,
  GoalType,
  ThemeMode,
  WorkoutCalorieRatio,
} from '@/src/types/models';
import { AI_PROVIDER_PRESETS } from '@/src/services/ai';

const LANGUAGES: Array<{ code: AppLanguage; label: string }> = [
  { code: 'zh-HK', label: '繁體中文（香港）' },
  { code: 'zh-CN', label: '简体中文' },
  { code: 'en', label: 'English' },
];

const THEME_MODES: Array<{
  code: ThemeMode;
  icon: 'phone-portrait-outline' | 'sunny-outline' | 'moon-outline';
}> = [
  { code: 'system', icon: 'phone-portrait-outline' },
  { code: 'light', icon: 'sunny-outline' },
  { code: 'dark', icon: 'moon-outline' },
];

const ACTIVITY_OPTIONS: Array<{ code: ActivityLevel; label: string }> = [
  { code: 'sedentary', label: '久坐' },
  { code: 'light', label: '輕度活動' },
  { code: 'moderate', label: '中度活動' },
  { code: 'active', label: '經常運動' },
  { code: 'very_active', label: '高強度訓練' },
];

const GOALS: GoalType[] = ['cut', 'recomp', 'maintain', 'bulk'];
const RATIO_PRESETS: WorkoutCalorieRatio[] = [0, 0.5, 0.7, 0.8, 1];

export default function SettingsScreen() {
  const { t } = useTranslation();
  const { colors, themeMode } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const profile = useAppStore((s) => s.profile);
  const patchProfile = useAppStore((s) => s.patchProfile);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const setThemeMode = useAppStore((s) => s.setThemeMode);
  const bootstrap = useAppStore((s) => s.bootstrap);

  // 个人身体资料编辑状态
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
  const [customRatioStr, setCustomRatioStr] = useState(
    String(Math.round((profile?.workout_calorie_ratio ?? 0.8) * 100))
  );
  const [savedNotice, setSavedNotice] = useState(false);

  // JSON 备份恢复状态
  const [showImportBox, setShowImportBox] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [backupStatus, setBackupStatus] = useState<string | null>(null);

  // 云端食物库热更新状态
  const [syncingPacks, setSyncingPacks] = useState(false);
  const [packSyncStatus, setPackSyncStatus] = useState<string | null>(null);

  // AI 引擎与 API Key 状态
  const [aiProvider, setAiProvider] = useState<AIProvider>(profile?.ai_provider ?? 'qwen_intl');
  const [aiApiKey, setAiApiKey] = useState(
    profile?.ai_api_key ?? profile?.gemini_api_key ?? ''
  );
  const [aiModel, setAiModel] = useState(
    profile?.ai_model ?? AI_PROVIDER_PRESETS[profile?.ai_provider ?? 'qwen_intl'].defaultModel
  );
  const [aiBaseUrl, setAiBaseUrl] = useState(profile?.ai_base_url ?? '');
  const [showKeyText, setShowKeyText] = useState(false);
  const [keySavedNotice, setKeySavedNotice] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setSex(profile.sex);
    setHeightStr(String(profile.height_cm));
    setBirthYearStr(String(profile.birth_year));
    setWeightStr(String(profile.current_weight_kg));
    setTargetWeightStr(String(profile.target_weight_kg));
    setBodyFatStr(profile.body_fat_pct !== null ? String(profile.body_fat_pct) : '');
    setActivityLevel(profile.activity_level);
    setCustomRatioStr(String(Math.round(profile.workout_calorie_ratio * 100)));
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
      sex,
      height_cm: height,
      birth_year: Math.round(birthYear),
      current_weight_kg: currentWeight,
      target_weight_kg: Number.isFinite(targetWeight) && targetWeight > 25 ? targetWeight : currentWeight,
      body_fat_pct: bodyFat !== null && Number.isFinite(bodyFat) ? bodyFat : null,
      activity_level: activityLevel,
    });

    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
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
    setKeySavedNotice(true);
    setTimeout(() => setKeySavedNotice(false), 1800);
  };

  const handleSyncFoodPacks = async () => {
    setSyncingPacks(true);
    try {
      const summary = await syncRemoteFoodPacks();
      setPackSyncStatus(summary.message);
    } catch (err) {
      Alert.alert(
        '更新失敗',
        err instanceof Error ? err.message : '無法連線至雲端食物庫，請稍後重試。'
      );
    } finally {
      setSyncingPacks(false);
    }
  };

  const handleExportBackup = async () => {
    try {
      const json = await exportAllDataAsJson();
      await Share.share({
        title: 'BitePulse JSON 備份',
        message: json,
      });
      setBackupStatus('已匯出 JSON 備份內容，可儲存至備忘錄或雲端硬碟。');
    } catch {
      setBackupStatus('匯出失敗，請重試。');
    }
  };

  const handleImportBackup = async () => {
    if (!importJson.trim()) return;
    try {
      const stats = await importAllDataFromJson(importJson.trim());
      await bootstrap();
      setImportJson('');
      setShowImportBox(false);
      setBackupStatus(
        `還原成功：自訂食物 ${stats.foods} 筆、飲食 ${stats.foodLogs} 筆、運動 ${stats.workoutLogs} 筆、體重 ${stats.weightLogs} 筆。`
      );
    } catch (err) {
      Alert.alert('還原失敗', err instanceof Error ? err.message : '請確認貼上的 JSON 格式完整無誤。');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.pageTitle}>{t('settings.title')}</Text>

        {/* 外观主题（浅色 / 深色 / 跟随系统） */}
        <Card style={styles.sectionCard}>
          <Text style={styles.cardTitle}>{t('settings.themeSection')}</Text>
          <View style={styles.themeRow}>
            {THEME_MODES.map((item) => {
              const active = themeMode === item.code;
              return (
                <Pressable
                  key={item.code}
                  style={[styles.themeBtn, active && styles.themeBtnActive]}
                  onPress={() => setThemeMode(item.code)}
                >
                  <Ionicons
                    name={item.icon}
                    size={18}
                    color={active ? colors.primaryDark : colors.textSecondary}
                  />
                  <Text style={[styles.themeBtnText, active && styles.themeBtnTextActive]}>
                    {t(`settings.themes.${item.code}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        {/* 动态 TDEE 与身体资料表单 */}
        <Card style={styles.sectionCard}>
          <Text style={styles.cardTitle}>{t('settings.profileSection')}</Text>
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
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{opt.label}</Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable style={styles.saveProfileBtn} onPress={handleSaveBodyProfile}>
            <Text style={styles.saveProfileBtnText}>
              {savedNotice ? '✓ 已儲存並更新 TDEE' : '儲存身體資料並重算目標'}
            </Text>
          </Pressable>

          <View style={styles.divider} />

          <Text style={styles.fieldLabel}>{t('settings.goalType')}</Text>
          <View style={styles.chipRow}>
            {GOALS.map((goal) => {
              const active = profile.goal_type === goal;
              return (
                <Pressable
                  key={goal}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => patchProfile({ goal_type: goal })}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {t(`settings.goals.${goal}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>
            {t('settings.workoutRatio')}（推薦 80%，抵銷手錶約 20% 誤差）
          </Text>
          <View style={styles.chipRow}>
            {RATIO_PRESETS.map((ratio) => {
              const active = Math.round(profile.workout_calorie_ratio * 100) === Math.round(ratio * 100);
              return (
                <Pressable
                  key={ratio}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => {
                    setCustomRatioStr(String(Math.round(ratio * 100)));
                    patchProfile({ workout_calorie_ratio: ratio });
                  }}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {Math.round(ratio * 100)}%
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.customRatioRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={customRatioStr}
              onChangeText={setCustomRatioStr}
              keyboardType="number-pad"
              placeholder="自訂 0–100"
              placeholderTextColor={colors.textMuted}
            />
            <Pressable
              style={styles.applyRatioBtn}
              onPress={() => {
                const pct = Math.max(0, Math.min(100, Math.round(Number(customRatioStr) || 0)));
                setCustomRatioStr(String(pct));
                patchProfile({ workout_calorie_ratio: pct / 100 });
              }}
            >
              <Text style={styles.applyRatioBtnText}>套用 %</Text>
            </Pressable>
          </View>
        </Card>

        {/* 多引擎 AI 设定（支持阿里云百炼通义千问 / OpenAI 兼容 / Gemini） */}
        <Card style={styles.sectionCard}>
          <Text style={styles.cardTitle}>AI 營養引擎設定（香港直連推薦阿里雲百煉）</Text>
          <Text style={styles.fieldLabel}>選擇 AI 供應商</Text>
          <View style={styles.chipRow}>
            {(
              ['qwen_intl', 'qwen_hk', 'qwen_cn', 'custom_openai', 'gemini'] as AIProvider[]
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
          <Text style={styles.backupStatus}>{AI_PROVIDER_PRESETS[aiProvider].hint}</Text>

          <Text style={styles.fieldLabel}>
            API Key（僅保存在本機 SQLite，匯出備份時自動脫敏）
          </Text>
          <View style={styles.keyInputRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={aiApiKey}
              onChangeText={setAiApiKey}
              placeholder={
                aiProvider.startsWith('qwen')
                  ? '貼上阿里雲百煉 API Key (sk-...)'
                  : '貼上你的 API Key'
              }
              placeholderTextColor={colors.textMuted}
              secureTextEntry={!showKeyText}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Pressable style={styles.eyeBtn} onPress={() => setShowKeyText((v) => !v)}>
              <Ionicons
                name={showKeyText ? 'eye-off-outline' : 'eye-outline'}
                size={18}
                color={colors.textSecondary}
              />
            </Pressable>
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
                {aiProvider === 'custom_openai'
                  ? '自訂 Base URL'
                  : '專屬空間 Base URL（選填，留空預設使用共享域名）'}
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

          <Pressable style={styles.saveProfileBtn} onPress={handleSaveAIConfig}>
            <Text style={styles.saveProfileBtnText}>
              {keySavedNotice ? '✓ 已儲存 AI 引擎設定' : '儲存 AI 引擎設定'}
            </Text>
          </Pressable>
        </Card>

        {/* 云端食物库热更新（免重装 APK） */}
        <Card style={styles.sectionCard}>
          <Text style={styles.cardTitle}>雲端食物庫熱更新（免重裝 APK）</Text>
          <Text style={styles.fieldLabel}>
            從 GitHub 倉庫自動檢查並增量下載最新的香港連鎖餐廳新品數據包
          </Text>
          <Pressable
            style={[styles.saveProfileBtn, syncingPacks && { opacity: 0.7 }]}
            onPress={handleSyncFoodPacks}
            disabled={syncingPacks}
          >
            {syncingPacks ? (
              <ActivityIndicator color={colors.textInverse} />
            ) : (
              <Text style={styles.saveProfileBtnText}>檢查並同步最新餐廳食物庫</Text>
            )}
          </Pressable>
          {packSyncStatus && <Text style={styles.backupStatus}>{packSyncStatus}</Text>}
        </Card>

        {/* JSON 一键备份与恢复 */}
        <Card style={styles.sectionCard}>
          <Text style={styles.cardTitle}>本地資料備份與還原（JSON）</Text>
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
            <View style={styles.importBox}>
              <TextInput
                style={styles.jsonTextarea}
                multiline
                numberOfLines={5}
                value={importJson}
                onChangeText={setImportJson}
                placeholder='在此貼上先前匯出的 BitePulse JSON 備份內容...'
                placeholderTextColor={colors.textMuted}
                textAlignVertical="top"
              />
              <Pressable style={styles.saveProfileBtn} onPress={handleImportBackup}>
                <Text style={styles.saveProfileBtnText}>確認覆蓋並還原資料</Text>
              </Pressable>
            </View>
          )}

          {backupStatus && <Text style={styles.backupStatus}>{backupStatus}</Text>}
        </Card>

        {/* 三语切换 */}
        <Card style={styles.sectionCard}>
          <Text style={styles.cardTitle}>{t('settings.languageSection')}</Text>
          <View style={styles.langList}>
            {LANGUAGES.map((item) => {
              const active = profile.language === item.code;
              return (
                <Pressable
                  key={item.code}
                  style={[styles.langRow, active && styles.langRowActive]}
                  onPress={() => setLanguage(item.code)}
                >
                  <Text style={[styles.langLabel, active && styles.langLabelActive]}>
                    {item.label}
                  </Text>
                  {active && <Text style={styles.activeDot}>✓</Text>}
                </Pressable>
              );
            })}
          </View>
        </Card>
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
    content: {
      padding: Spacing.lg,
      paddingBottom: 40,
    },
    pageTitle: {
      fontSize: 22,
      fontWeight: '800',
      color: colors.textPrimary,
      marginBottom: Spacing.lg,
    },
    sectionCard: {
      marginBottom: Spacing.lg,
    },
    cardTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: Spacing.md,
    },
    themeRow: {
      flexDirection: 'row',
      gap: 8,
    },
    themeBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    themeBtnActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
    },
    themeBtnText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    themeBtnTextActive: {
      color: colors.primaryDark,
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
    twoCol: {
      flexDirection: 'row',
      gap: 10,
    },
    threeCol: {
      flexDirection: 'row',
      gap: 8,
    },
    input: {
      height: 40,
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
      paddingVertical: 7,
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
    },
    chipTextActive: {
      color: colors.textInverse,
    },
    saveProfileBtn: {
      marginTop: Spacing.md,
      backgroundColor: colors.primary,
      borderRadius: Radius.md,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
    },
    saveProfileBtnText: {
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
    },
    exportBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.primary,
      height: 42,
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
      height: 42,
      borderRadius: Radius.md,
    },
    importToggleText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    importBox: {
      marginTop: Spacing.md,
    },
    jsonTextarea: {
      minHeight: 110,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: Radius.md,
      padding: 10,
      fontSize: 12,
      color: colors.textPrimary,
    },
    backupStatus: {
      marginTop: 10,
      fontSize: 12,
      color: colors.primaryDark,
      lineHeight: 18,
    },
    keyInputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    eyeBtn: {
      width: 40,
      height: 40,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    customRatioRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 10,
    },
    applyRatioBtn: {
      height: 40,
      paddingHorizontal: 14,
      borderRadius: Radius.md,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    applyRatioBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    langList: {
      gap: 8,
    },
    langRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: Radius.md,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    langRowActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
    },
    langLabel: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    langLabelActive: {
      color: colors.primaryDark,
    },
    activeDot: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.primaryDark,
    },
  });
