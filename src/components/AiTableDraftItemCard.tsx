import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isSuspectedSodiumSugarSwap } from '@/src/domain/nutrition';
import { Radius, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';

export interface EditableTableDraft {
  id: string;
  selected: boolean;
  name: string;
  brand: string;
  servingLabel: string;
  servingGrams: string;
  calories: string;
  protein: string;
  carbs: string;
  fat: string;
  fiber: string;
  sodium: string;
  sugar: string;
}

const NUTRIENT_FIELDS: Array<{
  key: keyof Pick<
    EditableTableDraft,
    'calories' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'sodium' | 'sugar'
  >;
  label: string;
}> = [
  { key: 'calories', label: '熱量 kcal' },
  { key: 'protein', label: '蛋白 g' },
  { key: 'carbs', label: '碳水 g' },
  { key: 'fat', label: '脂肪 g' },
  { key: 'fiber', label: '纖維 g' },
  { key: 'sodium', label: '鈉 mg' },
  { key: 'sugar', label: '糖 g' },
];

export function toCleanDraftNum(raw: string, fallback = 0): number {
  const n = parseFloat(raw.trim());
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function AiTableDraftItemCard({
  item,
  onUpdate,
}: {
  item: EditableTableDraft;
  onUpdate: (id: string, patch: Partial<EditableTableDraft>) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const swapWarn = isSuspectedSodiumSugarSwap(
    toCleanDraftNum(item.sodium),
    toCleanDraftNum(item.sugar)
  );

  return (
    <View style={[styles.itemBox, !item.selected && styles.itemBoxDim]}>
      <View style={styles.itemTopRow}>
        <Pressable onPress={() => onUpdate(item.id, { selected: !item.selected })} hitSlop={6}>
          <Ionicons
            name={item.selected ? 'checkbox' : 'square-outline'}
            size={22}
            color={item.selected ? colors.primary : colors.textMuted}
          />
        </Pressable>
        <TextInput
          style={styles.nameInput}
          value={item.name}
          onChangeText={(v) => onUpdate(item.id, { name: v })}
          placeholder="食物名稱"
          placeholderTextColor={colors.textMuted}
        />
        <View style={styles.gramWrap}>
          <TextInput
            style={styles.gramInput}
            value={item.servingGrams}
            onChangeText={(v) => onUpdate(item.id, { servingGrams: v })}
            keyboardType="decimal-pad"
          />
          <Text style={styles.gramUnit}>g</Text>
        </View>
      </View>

      <TextInput
        style={styles.brandInput}
        value={item.brand}
        onChangeText={(v) => onUpdate(item.id, { brand: v })}
        placeholder="品牌 / 餐廳（選填）"
        placeholderTextColor={colors.textMuted}
      />

      {swapWarn && (
        <Pressable
          style={styles.swapAlert}
          onPress={() => onUpdate(item.id, { sodium: item.sugar, sugar: item.sodium })}
        >
          <Ionicons name="swap-horizontal" size={15} color={colors.danger} />
          <Text style={styles.swapAlertText}>
            疑似鈉/糖填反（糖 {item.sugar}g · 鈉 {item.sodium}mg），點此一鍵對調
          </Text>
        </Pressable>
      )}

      <View style={styles.nutrientGrid}>
        {NUTRIENT_FIELDS.map((f) => (
          <View key={f.key} style={styles.nutrientCell}>
            <Text style={styles.nutrientLabel}>{f.label}</Text>
            <TextInput
              style={styles.nutrientInput}
              value={item[f.key]}
              onChangeText={(v) => onUpdate(item.id, { [f.key]: v })}
              keyboardType="decimal-pad"
            />
          </View>
        ))}
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    itemBox: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: Radius.md,
      padding: 10,
      marginBottom: 10,
      backgroundColor: colors.surface,
    },
    itemBoxDim: { opacity: 0.5 },
    itemTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    nameInput: {
      flex: 1,
      height: 36,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      borderRadius: Radius.sm,
      paddingHorizontal: 8,
      fontSize: 13.5,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    gramWrap: { flexDirection: 'row', alignItems: 'center', gap: 3 },
    gramInput: {
      width: 54,
      height: 36,
      textAlign: 'center',
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      borderRadius: Radius.sm,
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    gramUnit: { fontSize: 12, color: colors.textSecondary, fontWeight: '600' },
    brandInput: {
      height: 32,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      borderRadius: Radius.sm,
      paddingHorizontal: 8,
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 6,
    },
    swapAlert: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.dangerBg,
      paddingHorizontal: 8,
      paddingVertical: 6,
      borderRadius: Radius.sm,
      marginTop: 6,
    },
    swapAlertText: { flex: 1, fontSize: 11.5, fontWeight: '700', color: colors.danger },
    nutrientGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
    nutrientCell: { width: '23%', minWidth: 68, flexGrow: 1 },
    nutrientLabel: { fontSize: 10.5, color: colors.textMuted, fontWeight: '600', marginBottom: 2 },
    nutrientInput: {
      height: 32,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      borderRadius: Radius.sm,
      paddingHorizontal: 6,
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.textPrimary,
    },
  });
