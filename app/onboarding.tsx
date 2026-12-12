import React, { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Card } from '@/src/components/Card';
import {
  isValidBodyFatPct,
  MAX_VALID_BODY_FAT_PCT,
  MIN_VALID_BODY_FAT_PCT,
} from '@/src/domain/bodyMetrics';
import { calculateDailyTargets } from '@/src/services/tdee';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { ActivityLevel, BiologicalSex, GoalType } from '@/src/types/models';
import { hapticLight, hapticSelection, hapticSuccess } from '@/src/utils/haptics';

const ACTIVITY_OPTIONS: Array<{ id: ActivityLevel; label: string; desc: string }> = [
  { id: 'sedentary', label: '久坐辦公', desc: '幾乎不運動，日常步數少' },
  { id: 'light', label: '輕度活動', desc: '每週運動 1–3 次或經常步行' },
  { id: 'moderate', label: '中度活動', desc: '每週規律訓練 3–5 次' },
  { id: 'active', label: '經常運動', desc: '每週訓練 5–6 次或高日常活動量' },
  { id: 'very_active', label: '高強度訓練', desc: '每日高強度訓練或體力勞動工作' },
];

const GOAL_OPTIONS: Array<{ id: GoalType; label: string; desc: string }> = [
  { id: 'cut', label: '科學減脂', desc: '溫和熱量缺口，保留肌肉' },
  { id: 'recomp', label: '增肌減脂', desc: '高蛋白配比，優化體脂率' },
  { id: 'maintain', label: '健康維持', desc: '維持目前體重與代謝平衡' },
  { id: 'bulk', label: '乾淨增肌', desc: '適度熱量盈餘配合重訓' },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const profile = useAppStore((s) => s.profile);
  const patchProfile = useAppStore((s) => s.patchProfile);
  const logWeight = useAppStore((s) => s.logWeight);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [nickname, setNickname] = useState(
    profile?.nickname && profile.nickname !== 'BitePulse 用戶' ? profile.nickname : ''
  );
  const [sex, setSex] = useState<BiologicalSex>(profile?.sex ?? 'male');
  const [birthYear, setBirthYear] = useState(String(profile?.birth_year ?? 1998));
  const [heightCm, setHeightCm] = useState(String(profile?.height_cm ?? 170));
  const [currentWeight, setCurrentWeight] = useState(String(profile?.current_weight_kg ?? 65));
  const [targetWeight, setTargetWeight] = useState(String(profile?.target_weight_kg ?? 60));
  const [bodyFatStr, setBodyFatStr] = useState(
    profile?.body_fat_pct !== null && profile?.body_fat_pct !== undefined
      ? String(profile.body_fat_pct)
      : ''
  );
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(
    profile?.activity_level ?? 'light'
  );
  const [goalType, setGoalType] = useState<GoalType>(profile?.goal_type ?? 'cut');
  const [saving, setSaving] = useState(false);

  const parsedValidBodyFat = useMemo<number | null>(() => {
    const trimmed = bodyFatStr.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    return isValidBodyFatPct(num) ? Math.round(num * 10) / 10 : null;
  }, [bodyFatStr]);

  const previewTargets = useMemo(() => {
    if (!profile) return null;
    const h = Number(heightCm) || 170;
    const w = Number(currentWeight) || 65;
    const tw = Number(targetWeight) || 60;
    const by = Number(birthYear) || 1998;
    return calculateDailyTargets(
      {
        ...profile,
        sex,
        height_cm: Math.max(120, Math.min(230, h)),
        current_weight_kg: Math.max(30, Math.min(220, w)),
        target_weight_kg: Math.max(30, Math.min(220, tw)),
        body_fat_pct: parsedValidBodyFat,
        birth_year: Math.max(1940, Math.min(2015, by)),
        activity_level: activityLevel,
        goal_type: goalType,
      },
      0
    );
  }, [
    profile,
    sex,
    heightCm,
    currentWeight,
    targetWeight,
    parsedValidBodyFat,
    birthYear,
    activityLevel,
    goalType,
  ]);

  const validateBodyFatIfPresent = (): boolean => {
    const trimmed = bodyFatStr.trim();
    if (!trimmed) return true;
    if (!isValidBodyFatPct(Number(trimmed))) {
      Alert.alert(
        '體脂率數值無效',
        `請輸入 ${MIN_VALID_BODY_FAT_PCT}% – ${MAX_VALID_BODY_FAT_PCT}% 之間的體脂率，或留空略過。`
      );
      return false;
    }
    return true;
  };

  const handleFinish = async () => {
    if (!validateBodyFatIfPresent()) return;
    setSaving(true);
    try {
      const h = Math.max(120, Math.min(230, Number(heightCm) || 170));
      const w = Math.max(30, Math.min(220, Number(currentWeight) || 65));
      const tw = Math.max(30, Math.min(220, Number(targetWeight) || 60));
      const by = Math.max(1940, Math.min(2015, Number(birthYear) || 1998));

      await patchProfile({
        nickname: nickname.trim() || 'BitePulse 用戶',
        sex,
        birth_year: by,
        height_cm: h,
        current_weight_kg: w,
        target_weight_kg: tw,
        body_fat_pct: parsedValidBodyFat,
        activity_level: activityLevel,
        goal_type: goalType,
        has_onboarded: 1,
      });
      await logWeight(w, parsedValidBodyFat ?? undefined, '初始體重');
      hapticSuccess();
      router.replace('/(tabs)');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/* 頂部步驟條 */}
          <View style={styles.topRow}>
            <View style={styles.brandRow}>
              <View style={styles.brandDot} />
              <Text style={styles.brandText}>BitePulse</Text>
            </View>
            <Text style={styles.stepLabel}>步驟 {step} / 3</Text>
          </View>

          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${(step / 3) * 100}%` }]} />
          </View>

          {step === 1 && (
            <View style={styles.stepWrap}>
              <Text style={styles.title}>歡迎使用 BitePulse</Text>
              <Text style={styles.subtitle}>
                只需 30 秒設定你的基本資料，我們會自動為你計算精準的每日熱量與 4+3 營養配額。所有資料 100% 儲存在你的手機本地，亦支援登入雲端自動同步。
              </Text>

              <Pressable
                style={styles.cloudRestoreLink}
                onPress={() => {
                  hapticLight();
                  router.push({ pathname: '/profile-setting', params: { section: 'cloud' } });
                }}
              >
                <Ionicons name="cloud-download-outline" size={16} color={colors.primary} />
                <Text style={styles.cloudRestoreText}>
                  換機或重裝？點此登入雲端帳號一鍵還原資料
                </Text>
              </Pressable>

              <Card style={styles.card}>
                <Text style={styles.fieldLabel}>你的稱呼 / 暱稱</Text>
                <TextInput
                  style={styles.input}
                  placeholder="例如：阿明 / Chris"
                  placeholderTextColor={colors.textMuted}
                  value={nickname}
                  onChangeText={setNickname}
                />

                <Text style={styles.fieldLabel}>生理性別（用於計算基礎代謝 BMR）</Text>
                <View style={styles.twoCol}>
                  {(
                    [
                      { id: 'male', label: '男性', icon: 'male' },
                      { id: 'female', label: '女性', icon: 'female' },
                    ] as const
                  ).map((item) => {
                    const active = sex === item.id;
                    return (
                      <Pressable
                        key={item.id}
                        style={[styles.choiceBtn, active && styles.choiceBtnActive]}
                        onPress={() => {
                          hapticSelection();
                          setSex(item.id);
                        }}
                      >
                        <Ionicons
                          name={item.icon}
                          size={18}
                          color={active ? colors.textInverse : colors.textSecondary}
                        />
                        <Text style={[styles.choiceText, active && styles.choiceTextActive]}>
                          {item.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={styles.fieldLabel}>出生年份</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="number-pad"
                  maxLength={4}
                  value={birthYear}
                  onChangeText={setBirthYear}
                  placeholder="例如：1998"
                  placeholderTextColor={colors.textMuted}
                />
              </Card>
            </View>
          )}

          {step === 2 && (
            <View style={styles.stepWrap}>
              <Text style={styles.title}>你的身體數據</Text>
              <Text style={styles.subtitle}>
                這些數值隨時可在「個人 → 編輯身體資料」修改，後續記錄新體重時目標也會自動更新。
              </Text>

              <Card style={styles.card}>
                <Text style={styles.fieldLabel}>身高 (cm)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="decimal-pad"
                  value={heightCm}
                  onChangeText={setHeightCm}
                  placeholder="170"
                  placeholderTextColor={colors.textMuted}
                />

                <Text style={styles.fieldLabel}>目前體重 (kg)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="decimal-pad"
                  value={currentWeight}
                  onChangeText={setCurrentWeight}
                  placeholder="65"
                  placeholderTextColor={colors.textMuted}
                />

                <Text style={styles.fieldLabel}>目標體重 (kg)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="decimal-pad"
                  value={targetWeight}
                  onChangeText={setTargetWeight}
                  placeholder="60"
                  placeholderTextColor={colors.textMuted}
                />

                <Text style={styles.fieldLabel}>
                  體脂率 %（選填，啟用 Katch-McArdle 瘦體重精準公式）
                </Text>
                <TextInput
                  style={styles.input}
                  keyboardType="decimal-pad"
                  value={bodyFatStr}
                  onChangeText={setBodyFatStr}
                  placeholder="例如：18（留空使用標準公式）"
                  placeholderTextColor={colors.textMuted}
                />
              </Card>
            </View>
          )}

          {step === 3 && (
            <View style={styles.stepWrap}>
              <Text style={styles.title}>日常活動量與目標</Text>
              <Text style={styles.subtitle}>
                選擇最貼近你平時生活狀態的選項，下方會即時算出你的專屬每日配額。
              </Text>

              <Text style={styles.groupHeading}>日常活動量</Text>
              <View style={styles.optionList}>
                {ACTIVITY_OPTIONS.map((opt) => {
                  const active = activityLevel === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      style={[styles.optionCard, active && styles.optionCardActive]}
                      onPress={() => {
                        hapticSelection();
                        setActivityLevel(opt.id);
                      }}
                    >
                      <Text style={[styles.optionTitle, active && styles.optionTitleActive]}>
                        {opt.label}
                      </Text>
                      <Text style={styles.optionDesc}>{opt.desc}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.groupHeading}>目標模式</Text>
              <View style={styles.twoColWrap}>
                {GOAL_OPTIONS.map((opt) => {
                  const active = goalType === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      style={[styles.goalCard, active && styles.optionCardActive]}
                      onPress={() => {
                        hapticSelection();
                        setGoalType(opt.id);
                      }}
                    >
                      <Text style={[styles.optionTitle, active && styles.optionTitleActive]}>
                        {opt.label}
                      </Text>
                      <Text style={styles.optionDesc}>{opt.desc}</Text>
                    </Pressable>
                  );
                })}
              </View>

              {previewTargets && (
                <Card style={styles.previewCard}>
                  <Text style={styles.previewLabel}>
                    你的專屬每日營養預算
                    {parsedValidBodyFat !== null
                      ? ` · ✨ Katch-McArdle 瘦體重公式 (${parsedValidBodyFat}%)`
                      : ''}
                  </Text>
                  <Text style={styles.previewKcal}>
                    {previewTargets.calories} <Text style={styles.previewUnit}>kcal / 日</Text>
                  </Text>
                  <View style={styles.previewMacrosRow}>
                    <Text style={styles.previewMacroItem}>蛋白質 {previewTargets.protein}g</Text>
                    <Text style={styles.previewMacroItem}>碳水 {previewTargets.carbs}g</Text>
                    <Text style={styles.previewMacroItem}>脂肪 {previewTargets.fat}g</Text>
                  </View>
                </Card>
              )}
            </View>
          )}
        </ScrollView>

        {/* 底部操作列 */}
        <View style={styles.footer}>
          {step > 1 ? (
            <Pressable
              style={styles.backBtn}
              onPress={() => {
                hapticLight();
                setStep((s) => (s === 3 ? 2 : 1));
              }}
            >
              <Text style={styles.backBtnText}>上一步</Text>
            </Pressable>
          ) : null}

          <Pressable
            style={[styles.nextBtn, saving && { opacity: 0.6 }]}
            disabled={saving}
            onPress={() => {
              hapticLight();
              if (step === 2 && !validateBodyFatIfPresent()) {
                return;
              }
              if (step < 3) {
                setStep((s) => (s === 1 ? 2 : 3));
              } else {
                handleFinish();
              }
            }}
          >
            <Text style={styles.nextBtnText}>
              {step < 3 ? '下一步' : saving ? '建立檔案中...' : '開始使用 BitePulse'}
            </Text>
            <Ionicons
              name={step < 3 ? 'arrow-forward' : 'checkmark-circle'}
              size={18}
              color={colors.textInverse}
            />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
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
      paddingBottom: 32,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    brandRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    brandDot: {
      width: 10,
      height: 10,
      borderRadius: Radius.full,
      backgroundColor: colors.primary,
    },
    brandText: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    stepLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    progressTrack: {
      height: 6,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
      overflow: 'hidden',
      marginBottom: Spacing.xl,
    },
    progressFill: {
      height: '100%',
      borderRadius: Radius.full,
      backgroundColor: colors.primary,
    },
    stepWrap: {
      gap: 10,
    },
    title: {
      fontSize: 24,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    subtitle: {
      fontSize: 13,
      lineHeight: 20,
      color: colors.textSecondary,
      marginBottom: 8,
    },
    cloudRestoreLink: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.primaryLight,
      borderRadius: Radius.md,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginBottom: 4,
    },
    cloudRestoreText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    card: {
      gap: 10,
    },
    fieldLabel: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textPrimary,
      marginTop: 4,
    },
    input: {
      height: 46,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: 14,
      fontSize: 15,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    twoCol: {
      flexDirection: 'row',
      gap: 10,
    },
    choiceBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      height: 46,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
    },
    choiceBtnActive: {
      backgroundColor: colors.primary,
    },
    choiceText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    choiceTextActive: {
      color: colors.textInverse,
    },
    groupHeading: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textSecondary,
      marginTop: 6,
    },
    optionList: {
      gap: 8,
    },
    optionCard: {
      backgroundColor: colors.surface,
      borderRadius: Radius.lg,
      borderWidth: 1.5,
      borderColor: colors.borderSubtle,
      padding: 12,
    },
    optionCardActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },
    optionTitle: {
      fontSize: 14,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    optionTitleActive: {
      color: colors.primaryDark,
    },
    optionDesc: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 2,
    },
    twoColWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    goalCard: {
      width: '48.5%',
      backgroundColor: colors.surface,
      borderRadius: Radius.lg,
      borderWidth: 1.5,
      borderColor: colors.borderSubtle,
      padding: 12,
    },
    previewCard: {
      marginTop: 8,
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
      alignItems: 'center',
      gap: 6,
    },
    previewLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    previewKcal: {
      fontSize: 30,
      fontWeight: '800',
      color: colors.primaryDark,
      fontVariant: ['tabular-nums'],
    },
    previewUnit: {
      fontSize: 13,
      fontWeight: '700',
    },
    previewMacrosRow: {
      flexDirection: 'row',
      gap: 14,
    },
    previewMacroItem: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    footer: {
      flexDirection: 'row',
      gap: 10,
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
      borderTopWidth: 1,
      borderTopColor: colors.borderSubtle,
      backgroundColor: colors.background,
    },
    backBtn: {
      height: 50,
      paddingHorizontal: 18,
      borderRadius: Radius.lg,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    backBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    nextBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      height: 50,
      borderRadius: Radius.lg,
      backgroundColor: colors.primary,
    },
    nextBtnText: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.textInverse,
    },
  });
