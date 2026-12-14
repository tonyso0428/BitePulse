import React, { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Card } from '@/src/components/Card';
import { saveCustomFood } from '@/src/db/database';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';

/**
 * 独立全屏自定义食物编辑页
 * 彻底消除 Bottom Sheet 下拉关闭与表单滚动的手势冲突
 */
export default function FoodEditorScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ barcode?: string }>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [barcode, setBarcode] = useState(typeof params.barcode === 'string' ? params.barcode : '');
  const [servingLabel, setServingLabel] = useState('1 份');
  const [servingGrams, setServingGrams] = useState('100');
  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [fiber, setFiber] = useState('');
  const [sodium, setSodium] = useState('');
  const [sugar, setSugar] = useState('');
  const [isOneOff, setIsOneOff] = useState(false);

  const doSave = async (sodiumVal: number, sugarVal: number) => {
    const cleanName = name.trim();
    if (!cleanName) return;

    await saveCustomFood({
      name_tc: cleanName,
      name_sc: cleanName,
      name_en: cleanName,
      brand_or_chain: brand.trim() || null,
      category: '自訂食物',
      custom_group: null,
      barcode: barcode.trim() || null,
      serving_label: servingLabel.trim() || '1 份',
      serving_grams: Number(servingGrams) || 100,
      calories: Number(calories) || 0,
      protein: Number(protein) || 0,
      carbs: Number(carbs) || 0,
      fat: Number(fat) || 0,
      fiber: Number(fiber) || 0,
      sodium: sodiumVal,
      sugar: sugarVal,
      is_pinned: 0,
      is_one_off: isOneOff ? 1 : 0,
      source: 'custom',
    });

    router.back();
  };

  const handleSave = async () => {
    const cleanName = name.trim();
    if (!cleanName) return;

    const sodiumVal = Number(sodium) || 0;
    const sugarVal = Number(sugar) || 0;

    // 防呆提醒：若糖 > 150g 且鈉 < 100mg，極大機率是不小心把「鈉 (mg)」與「糖 (g)」填反
    if (sugarVal > 150 && sodiumVal < 100) {
      Alert.alert(
        '數值防呆提醒',
        `偵測到「糖」填了 ${sugarVal}g 而「鈉」只有 ${sodiumVal}mg，是否不小心把「鈉 (mg)」與「糖 (g)」填反了？`,
        [
          { text: '維持原樣儲存', style: 'cancel', onPress: () => doSave(sodiumVal, sugarVal) },
          {
            text: '一鍵對調並儲存',
            onPress: () => doSave(sugarVal, sodiumVal),
          },
        ]
      );
      return;
    }

    await doSave(sodiumVal, sugarVal);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Ionicons name="close" size={24} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.title}>{t('editor.title')}</Text>
        <Pressable style={styles.saveHeaderBtn} onPress={handleSave}>
          <Text style={styles.saveHeaderBtnText}>{t('editor.save')}</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.subtitle}>{t('editor.subtitle')}</Text>

        <Pressable
          style={styles.tableImportBanner}
          onPress={() => router.replace({ pathname: '/ai-assistant', params: { mode: 'table' } })}
        >
          <Ionicons name="grid-outline" size={18} color={colors.primaryDark} />
          <View style={{ flex: 1 }}>
            <Text style={styles.tableImportTitle}>從外部 AI 表格 / 截圖快速匯入</Text>
            <Text style={styles.tableImportSub}>
              支援 Excel (.xlsx/.csv) 零 Token 匯入、貼上文字表格或極速截圖提取
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.primaryDark} />
        </Pressable>

        <Card style={styles.card}>
          <Text style={styles.label}>{t('editor.nameLabel')} *</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="例如：沙田雞粥 / 無糖希臘乳酪"
            placeholderTextColor={colors.textMuted}
          />

          <Text style={styles.label}>{t('editor.brandLabel')}</Text>
          <TextInput
            style={styles.input}
            value={brand}
            onChangeText={setBrand}
            placeholder="例如：7-Eleven / 大家樂"
            placeholderTextColor={colors.textMuted}
          />

          <Text style={styles.label}>條碼 Barcode（選填，綁定後下次掃描秒出）</Text>
          <TextInput
            style={styles.input}
            value={barcode}
            onChangeText={setBarcode}
            placeholder="例如：4890008100309"
            placeholderTextColor={colors.textMuted}
            keyboardType="number-pad"
          />

          <View style={styles.twoCol}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{t('editor.servingLabel')}</Text>
              <TextInput
                style={styles.input}
                value={servingLabel}
                onChangeText={setServingLabel}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{t('editor.servingGramsLabel')}</Text>
              <TextInput
                style={styles.input}
                value={servingGrams}
                onChangeText={setServingGrams}
                keyboardType="decimal-pad"
              />
            </View>
          </View>
        </Card>

        <Card style={styles.card}>
          <Text style={styles.cardHeading}>4+3 完整營養（每份）</Text>
          <View style={styles.twoCol}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>熱量 (kcal)</Text>
              <TextInput
                style={styles.input}
                value={calories}
                onChangeText={setCalories}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.textMuted}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>蛋白質 (g)</Text>
              <TextInput
                style={styles.input}
                value={protein}
                onChangeText={setProtein}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          </View>

          <View style={styles.twoCol}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>碳水化合物 (g)</Text>
              <TextInput
                style={styles.input}
                value={carbs}
                onChangeText={setCarbs}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.textMuted}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>脂肪 (g)</Text>
              <TextInput
                style={styles.input}
                value={fat}
                onChangeText={setFat}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          </View>

          <View style={styles.threeCol}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>膳食纖維 (g)</Text>
              <TextInput
                style={styles.input}
                value={fiber}
                onChangeText={setFiber}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.textMuted}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>鈉 (mg)</Text>
              <TextInput
                style={styles.input}
                value={sodium}
                onChangeText={setSodium}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.textMuted}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>糖 (g)</Text>
              <TextInput
                style={styles.input}
                value={sugar}
                onChangeText={setSugar}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          </View>

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>{t('editor.oneOffLabel')}</Text>
            <Switch
              value={isOneOff}
              onValueChange={setIsOneOff}
              trackColor={{ false: colors.border, true: colors.primary }}
            />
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
    saveHeaderBtn: {
      backgroundColor: colors.primary,
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: Radius.full,
    },
    saveHeaderBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textInverse,
    },
    content: {
      padding: Spacing.lg,
      paddingBottom: 40,
    },
    subtitle: {
      fontSize: 12,
      color: colors.textMuted,
      marginBottom: Spacing.md,
    },
    tableImportBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
      borderRadius: Radius.md,
      paddingHorizontal: 12,
      paddingVertical: 11,
      marginBottom: Spacing.md,
    },
    tableImportTitle: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    tableImportSub: {
      fontSize: 11,
      color: colors.textSecondary,
      marginTop: 2,
    },
    card: {
      marginBottom: Spacing.lg,
    },
    cardHeading: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: Spacing.md,
    },
    label: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
      marginBottom: 6,
    },
    input: {
      height: 42,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: Radius.md,
      paddingHorizontal: 12,
      fontSize: 14,
      color: colors.textPrimary,
      marginBottom: Spacing.md,
    },
    twoCol: {
      flexDirection: 'row',
      gap: 10,
    },
    threeCol: {
      flexDirection: 'row',
      gap: 8,
    },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 4,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: colors.borderSubtle,
    },
    switchLabel: {
      fontSize: 13,
      color: colors.textPrimary,
      fontWeight: '600',
      flex: 1,
      paddingRight: 10,
    },
  });
