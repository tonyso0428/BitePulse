import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import {
  AiTableDraftItemCard,
  EditableTableDraft,
  toCleanDraftNum,
} from '@/src/components/AiTableDraftItemCard';
import { Card } from '@/src/components/Card';
import { saveCustomFood } from '@/src/db/database';
import { inferMealTypeByTime, isBeverageFood } from '@/src/domain/mealInference';
import { isSuspectedSodiumSugarSwap, round1 } from '@/src/domain/nutrition';
import { ParsedTableFoodItem, parseNutritionTableText } from '@/src/domain/nutritionTableParser';
import { extractNutritionTableFromImageUnified, hasConfiguredAIKey } from '@/src/services/ai';
import { pickAndParseFoodTableExcel } from '@/src/services/excelExport';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { MealType } from '@/src/types/models';
import { hapticSelection } from '@/src/utils/haptics';

const MEAL_TABS: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

function toDrafts(items: ParsedTableFoodItem[]): EditableTableDraft[] {
  return items.map((it) => ({
    id: it.id,
    selected: true,
    name: it.name,
    brand: it.brand ?? '',
    servingLabel: it.serving_label || '1 份',
    servingGrams: String(it.serving_grams || 100),
    calories: String(it.calories),
    protein: String(it.protein),
    carbs: String(it.carbs),
    fat: String(it.fat),
    fiber: String(it.fiber),
    sodium: String(it.sodium),
    sugar: String(it.sugar),
  }));
}

export function AiTableImportPanel({ onComplete }: { onComplete: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const profile = useAppStore((s) => s.profile);
  const selectedMealType = useAppStore((s) => s.selectedMealType);
  const logFoodItem = useAppStore((s) => s.logFoodItem);

  const [targetMeal, setTargetMeal] = useState<MealType>(selectedMealType);
  const [drafts, setDrafts] = useState<EditableTableDraft[]>([]);
  const [sourceBadge, setSourceBadge] = useState<string>('');
  const [screenshotUri, setScreenshotUri] = useState<string | null>(null);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pastedText, setPastedText] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveToLibrary, setSaveToLibrary] = useState(true);

  const selectedDrafts = useMemo(
    () => drafts.filter((d) => d.selected && d.name.trim().length > 0),
    [drafts]
  );

  const totals = useMemo(() => {
    return selectedDrafts.reduce(
      (acc, d) => ({
        calories: acc.calories + Math.round(toCleanDraftNum(d.calories)),
        protein: round1(acc.protein + toCleanDraftNum(d.protein)),
        carbs: round1(acc.carbs + toCleanDraftNum(d.carbs)),
        fat: round1(acc.fat + toCleanDraftNum(d.fat)),
      }),
      { calories: 0, protein: 0, carbs: 0, fat: 0 }
    );
  }, [selectedDrafts]);

  const updateDraft = (id: string, patch: Partial<EditableTableDraft>) => {
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const applyParsedItems = (items: ParsedTableFoodItem[], badge: string) => {
    setDrafts(toDrafts(items));
    setSourceBadge(badge);
    const allDrinks =
      items.length > 0 &&
      items.every((it) => isBeverageFood({ name: it.name, servingLabel: it.serving_label }));
    if (allDrinks) {
      setTargetMeal('snack');
    } else if (!useAppStore.getState().mealTypeManuallyChosen) {
      setTargetMeal(inferMealTypeByTime());
    }
  };

  const handlePickExcel = async () => {
    try {
      const res = await pickAndParseFoodTableExcel();
      if (res.canceled) return;
      if (res.items.length === 0) {
        Alert.alert(
          '未能識別營養表格',
          '請確認 Excel / CSV 檔內包含食物名稱及熱量、蛋白質、碳水或脂肪等欄位。'
        );
        return;
      }
      setScreenshotUri(null);
      applyParsedItems(res.items, `Excel/CSV · ${res.fileName || '本地解析'} · 0 Token`);
    } catch (err) {
      Alert.alert('讀取檔案失敗', err instanceof Error ? err.message : '無法解析此表格檔案。');
    }
  };

  const handleParseText = () => {
    const clean = pastedText.trim();
    if (!clean) {
      Alert.alert(
        '請先貼上表格文字',
        '支援 ChatGPT / Claude / DeepSeek 的 Markdown 表格、Excel 複製文字或「熱量: 580」清單。'
      );
      return;
    }
    const items = parseNutritionTableText(clean);
    if (items.length === 0) {
      Alert.alert('未能識別營養數據', '請確認貼上的內容包含熱量、蛋白質、碳水或脂肪等欄位與數值。');
      return;
    }
    setScreenshotUri(null);
    applyParsedItems(items, '文字解析 · 0 Token');
    setShowPasteBox(false);
  };

  const handlePickScreenshot = async (useCamera: boolean) => {
    if (!hasConfiguredAIKey(profile)) {
      Alert.alert(
        '尚未設定 AI API Key',
        '截圖提取需使用極速視覺模型（關閉深度思考）；若不想消耗 Token，可直接請外部 AI 導出 Excel / CSV 檔或複製表格文字貼上！'
      );
      return;
    }

    try {
      const perm = useCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('需要權限', useCamera ? '請允許相機權限以拍攝表格。' : '請允許相冊權限以選取表格截圖。');
        return;
      }

      const picked = useCamera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.85 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
      if (picked.canceled || !picked.assets?.[0]) return;

      const asset = picked.assets[0];
      const actions = asset.width && asset.width > 960 ? [{ resize: { width: 960 } }] : [];
      const manipulated = await ImageManipulator.manipulateAsync(asset.uri, actions, {
        compress: 0.72,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      });

      if (!manipulated.base64) throw new Error('無法讀取圖片內容');
      setScreenshotUri(manipulated.uri);
      setLoading(true);
      const t0 = Date.now();
      const st = useAppStore.getState();
      const items = await extractNutritionTableFromImageUnified({
        profile,
        base64: manipulated.base64,
        mimeType: 'image/jpeg',
        modelSelection: st.aiModelSelection,
        exhaustedModels: st.exhaustedAiModels,
        onModelExhausted: st.markAiModelExhausted,
      });
      const elapsed = Math.round((Date.now() - t0) / 100) / 10;

      if (items.length === 0) {
        Alert.alert('未偵測到營養表格', '請確認截圖中清晰顯示食物營養數據表格。');
        return;
      }
      applyParsedItems(items, `極速截圖 · 思考 OFF · ${elapsed}s`);
    } catch (err) {
      Alert.alert('截圖提取失敗', err instanceof Error ? err.message : '請檢查網絡或改用 Excel / 貼上文字匯入。');
    } finally {
      setLoading(false);
    }
  };

  const executeBatchSave = async (logToMeal: boolean, autoFixSwap: boolean) => {
    setSaving(true);
    try {
      for (const d of selectedDrafts) {
        const cleanName = d.name.trim();
        const grams = Math.max(1, Math.round(toCleanDraftNum(d.servingGrams, 100)));
        let na = Math.round(toCleanDraftNum(d.sodium));
        let sg = round1(toCleanDraftNum(d.sugar));
        if (autoFixSwap && isSuspectedSodiumSugarSwap(na, sg)) {
          const tmp = na;
          na = Math.round(sg);
          sg = round1(tmp);
        }

        const rawLabel = d.servingLabel.trim();
        const pureWeightMatch = rawLabel.match(/^\d+(?:\.\d+)?\s*(ml|毫升|g|克)$/i);
        const syncedLabel = pureWeightMatch
          ? `${grams}${/ml|毫升/i.test(pureWeightMatch[1]) ? 'ml' : 'g'}`
          : rawLabel || `${grams}g`;

        const saved = await saveCustomFood({
          name_tc: cleanName,
          name_sc: cleanName,
          name_en: cleanName,
          brand_or_chain: d.brand.trim() || null,
          category: 'AI 表格匯入',
          custom_group: null,
          barcode: null,
          serving_label: syncedLabel,
          serving_grams: grams,
          calories: Math.round(toCleanDraftNum(d.calories)),
          protein: round1(toCleanDraftNum(d.protein)),
          carbs: round1(toCleanDraftNum(d.carbs)),
          fat: round1(toCleanDraftNum(d.fat)),
          fiber: round1(toCleanDraftNum(d.fiber)),
          sodium: na,
          sugar: sg,
          is_pinned: 0,
          is_one_off: logToMeal ? (saveToLibrary ? 0 : 1) : 0,
          source: 'custom',
        });

        if (logToMeal) {
          await logFoodItem({
            food: saved,
            mealType: targetMeal,
            quantity: 1,
            unitMode: 'serving',
          });
        }
      }
      if (!logToMeal) {
        Alert.alert('已存入食物庫', `成功將 ${selectedDrafts.length} 項食物存入個人食物庫。`);
      }
      onComplete();
    } catch (err) {
      Alert.alert('儲存失敗', err instanceof Error ? err.message : '請稍後重試。');
    } finally {
      setSaving(false);
    }
  };

  const handleCommit = (logToMeal: boolean) => {
    if (selectedDrafts.length === 0 || saving) return;
    const hasSwap = selectedDrafts.some((d) =>
      isSuspectedSodiumSugarSwap(toCleanDraftNum(d.sodium), toCleanDraftNum(d.sugar))
    );
    if (hasSwap) {
      Alert.alert(
        '鈉 / 糖數值防呆提醒',
        '偵測到已選食物中有「糖 > 150g 且 鈉 < 100mg」，是否自動對調疑似填反的鈉(mg)與糖(g)後儲存？',
        [
          { text: '取消', style: 'cancel' },
          { text: '維持原樣', onPress: () => executeBatchSave(logToMeal, false) },
          { text: '自動對調並儲存', onPress: () => executeBatchSave(logToMeal, true) },
        ]
      );
      return;
    }
    executeBatchSave(logToMeal, false);
  };

  return (
    <View>
      <Card style={styles.card}>
        <Text style={styles.heading}>從外部 AI 表格快速匯入</Text>
        <Text style={styles.subText}>
          請 ChatGPT / Claude / DeepSeek 輸出營養表格後，可零 Token 匯入 Excel/CSV/文字，或一鍵極速提取表格截圖。
        </Text>

        <Pressable style={styles.excelBtn} onPress={handlePickExcel} disabled={loading}>
          <Ionicons name="document-attach-outline" size={19} color={colors.textInverse} />
          <View style={{ flex: 1 }}>
            <Text style={styles.excelBtnTitle}>匯入 Excel / CSV 表格檔</Text>
            <Text style={styles.excelBtnSub}>支援 .xlsx / .xls / .csv · 本地零延遲 · 0 Token</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textInverse} />
        </Pressable>

        <View style={styles.shotRow}>
          <Pressable style={styles.shotBtn} onPress={() => handlePickScreenshot(false)} disabled={loading}>
            <Ionicons name="images-outline" size={17} color={colors.primaryDark} />
            <Text style={styles.shotBtnText}>相冊選表格截圖</Text>
          </Pressable>
          <Pressable style={styles.shotBtn} onPress={() => handlePickScreenshot(true)} disabled={loading}>
            <Ionicons name="camera-outline" size={17} color={colors.primaryDark} />
            <Text style={styles.shotBtnText}>拍表格畫面</Text>
          </Pressable>
        </View>
        <Text style={styles.shotHint}>⚡ 截圖提取自動關閉深度思考（enable_thinking: false），僅耗極少 Token</Text>

        {loading && (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.loadingText}>正在極速提取表格數據（思考 OFF）...</Text>
          </View>
        )}

        {screenshotUri && !loading && (
          <Image source={{ uri: screenshotUri }} style={styles.thumb} resizeMode="cover" />
        )}

        <Pressable
          style={styles.pasteToggle}
          onPress={() => {
            hapticSelection();
            setShowPasteBox((v) => !v);
          }}
        >
          <Ionicons name="clipboard-outline" size={16} color={colors.textSecondary} />
          <Text style={styles.pasteToggleText}>貼上外部 AI 表格文字（Markdown / TSV / 0 Token）</Text>
          <Ionicons name={showPasteBox ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
        </Pressable>

        {showPasteBox && (
          <View style={styles.pasteBox}>
            <TextInput
              style={styles.pasteInput}
              multiline
              value={pastedText}
              onChangeText={setPastedText}
              placeholder={'直接貼上 Markdown 表格或文字，例如：\n| 食物 | 熱量 | 蛋白 | 碳水 | 脂肪 |\n| 烤雞胸沙律 | 320 | 38g | 14g | 11g |'}
              placeholderTextColor={colors.textMuted}
            />
            <Pressable style={styles.parseTextBtn} onPress={handleParseText}>
              <Text style={styles.parseTextBtnLabel}>立即本地解析（0 Token）</Text>
            </Pressable>
          </View>
        )}
      </Card>

      {drafts.length > 0 && (
        <Card style={styles.card}>
          <View style={styles.previewHeader}>
            <Text style={styles.heading}>識別結果（共 {drafts.length} 項）</Text>
            {Boolean(sourceBadge) && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{sourceBadge}</Text>
              </View>
            )}
          </View>

          <View style={styles.summaryBar}>
            <Text style={styles.summaryText}>
              已選 {selectedDrafts.length} 項 · {totals.calories} kcal（P {totals.protein}g · C {totals.carbs}g · F {totals.fat}g）
            </Text>
            <Pressable
              onPress={() => {
                const allSelected = drafts.every((d) => d.selected);
                setDrafts((prev) => prev.map((d) => ({ ...d, selected: !allSelected })));
              }}
            >
              <Text style={styles.selectAllText}>{drafts.every((d) => d.selected) ? '取消全選' : '全選'}</Text>
            </Pressable>
          </View>

          {drafts.map((item) => (
            <AiTableDraftItemCard key={item.id} item={item} onUpdate={updateDraft} />
          ))}

          <Text style={styles.sectionLabel}>記錄到餐次</Text>
          <View style={styles.mealRow}>
            {MEAL_TABS.map((meal) => {
              const active = targetMeal === meal;
              return (
                <Pressable
                  key={meal}
                  style={[styles.mealChip, active && styles.mealChipActive]}
                  onPress={() => setTargetMeal(meal)}
                >
                  <Text style={[styles.mealChipText, active && styles.mealChipTextActive]}>
                    {t(`meals.${meal}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable style={styles.toggleRow} onPress={() => setSaveToLibrary((v) => !v)}>
            <Ionicons name={saveToLibrary ? 'checkbox' : 'square-outline'} size={20} color={colors.primary} />
            <Text style={styles.toggleLabel}>同時存入我的個人食物庫（下次直接搜尋）</Text>
          </Pressable>

          <Pressable
            style={[styles.primaryCommitBtn, (selectedDrafts.length === 0 || saving) && { opacity: 0.5 }]}
            disabled={selectedDrafts.length === 0 || saving}
            onPress={() => handleCommit(true)}
          >
            <Text style={styles.primaryCommitText}>
              確認記入 {t(`meals.${targetMeal}`)}（已選 {selectedDrafts.length} 項）
            </Text>
          </Pressable>

          <Pressable
            style={[styles.secondaryCommitBtn, (selectedDrafts.length === 0 || saving) && { opacity: 0.5 }]}
            disabled={selectedDrafts.length === 0 || saving}
            onPress={() => handleCommit(false)}
          >
            <Text style={styles.secondaryCommitText}>僅存入食物庫（不記今日飲食）</Text>
          </Pressable>
        </Card>
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: { marginBottom: Spacing.lg },
    heading: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
    subText: { fontSize: 12, color: colors.textSecondary, marginTop: 4, lineHeight: 18, marginBottom: Spacing.md },
    excelBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 12, borderRadius: Radius.md, marginBottom: 10 },
    excelBtnTitle: { fontSize: 14, fontWeight: '700', color: colors.textInverse },
    excelBtnSub: { fontSize: 11, color: colors.textInverse, opacity: 0.9, marginTop: 1 },
    shotRow: { flexDirection: 'row', gap: 8 },
    shotBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: Radius.md, backgroundColor: colors.primaryLight, borderWidth: 1, borderColor: colors.primary },
    shotBtnText: { fontSize: 12.5, fontWeight: '700', color: colors.primaryDark },
    shotHint: { fontSize: 11, color: colors.textMuted, marginTop: 6 },
    loadingBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
    loadingText: { fontSize: 12, color: colors.primaryDark, fontWeight: '600' },
    thumb: { width: '100%', height: 140, borderRadius: Radius.md, marginTop: 10 },
    pasteToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.borderSubtle },
    pasteToggleText: { flex: 1, fontSize: 12.5, fontWeight: '600', color: colors.textSecondary },
    pasteBox: { marginTop: 8 },
    pasteInput: { minHeight: 96, textAlignVertical: 'top', backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: 10, fontSize: 12.5, color: colors.textPrimary },
    parseTextBtn: { marginTop: 8, alignItems: 'center', paddingVertical: 9, borderRadius: Radius.md, backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.border },
    parseTextBtnLabel: { fontSize: 12.5, fontWeight: '700', color: colors.textPrimary },
    previewHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
    badge: { backgroundColor: colors.primaryLight, paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.full },
    badgeText: { fontSize: 11, fontWeight: '700', color: colors.primaryDark },
    summaryBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.surfaceMuted, paddingHorizontal: 10, paddingVertical: 8, borderRadius: Radius.sm, marginVertical: 10 },
    summaryText: { flex: 1, fontSize: 11.5, fontWeight: '600', color: colors.textSecondary, paddingRight: 8 },
    selectAllText: { fontSize: 12, fontWeight: '700', color: colors.primaryDark },
    sectionLabel: { fontSize: 12, fontWeight: '600', color: colors.textSecondary, marginTop: 4, marginBottom: 6 },
    mealRow: { flexDirection: 'row', gap: 6, marginBottom: 10 },
    mealChip: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: Radius.sm, backgroundColor: colors.surfaceMuted },
    mealChipActive: { backgroundColor: colors.primary },
    mealChipText: { fontSize: 12, fontWeight: '700', color: colors.textSecondary },
    mealChipTextActive: { color: colors.textInverse },
    toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
    toggleLabel: { fontSize: 12.5, color: colors.textPrimary, fontWeight: '600', flex: 1 },
    primaryCommitBtn: { backgroundColor: colors.primary, paddingVertical: 13, borderRadius: Radius.md, alignItems: 'center' },
    primaryCommitText: { fontSize: 14, fontWeight: '700', color: colors.textInverse },
    secondaryCommitBtn: { marginTop: 8, paddingVertical: 11, borderRadius: Radius.md, alignItems: 'center', borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.primaryLight },
    secondaryCommitText: { fontSize: 13, fontWeight: '700', color: colors.primaryDark },
  });
