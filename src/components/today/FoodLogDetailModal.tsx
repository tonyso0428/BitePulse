import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { isSuspectedSodiumSugarSwap } from '@/src/domain/nutrition';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { FoodLog, MealType } from '@/src/types/models';
import { hapticSelection, hapticSuccess } from '@/src/utils/haptics';

const MEAL_ORDER: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export interface FoodLogDetailPatch {
  quantity: number;
  meal_type: MealType;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodium: number;
  sugar: number;
}

interface FoodLogDetailModalProps {
  log: FoodLog | null;
  onClose: () => void;
  onSaveDetails: (id: string, patch: FoodLogDetailPatch) => Promise<void>;
}

export function FoodLogDetailModal({
  log,
  onClose,
  onSaveDetails,
}: FoodLogDetailModalProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [editQtyStr, setEditQtyStr] = useState('1');
  const [editMealType, setEditMealType] = useState<MealType>('lunch');
  const [showNutritionEdit, setShowNutritionEdit] = useState(false);
  const [editNutrients, setEditNutrients] = useState({
    calories: '',
    protein: '',
    carbs: '',
    fat: '',
    fiber: '',
    sodium: '',
    sugar: '',
  });

  useEffect(() => {
    if (!log) return;
    setEditQtyStr(String(log.quantity));
    setEditMealType(log.meal_type);
    setShowNutritionEdit(false);
    setEditNutrients({
      calories: String(Math.round(log.calories)),
      protein: String(log.protein),
      carbs: String(log.carbs),
      fat: String(log.fat),
      fiber: String(log.fiber),
      sodium: String(Math.round(log.sodium)),
      sugar: String(log.sugar),
    });
  }, [log]);

  const syncNutrientsForQty = (entry: FoodLog, nextQty: number) => {
    const factor = nextQty / Math.max(0.01, entry.quantity);
    const r1 = (v: number) => String(Math.round(v * factor * 10) / 10);
    setEditNutrients({
      calories: String(Math.round(entry.calories * factor)),
      protein: r1(entry.protein),
      carbs: r1(entry.carbs),
      fat: r1(entry.fat),
      fiber: r1(entry.fiber),
      sodium: String(Math.round(entry.sodium * factor)),
      sugar: r1(entry.sugar),
    });
  };

  const commitSave = async (sodiumVal: number, sugarVal: number) => {
    if (!log) return;
    const num = Number(editQtyStr);
    if (!Number.isFinite(num) || num <= 0) return;

    await onSaveDetails(log.id, {
      quantity: num,
      meal_type: editMealType,
      calories: Number(editNutrients.calories) || 0,
      protein: Number(editNutrients.protein) || 0,
      carbs: Number(editNutrients.carbs) || 0,
      fat: Number(editNutrients.fat) || 0,
      fiber: Number(editNutrients.fiber) || 0,
      sodium: sodiumVal,
      sugar: sugarVal,
    });
    hapticSuccess();
    onClose();
  };

  const handlePressSave = async () => {
    if (!log) return;
    const num = Number(editQtyStr);
    if (!Number.isFinite(num) || num <= 0) return;

    const nextSodium = Math.max(0, Number(editNutrients.sodium) || 0);
    const nextSugar = Math.max(0, Number(editNutrients.sugar) || 0);

    if (isSuspectedSodiumSugarSwap(nextSodium, nextSugar)) {
      Alert.alert(
        '偵測到疑似「鈉 / 糖」數值顛倒',
        `目前數值為「糖 ${nextSugar}g / 鈉 ${nextSodium}mg」。一般單餐糖極少超過 150g，是否自動對調為「鈉 ${Math.round(nextSugar)}mg / 糖 ${nextSodium}g」？`,
        [
          { text: '取消', style: 'cancel' },
          {
            text: '原樣儲存',
            onPress: () => {
              commitSave(nextSodium, nextSugar);
            },
          },
          {
            text: '自動對調並儲存',
            onPress: () => {
              commitSave(Math.round(nextSugar), nextSodium);
            },
          },
        ]
      );
      return;
    }

    await commitSave(nextSodium, nextSugar);
  };

  return (
    <Modal
      visible={log !== null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          {log && (
            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 560 }}>
              <View style={styles.header}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.title} numberOfLines={2}>
                    {log.food_name_snapshot}
                  </Text>
                  <Text style={styles.subMeta}>
                    {log.brand_snapshot ? `${log.brand_snapshot} · ` : ''}
                    {log.unit_mode === 'serving'
                      ? `${log.serving_label} (${log.serving_grams}g)`
                      : '按克數 (g)'}
                  </Text>
                </View>
                <Pressable onPress={onClose} hitSlop={8}>
                  <Ionicons name="close" size={20} color={colors.textSecondary} />
                </Pressable>
              </View>

              <View style={styles.detailNutriCard}>
                <View style={styles.detailKcalRow}>
                  <Text style={styles.detailKcalLabel}>總熱量</Text>
                  <Text style={styles.detailKcalVal}>
                    {Math.round(Number(editNutrients.calories) || 0)} kcal
                  </Text>
                </View>
                <View style={styles.detailMacroGrid}>
                  <View style={styles.detailMacroCell}>
                    <Text style={styles.detailMacroLabel}>蛋白質</Text>
                    <Text style={[styles.detailMacroVal, { color: colors.protein }]}>
                      {editNutrients.protein || '0'}g
                    </Text>
                  </View>
                  <View style={styles.detailMacroCell}>
                    <Text style={styles.detailMacroLabel}>碳水</Text>
                    <Text style={[styles.detailMacroVal, { color: colors.carbs }]}>
                      {editNutrients.carbs || '0'}g
                    </Text>
                  </View>
                  <View style={styles.detailMacroCell}>
                    <Text style={styles.detailMacroLabel}>脂肪</Text>
                    <Text style={[styles.detailMacroVal, { color: colors.fat }]}>
                      {editNutrients.fat || '0'}g
                    </Text>
                  </View>
                  <View style={styles.detailMacroCell}>
                    <Text style={styles.detailMacroLabel}>膳食纖維</Text>
                    <Text style={[styles.detailMacroVal, { color: colors.fiber }]}>
                      {editNutrients.fiber || '0'}g
                    </Text>
                  </View>
                  <View style={styles.detailMacroCell}>
                    <Text style={styles.detailMacroLabel}>鈉</Text>
                    <Text
                      style={[
                        styles.detailMacroVal,
                        (Number(editNutrients.sodium) || 0) >= 1200
                          ? { color: colors.danger }
                          : { color: colors.sodium },
                      ]}
                    >
                      {Math.round(Number(editNutrients.sodium) || 0)}mg
                    </Text>
                  </View>
                  <View style={styles.detailMacroCell}>
                    <Text style={styles.detailMacroLabel}>糖</Text>
                    <Text
                      style={[
                        styles.detailMacroVal,
                        (Number(editNutrients.sugar) || 0) >= 50
                          ? { color: colors.danger }
                          : { color: colors.sugar },
                      ]}
                    >
                      {editNutrients.sugar || '0'}g
                    </Text>
                  </View>
                </View>
              </View>

              <Text style={styles.fieldLabel}>
                份量（{log.unit_mode === 'serving' ? log.serving_label : '克 g'}）
              </Text>
              <View style={styles.qtyRow}>
                <Pressable
                  style={styles.qtyStepBtn}
                  onPress={() => {
                    hapticSelection();
                    const step = log.unit_mode === 'serving' ? 0.5 : 25;
                    const cur = Number(editQtyStr) || log.quantity;
                    const next = Math.max(
                      log.unit_mode === 'serving' ? 0.5 : 10,
                      Math.round((cur - step) * 10) / 10
                    );
                    setEditQtyStr(String(next));
                    syncNutrientsForQty(log, next);
                  }}
                >
                  <Ionicons name="remove" size={20} color={colors.textPrimary} />
                </Pressable>
                <TextInput
                  style={styles.qtyInput}
                  keyboardType="decimal-pad"
                  value={editQtyStr}
                  onChangeText={(txt) => {
                    setEditQtyStr(txt);
                    const parsed = Number(txt);
                    if (Number.isFinite(parsed) && parsed > 0) {
                      syncNutrientsForQty(log, parsed);
                    }
                  }}
                />
                <Pressable
                  style={styles.qtyStepBtn}
                  onPress={() => {
                    hapticSelection();
                    const step = log.unit_mode === 'serving' ? 0.5 : 25;
                    const cur = Number(editQtyStr) || log.quantity;
                    const next = Math.round((cur + step) * 10) / 10;
                    setEditQtyStr(String(next));
                    syncNutrientsForQty(log, next);
                  }}
                >
                  <Ionicons name="add" size={20} color={colors.textPrimary} />
                </Pressable>
              </View>

              <View style={styles.presetsRow}>
                {(log.unit_mode === 'serving' ? [0.5, 1, 1.5, 2] : [50, 100, 150, 200]).map(
                  (val) => (
                    <Pressable
                      key={val}
                      style={[
                        styles.presetPill,
                        Number(editQtyStr) === val && styles.presetPillActive,
                      ]}
                      onPress={() => {
                        hapticSelection();
                        setEditQtyStr(String(val));
                        syncNutrientsForQty(log, val);
                      }}
                    >
                      <Text
                        style={[
                          styles.presetPillText,
                          Number(editQtyStr) === val && styles.presetPillTextActive,
                        ]}
                      >
                        {val}
                        {log.unit_mode === 'serving' ? ' 份' : 'g'}
                      </Text>
                    </Pressable>
                  )
                )}
              </View>

              <Text style={styles.fieldLabel}>所屬餐次（也可直接按住 ≡ 拖動換餐）</Text>
              <View style={styles.presetsRow}>
                {MEAL_ORDER.map((m) => {
                  const active = editMealType === m;
                  return (
                    <Pressable
                      key={m}
                      style={[styles.presetPill, active && styles.presetPillActive]}
                      onPress={() => {
                        hapticSelection();
                        setEditMealType(m);
                      }}
                    >
                      <Text
                        style={[styles.presetPillText, active && styles.presetPillTextActive]}
                      >
                        {t(`meals.${m}`)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                style={styles.nutriEditToggle}
                onPress={() => {
                  hapticSelection();
                  setShowNutritionEdit((v) => !v);
                }}
              >
                <Ionicons name="create-outline" size={15} color={colors.primaryDark} />
                <Text style={styles.nutriEditToggleText}>
                  {showNutritionEdit
                    ? '收合營養數值編輯'
                    : '手動修正 7 項營養數值（如修改鈉／糖）'}
                </Text>
                <Ionicons
                  name={showNutritionEdit ? 'chevron-up' : 'chevron-down'}
                  size={15}
                  color={colors.textMuted}
                />
              </Pressable>

              {showNutritionEdit && (
                <View style={styles.nutriEditGrid}>
                  {(
                    [
                      { key: 'calories', label: '熱量 (kcal)' },
                      { key: 'protein', label: '蛋白 (g)' },
                      { key: 'carbs', label: '碳水 (g)' },
                      { key: 'fat', label: '脂肪 (g)' },
                      { key: 'fiber', label: '纖維 (g)' },
                      { key: 'sodium', label: '鈉 (mg)' },
                      { key: 'sugar', label: '糖 (g)' },
                    ] as const
                  ).map((field) => (
                    <View key={field.key} style={styles.nutriEditCell}>
                      <Text style={styles.nutriEditLabel}>{field.label}</Text>
                      <TextInput
                        style={styles.nutriEditInput}
                        keyboardType="decimal-pad"
                        value={editNutrients[field.key]}
                        onChangeText={(val) =>
                          setEditNutrients((prev) => ({ ...prev, [field.key]: val }))
                        }
                      />
                    </View>
                  ))}
                </View>
              )}

              <Pressable style={styles.saveBtn} onPress={handlePressSave}>
                <Text style={styles.saveBtnText}>儲存修改</Text>
              </Pressable>
            </ScrollView>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.62)',
      justifyContent: 'center',
      padding: Spacing.lg,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: Radius.xl,
      padding: Spacing.lg,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Spacing.md,
    },
    title: { fontSize: 17, fontWeight: '800', color: colors.textPrimary },
    subMeta: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
    detailNutriCard: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      padding: 12,
      marginBottom: 14,
      gap: 10,
    },
    detailKcalRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      borderBottomWidth: 1,
      borderBottomColor: colors.borderSubtle,
      paddingBottom: 8,
    },
    detailKcalLabel: { fontSize: 12, fontWeight: '700', color: colors.textSecondary },
    detailKcalVal: {
      fontSize: 20,
      fontWeight: '800',
      color: colors.primaryDark,
      fontVariant: ['tabular-nums'],
    },
    detailMacroGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 },
    detailMacroCell: { width: '33.33%', alignItems: 'center', gap: 2 },
    detailMacroLabel: { fontSize: 11, fontWeight: '600', color: colors.textMuted },
    detailMacroVal: { fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
    fieldLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
      marginBottom: 8,
    },
    qtyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginBottom: 12,
    },
    qtyStepBtn: {
      width: 44,
      height: 44,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    qtyInput: {
      flex: 1,
      height: 44,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      textAlign: 'center',
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    presetsRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
    presetPill: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
    },
    presetPillActive: { backgroundColor: colors.primaryLight },
    presetPillText: { fontSize: 12, fontWeight: '700', color: colors.textSecondary },
    presetPillTextActive: { color: colors.primaryDark },
    nutriEditToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginBottom: 12,
      gap: 6,
    },
    nutriEditToggleText: {
      flex: 1,
      fontSize: 12,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    nutriEditGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 14,
    },
    nutriEditCell: { width: '30.5%', gap: 4 },
    nutriEditLabel: { fontSize: 11, fontWeight: '600', color: colors.textSecondary },
    nutriEditInput: {
      height: 36,
      borderRadius: Radius.sm,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 8,
      fontSize: 13,
      fontWeight: '700',
      color: colors.textPrimary,
      textAlign: 'center',
    },
    saveBtn: {
      height: 46,
      borderRadius: Radius.lg,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    saveBtnText: { fontSize: 15, fontWeight: '800', color: colors.textInverse },
  });
