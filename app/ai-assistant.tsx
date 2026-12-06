import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Card } from '@/src/components/Card';
import { saveCustomFood } from '@/src/db/database';
import {
  AIFoodEstimateResult,
  AIScanDepth,
  AI_PROVIDER_PRESETS,
  AI_SCAN_DEPTH_PRESETS,
  analyzeMealPhotoUnified,
  estimateRestaurantDishUnified,
  hasConfiguredAIKey,
  ocrNutritionLabelUnified,
  resolveAIConfig,
} from '@/src/services/ai';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { MealType } from '@/src/types/models';
import { hapticSelection } from '@/src/utils/haptics';

type AIMode = 'photo' | 'ocr' | 'dish';

const MEAL_TABS: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const DEPTH_ORDER: AIScanDepth[] = ['fast', 'balanced', 'deep'];

export default function AIAssistantScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{
    mode?: string;
    barcode?: string;
    query?: string;
    autoCamera?: string;
  }>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const profile = useAppStore((s) => s.profile);
  const selectedMealType = useAppStore((s) => s.selectedMealType);
  const setSelectedMealType = useAppStore((s) => s.setSelectedMealType);
  const scanDepth = useAppStore((s) => s.aiScanDepth);
  const setScanDepth = useAppStore((s) => s.setAiScanDepth);
  const logFoodItem = useAppStore((s) => s.logFoodItem);

  const initialMode: AIMode =
    params.mode === 'ocr' ? 'ocr' : params.mode === 'dish' ? 'dish' : 'photo';

  const [mode, setMode] = useState<AIMode>(initialMode);
  const [dishQuery, setDishQuery] = useState(
    typeof params.query === 'string' ? params.query : ''
  );
  const [userHint, setUserHint] = useState('');
  const [barcode, setBarcode] = useState(
    typeof params.barcode === 'string' ? params.barcode : ''
  );
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/jpeg');

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AIFoodEstimateResult | null>(null);
  const [lastElapsedSec, setLastElapsedSec] = useState<number | null>(null);
  const [lastUsedDepth, setLastUsedDepth] = useState<AIScanDepth>('balanced');
  const [saveToLibrary, setSaveToLibrary] = useState(true);
  const autoLaunchedRef = useRef(false);

  const aiReady = hasConfiguredAIKey(profile);
  const activeConfig = resolveAIConfig(profile);
  const providerLabel = AI_PROVIDER_PRESETS[activeConfig.provider].label;
  const activeDepthCfg = AI_SCAN_DEPTH_PRESETS[scanDepth];

  const runAnalysisWithImage = async (
    base64: string,
    mimeType: string,
    targetMode: AIMode
  ) => {
    if (!aiReady) {
      Alert.alert(
        '尚未設定 AI API Key',
        '請先前往「個人 → AI 營養引擎設定」貼上你的 API Key。'
      );
      return;
    }

    const usedDepth = useAppStore.getState().aiScanDepth;
    const t0 = Date.now();
    setLoading(true);
    setResult(null);
    setLastElapsedSec(null);
    try {
      const res =
        targetMode === 'ocr'
          ? await ocrNutritionLabelUnified({
              profile,
              base64,
              mimeType,
              productHint: [userHint.trim(), barcode.trim() ? `條碼:${barcode.trim()}` : '']
                .filter(Boolean)
                .join(' '),
              scanDepth: usedDepth,
            })
          : await analyzeMealPhotoUnified({
              profile,
              base64,
              mimeType,
              userHint,
              scanDepth: usedDepth,
            });
      setLastElapsedSec(Math.round((Date.now() - t0) / 100) / 10);
      setLastUsedDepth(usedDepth);
      setResult(res);
    } catch (err) {
      Alert.alert(
        'AI 分析失敗',
        err instanceof Error ? err.message : '請檢查網絡連線與 API Key 是否有效。'
      );
    } finally {
      setLoading(false);
    }
  };

  const pickImage = async (useCamera: boolean, autoAnalyze = false, backOnCancel = false) => {
    try {
      if (useCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('需要相機權限', '請允許 BitePulse 存取相機以拍攝餐點或營養標籤。');
          if (backOnCancel) router.back();
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('需要相冊權限', '請允許 BitePulse 存取相冊以選取照片。');
          return;
        }
      }

      const pickerResult = useCamera
        ? await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            quality: 0.85,
          })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.85,
          });

      if (pickerResult.canceled || !pickerResult.assets?.[0]) {
        if (backOnCancel) router.back();
        return;
      }
      const asset = pickerResult.assets[0];

      // 自动缩放高像素原图至宽度 <= 1024px，加快视觉模型识别速度并节省 Token
      const actions = asset.width && asset.width > 1024 ? [{ resize: { width: 1024 } }] : [];
      const manipulated = await ImageManipulator.manipulateAsync(asset.uri, actions, {
        compress: 0.72,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      });

      const b64 = manipulated.base64 ?? null;
      setImageUri(manipulated.uri);
      setImageBase64(b64);
      setImageMime('image/jpeg');
      setResult(null);

      if (autoAnalyze && b64 && aiReady) {
        await runAnalysisWithImage(b64, 'image/jpeg', initialMode);
      }
    } catch {
      Alert.alert('讀取圖片失敗', '請重試選取或拍攝圖片。');
      if (backOnCancel) router.back();
    }
  };

  // 从首页点击「AI 拍照識餐」或「營養標籤 OCR」时直接拉起相机，拍完自动分析
  useEffect(() => {
    if (params.autoCamera === '1' && !autoLaunchedRef.current && initialMode !== 'dish') {
      autoLaunchedRef.current = true;
      pickImage(true, true, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRunAI = async () => {
    if (!aiReady) {
      Alert.alert(
        '尚未設定 AI API Key',
        '請先前往「設定」頁選擇阿里雲百煉（通義千問）並貼上你的 API Key。'
      );
      return;
    }

    const t0 = Date.now();
    setLoading(true);
    setResult(null);
    setLastElapsedSec(null);

    try {
      if (mode === 'dish') {
        if (!dishQuery.trim()) {
          Alert.alert('請輸入菜品名稱', '例如：麥當勞新品脆辣雞腿飽 / 大快活咖喱牛腩飯走汁');
          return;
        }
        const res = await estimateRestaurantDishUnified({
          profile,
          dishQuery: dishQuery.trim(),
          scanDepth,
        });
        setLastElapsedSec(Math.round((Date.now() - t0) / 100) / 10);
        setLastUsedDepth(scanDepth);
        setResult(res);
      } else {
        if (!imageBase64) {
          Alert.alert('請先拍照或選圖', '請先拍攝或從相冊選取一張照片再開始分析。');
          return;
        }
        const res =
          mode === 'ocr'
            ? await ocrNutritionLabelUnified({
                profile,
                base64: imageBase64,
                mimeType: imageMime,
                productHint: [userHint.trim(), barcode.trim() ? `條碼:${barcode.trim()}` : '']
                  .filter(Boolean)
                  .join(' '),
                scanDepth,
              })
            : await analyzeMealPhotoUnified({
                profile,
                base64: imageBase64,
                mimeType: imageMime,
                userHint,
                scanDepth,
              });
        setLastElapsedSec(Math.round((Date.now() - t0) / 100) / 10);
        setLastUsedDepth(scanDepth);
        setResult(res);
      }
    } catch (err) {
      Alert.alert(
        'AI 分析失敗',
        err instanceof Error ? err.message : '請檢查網絡連線與 API Key 是否有效。'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmSaveAndLog = async () => {
    if (!result) return;

    const savedFood = await saveCustomFood({
      name_tc: result.name_tc,
      name_sc: result.name_sc,
      name_en: result.name_en,
      brand_or_chain: result.brand_or_chain,
      category: mode === 'ocr' ? '營養標籤 OCR' : 'AI 估算',
      custom_group: null,
      barcode: barcode.trim() || null,
      serving_label: result.serving_label,
      serving_grams: result.serving_grams,
      calories: result.calories,
      protein: result.protein,
      carbs: result.carbs,
      fat: result.fat,
      fiber: result.fiber,
      sodium: result.sodium,
      sugar: result.sugar,
      is_pinned: 0,
      is_one_off: saveToLibrary ? 0 : 1,
      source: mode === 'ocr' ? 'ocr' : 'ai_estimate',
    });

    await logFoodItem({
      food: savedFood,
      mealType: selectedMealType,
      quantity: 1,
      unitMode: 'serving',
    });

    router.back();
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.title}>AI 營養助手</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {!aiReady ? (
          <Card style={styles.warningCard}>
            <Text style={styles.warningTitle}>尚未設定 AI API Key</Text>
            <Text style={styles.warningDesc}>
              請前往「設定」頁選擇「阿里雲百煉（通義千問）」並貼上 API Key（香港直連無限制）。
            </Text>
          </Card>
        ) : (
          <Text style={[styles.noteText, { marginBottom: Spacing.sm }]}>
            當前引擎：{providerLabel} · {activeConfig.model}
          </Text>
        )}

        {/* 三大 AI 模式切换 */}
        <View style={styles.modeRow}>
          {[
            { id: 'photo' as AIMode, label: '拍照識餐', icon: 'camera-outline' as const },
            { id: 'ocr' as AIMode, label: '營養表 OCR', icon: 'document-text-outline' as const },
            { id: 'dish' as AIMode, label: '新品估算', icon: 'sparkles-outline' as const },
          ].map((item) => {
            const active = mode === item.id;
            return (
              <Pressable
                key={item.id}
                style={[styles.modeBtn, active && styles.modeBtnActive]}
                onPress={() => {
                  setMode(item.id);
                  setResult(null);
                }}
              >
                <Ionicons
                  name={item.icon}
                  size={16}
                  color={active ? colors.textInverse : colors.textSecondary}
                />
                <Text style={[styles.modeBtnText, active && styles.modeBtnTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* 输入区 */}
        <Card style={styles.card}>
          {mode === 'dish' ? (
            <>
              <Text style={styles.label}>輸入餐廳新品或外食菜品名稱</Text>
              <TextInput
                style={styles.input}
                value={dishQuery}
                onChangeText={setDishQuery}
                placeholder="例如：麥當勞新品脆辣雞腿飽 / 大快活咖喱牛腩飯走汁"
                placeholderTextColor={colors.textMuted}
              />
            </>
          ) : (
            <>
              <Text style={styles.label}>
                {mode === 'ocr'
                  ? '拍攝包裝背面營養成分表（自動換算日本食鹽為鈉 mg）'
                  : '拍攝或選取整份餐點照片（自動輸出完整 4+3 七項營養）'}
              </Text>
              <View style={styles.photoBtnRow}>
                <Pressable style={styles.photoBtn} onPress={() => pickImage(true)}>
                  <Ionicons name="camera" size={18} color={colors.primaryDark} />
                  <Text style={styles.photoBtnText}>即時拍照</Text>
                </Pressable>
                <Pressable style={styles.photoBtn} onPress={() => pickImage(false)}>
                  <Ionicons name="images" size={18} color={colors.primaryDark} />
                  <Text style={styles.photoBtnText}>從相冊選取</Text>
                </Pressable>
              </View>

              {imageUri && (
                <Image source={{ uri: imageUri }} style={styles.previewImage} resizeMode="cover" />
              )}

              <Text style={styles.label}>補充說明（選填，提升準確度）</Text>
              <TextInput
                style={styles.input}
                value={userHint}
                onChangeText={setUserHint}
                placeholder={
                  mode === 'ocr'
                    ? '例如：日本進口無糖綠茶 500ml'
                    : '例如：譚仔清湯少米線、走汁、半碗飯'
                }
                placeholderTextColor={colors.textMuted}
              />

              {mode === 'ocr' && (
                <>
                  <Text style={styles.label}>綁定條碼（選填，綁定後下次掃碼秒出）</Text>
                  <TextInput
                    style={styles.input}
                    value={barcode}
                    onChangeText={setBarcode}
                    placeholder="例如：4901777300569"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="number-pad"
                  />
                </>
              )}
            </>
          )}

          {/* 掃描強度與深度思考選擇器（節省時間與 Token） */}
          <View style={styles.depthSection}>
            <View style={styles.depthHeaderRow}>
              <Text style={styles.label}>分析強度 / 深度思考</Text>
              <View
                style={[
                  styles.thinkingTag,
                  activeDepthCfg.enableThinking && styles.thinkingTagOn,
                ]}
              >
                <Text
                  style={[
                    styles.thinkingTagText,
                    activeDepthCfg.enableThinking && styles.thinkingTagTextOn,
                  ]}
                >
                  {activeDepthCfg.enableThinking ? '深度思考 ON' : '深度思考 OFF'}
                </Text>
              </View>
            </View>
            <View style={styles.depthRow}>
              {DEPTH_ORDER.map((depthId) => {
                const cfg = AI_SCAN_DEPTH_PRESETS[depthId];
                const active = scanDepth === depthId;
                return (
                  <Pressable
                    key={depthId}
                    style={[styles.depthPill, active && styles.depthPillActive]}
                    onPress={() => {
                      hapticSelection();
                      setScanDepth(depthId);
                    }}
                  >
                    <Text style={[styles.depthPillText, active && styles.depthPillTextActive]}>
                      {cfg.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.depthHint}>{activeDepthCfg.hint}</Text>
          </View>

          <Pressable
            style={[styles.analyzeBtn, loading && { opacity: 0.7 }]}
            onPress={handleRunAI}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color={colors.textInverse} />
            ) : (
              <>
                <Ionicons name="sparkles" size={16} color={colors.textInverse} />
                <Text style={styles.analyzeBtnText}>
                  {mode === 'ocr'
                    ? '開始 OCR 提取 7 項營養'
                    : mode === 'dish'
                    ? 'AI 估算完整 7 項營養'
                    : '開始拍照識別餐點'}
                </Text>
              </>
            )}
          </Pressable>
        </Card>

        {/* AI 结构化输出确认卡片 */}
        {result && (
          <Card style={styles.card}>
            <View style={styles.resultTitleRow}>
              <Text style={styles.resultName}>{result.name_tc}</Text>
              <View style={styles.aiBadge}>
                <Text style={styles.aiBadgeText}>
                  {mode === 'ocr' ? 'OCR' : AI_SCAN_DEPTH_PRESETS[lastUsedDepth].shortLabel}
                  {lastElapsedSec != null ? ` · ${lastElapsedSec}s` : ''}
                </Text>
              </View>
            </View>
            <Text style={styles.resultMeta}>
              {result.brand_or_chain ? `${result.brand_or_chain} · ` : ''}
              {result.serving_label} ({result.serving_grams}g)
            </Text>
            <Text style={styles.noteText}>{result.confidence_note}</Text>

            <View style={styles.nutritionBox}>
              <Text style={styles.kcalBig}>{result.calories} kcal</Text>
              <View style={styles.macroGrid}>
                <Text style={styles.macroTag}>蛋白 {result.protein}g</Text>
                <Text style={styles.macroTag}>碳水 {result.carbs}g</Text>
                <Text style={styles.macroTag}>脂肪 {result.fat}g</Text>
                <Text style={styles.macroTag}>纖維 {result.fiber}g</Text>
                <Text
                  style={[
                    styles.macroTag,
                    result.sodium >= 1000 && {
                      backgroundColor: colors.dangerBg,
                      color: colors.danger,
                    },
                  ]}
                >
                  鈉 {result.sodium}mg
                </Text>
                <Text style={styles.macroTag}>糖 {result.sugar}g</Text>
              </View>
            </View>

            <Text style={styles.label}>記錄到餐次</Text>
            <View style={styles.mealRow}>
              {MEAL_TABS.map((meal) => {
                const active = selectedMealType === meal;
                return (
                  <Pressable
                    key={meal}
                    style={[styles.mealChip, active && styles.mealChipActive]}
                    onPress={() => setSelectedMealType(meal)}
                  >
                    <Text style={[styles.mealChipText, active && styles.mealChipTextActive]}>
                      {t(`meals.${meal}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              style={styles.toggleRow}
              onPress={() => setSaveToLibrary((v) => !v)}
            >
              <Ionicons
                name={saveToLibrary ? 'checkbox' : 'square-outline'}
                size={20}
                color={colors.primary}
              />
              <Text style={styles.toggleLabel}>同時存入我的個人食物庫（下次直接搜尋）</Text>
            </Pressable>

            <Pressable style={styles.confirmBtn} onPress={handleConfirmSaveAndLog}>
              <Text style={styles.confirmBtnText}>確認記錄到 {t(`meals.${selectedMealType}`)}</Text>
            </Pressable>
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
    warningCard: {
      marginBottom: Spacing.md,
      backgroundColor: colors.accentLight,
      borderColor: colors.accentBorder,
    },
    warningTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.accent,
    },
    warningDesc: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 4,
      lineHeight: 18,
    },
    modeRow: {
      flexDirection: 'row',
      gap: 8,
      marginBottom: Spacing.md,
    },
    modeBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      paddingVertical: 10,
      borderRadius: Radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    modeBtnActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    modeBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    modeBtnTextActive: {
      color: colors.textInverse,
    },
    card: {
      marginBottom: Spacing.lg,
      gap: 10,
    },
    label: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    input: {
      height: 44,
      borderRadius: Radius.md,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
      fontSize: 14,
      color: colors.textPrimary,
    },
    photoBtnRow: {
      flexDirection: 'row',
      gap: 10,
    },
    photoBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      height: 44,
      borderRadius: Radius.md,
      backgroundColor: colors.primaryLight,
    },
    photoBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    previewImage: {
      width: '100%',
      height: 200,
      borderRadius: Radius.md,
    },
    depthSection: {
      gap: 6,
      paddingTop: 2,
    },
    depthHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    thinkingTag: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
    },
    thinkingTagOn: {
      backgroundColor: colors.accentLight,
    },
    thinkingTagText: {
      fontSize: 10,
      fontWeight: '700',
      color: colors.textMuted,
    },
    thinkingTagTextOn: {
      color: colors.accent,
    },
    depthRow: {
      flexDirection: 'row',
      gap: 6,
    },
    depthPill: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      alignItems: 'center',
    },
    depthPillActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
    },
    depthPillText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    depthPillTextActive: {
      color: colors.primaryDark,
    },
    depthHint: {
      fontSize: 11,
      color: colors.textMuted,
      lineHeight: 16,
    },
    analyzeBtn: {
      marginTop: 4,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.primary,
      height: 46,
      borderRadius: Radius.md,
    },
    analyzeBtnText: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textInverse,
    },
    resultTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    resultName: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
      flex: 1,
    },
    aiBadge: {
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: Radius.full,
    },
    aiBadgeText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    resultMeta: {
      fontSize: 12,
      color: colors.textSecondary,
    },
    noteText: {
      fontSize: 12,
      color: colors.textMuted,
      lineHeight: 18,
    },
    nutritionBox: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      padding: 12,
      gap: 8,
    },
    kcalBig: {
      fontSize: 22,
      fontWeight: '800',
      color: colors.primaryDark,
    },
    macroGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    macroTag: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
      backgroundColor: colors.surface,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
    },
    mealRow: {
      flexDirection: 'row',
      gap: 6,
    },
    mealChip: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
    },
    mealChipActive: {
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    mealChipText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    mealChipTextActive: {
      color: colors.primaryDark,
    },
    toggleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 4,
    },
    toggleLabel: {
      fontSize: 13,
      color: colors.textPrimary,
      fontWeight: '600',
    },
    confirmBtn: {
      backgroundColor: colors.primary,
      borderRadius: Radius.md,
      height: 46,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 4,
    },
    confirmBtnText: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textInverse,
    },
  });
