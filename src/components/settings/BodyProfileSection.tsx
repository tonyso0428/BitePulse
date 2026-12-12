import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Card } from '@/src/components/Card';
import {
  isValidBodyFatPct,
  MAX_VALID_BODY_FAT_PCT,
  MIN_VALID_BODY_FAT_PCT,
} from '@/src/domain/bodyMetrics';
import { calculateDailyTargets, getActiveBmrFormula } from '@/src/domain/metabolism';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { ActivityLevel, BiologicalSex, UserProfile } from '@/src/types/models';

const ACTIVITY_OPTIONS: Array<{ code: ActivityLevel; label: string }> = [
  { code: 'sedentary', label: '久坐' },
  { code: 'light', label: '輕度活動' },
  { code: 'moderate', label: '中度活動' },
  { code: 'active', label: '經常運動' },
  { code: 'very_active', label: '高強度訓練' },
];

interface BodyProfileSectionProps {
  profile: UserProfile;
  patchProfile: (patch: Partial<Omit<UserProfile, 'id' | 'updated_at'>>) => Promise<void>;
  onNotice: (msg: string) => void;
}

export function BodyProfileSection({
  profile,
  patchProfile,
  onNotice,
}: BodyProfileSectionProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [nickname, setNickname] = useState(profile.nickname ?? 'BitePulse 用戶');
  const [sex, setSex] = useState<BiologicalSex>(profile.sex);
  const [heightStr, setHeightStr] = useState(String(profile.height_cm));
  const [birthYearStr, setBirthYearStr] = useState(String(profile.birth_year));
  const [weightStr, setWeightStr] = useState(String(profile.current_weight_kg));
  const [targetWeightStr, setTargetWeightStr] = useState(String(profile.target_weight_kg));
  const [bodyFatStr, setBodyFatStr] = useState(
    profile.body_fat_pct !== null && profile.body_fat_pct !== undefined
      ? String(profile.body_fat_pct)
      : ''
  );
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(profile.activity_level);

  useEffect(() => {
    setNickname(profile.nickname || 'BitePulse 用戶');
    setSex(profile.sex);
    setHeightStr(String(profile.height_cm));
    setBirthYearStr(String(profile.birth_year));
    setWeightStr(String(profile.current_weight_kg));
    setTargetWeightStr(String(profile.target_weight_kg));
    setBodyFatStr(profile.body_fat_pct !== null ? String(profile.body_fat_pct) : '');
    setActivityLevel(profile.activity_level);
  }, [profile]);

  const livePreviewProfile = useMemo<UserProfile>(() => {
    const h = Number(heightStr);
    const by = Number(birthYearStr);
    const w = Number(weightStr);
    const tw = Number(targetWeightStr);
    const rawBf = bodyFatStr.trim() ? Number(bodyFatStr) : null;
    return {
      ...profile,
      sex,
      height_cm: Number.isFinite(h) && h >= 100 && h <= 240 ? h : profile.height_cm,
      birth_year: Number.isFinite(by) && by >= 1925 && by <= 2020 ? by : profile.birth_year,
      current_weight_kg: Number.isFinite(w) && w >= 25 && w <= 250 ? w : profile.current_weight_kg,
      target_weight_kg: Number.isFinite(tw) && tw >= 25 && tw <= 250 ? tw : profile.target_weight_kg,
      body_fat_pct: isValidBodyFatPct(rawBf) ? Math.round(rawBf * 10) / 10 : null,
      activity_level: activityLevel,
    };
  }, [profile, sex, heightStr, birthYearStr, weightStr, targetWeightStr, bodyFatStr, activityLevel]);

  const targets = useMemo(() => calculateDailyTargets(livePreviewProfile, 0), [livePreviewProfile]);
  const activeFormula = getActiveBmrFormula(livePreviewProfile);

  const handleSave = async () => {
    const height = Number(heightStr);
    const birthYear = Number(birthYearStr);
    const currentWeight = Number(weightStr);
    const targetWeight = Number(targetWeightStr);
    const trimmedBf = bodyFatStr.trim();
    const parsedBf = trimmedBf !== '' ? Number(trimmedBf) : null;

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
    if (trimmedBf !== '' && !isValidBodyFatPct(parsedBf)) {
      Alert.alert(
        '體脂率數值無效',
        `請輸入合理體脂率（${MIN_VALID_BODY_FAT_PCT}% – ${MAX_VALID_BODY_FAT_PCT}%），或留空使用標準 Mifflin-St Jeor 公式。`
      );
      return;
    }

    const normalizedBf =
      parsedBf !== null && isValidBodyFatPct(parsedBf) ? Math.round(parsedBf * 10) / 10 : null;

    await patchProfile({
      nickname: nickname.trim() || 'BitePulse 用戶',
      sex,
      height_cm: height,
      birth_year: Math.round(birthYear),
      current_weight_kg: currentWeight,
      target_weight_kg:
        Number.isFinite(targetWeight) && targetWeight > 25 ? targetWeight : currentWeight,
      body_fat_pct: normalizedBf,
      activity_level: activityLevel,
    });
    onNotice(
      normalizedBf !== null
        ? `✓ 身體資料已儲存，已啟用 Katch-McArdle 瘦體重公式（體脂 ${normalizedBf}%）`
        : '✓ 身體資料已儲存，BMR 與 TDEE 已即時重算'
    );
  };

  return (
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

      <View
        style={[
          styles.formulaBadge,
          activeFormula === 'katch_mcardle' && styles.formulaBadgeActive,
        ]}
      >
        <Ionicons
          name={activeFormula === 'katch_mcardle' ? 'sparkles' : 'calculator-outline'}
          size={14}
          color={activeFormula === 'katch_mcardle' ? colors.primaryDark : colors.textSecondary}
        />
        <Text
          style={[
            styles.formulaBadgeText,
            activeFormula === 'katch_mcardle' && styles.formulaBadgeTextActive,
          ]}
        >
          {activeFormula === 'katch_mcardle'
            ? `✨ 已啟用 Katch-McArdle 瘦體重精準公式（體脂 ${livePreviewProfile.body_fat_pct}%）`
            : '標準 Mifflin-St Jeor 公式（填入體脂率可啟用瘦體重精準算法）'}
        </Text>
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
            placeholder="4–60"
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

      <Pressable style={styles.primaryBtn} onPress={handleSave}>
        <Text style={styles.primaryBtnText}>儲存身體資料並重算目標</Text>
      </Pressable>
    </Card>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: { marginBottom: Spacing.lg },
    formulaGrid: { flexDirection: 'row', gap: 10, marginBottom: Spacing.sm },
    formulaBox: {
      flex: 1,
      backgroundColor: colors.primaryLight,
      borderRadius: Radius.md,
      padding: 12,
    },
    formulaLabel: { fontSize: 12, color: colors.primaryDark, fontWeight: '600' },
    formulaValue: { fontSize: 18, fontWeight: '800', color: colors.textPrimary, marginTop: 4 },
    formulaBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      paddingHorizontal: 10,
      paddingVertical: 8,
      marginBottom: Spacing.xs,
    },
    formulaBadgeActive: {
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    formulaBadgeText: {
      flex: 1,
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    formulaBadgeTextActive: {
      color: colors.primaryDark,
      fontWeight: '700',
    },
    fieldLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
      marginTop: Spacing.sm,
      marginBottom: 6,
    },
    twoCol: { flexDirection: 'row', gap: 10 },
    threeCol: { flexDirection: 'row', gap: 8 },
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
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      paddingHorizontal: 13,
      paddingVertical: 8,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
    },
    chipActive: { backgroundColor: colors.primary },
    chipText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
      includeFontPadding: false,
    },
    chipTextActive: { color: colors.textInverse },
    primaryBtn: {
      marginTop: Spacing.md,
      backgroundColor: colors.primary,
      borderRadius: Radius.md,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryBtnText: { fontSize: 14, fontWeight: '700', color: colors.textInverse },
  });
