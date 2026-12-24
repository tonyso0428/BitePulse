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
import { AiEstimateRefinerBox } from '@/src/components/AiEstimateRefinerBox';
import { AiModelSelector } from '@/src/components/AiModelSelector';
import { AiTableImportPanel } from '@/src/components/AiTableImportPanel';
import { Card } from '@/src/components/Card';
import { saveCustomFood } from '@/src/db/database';
import { AITaskType } from '@/src/domain/aiModelCatalog';
import { resolveMealTypeForFood } from '@/src/domain/mealInference';
import {
  AIFoodEstimateResult,
  AIScanDepth,
  AI_PROVIDER_PRESETS,
  AI_SCAN_DEPTH_PRESETS,
  analyzeMealPhotoUnified,
  estimateRestaurantDishUnified,
  hasConfiguredAIKey,
  ocrNutritionLabelUnified,
  refineFoodEstimateUnified,
  resolveAIConfig,
} from '@/src/services/ai';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { MealType } from '@/src/types/models';
import { hapticSelection } from '@/src/utils/haptics';

type AIMode = 'photo' | 'ocr' | 'dish' | 'table';

const MEAL_TABS: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const DEPTH_ORDER: AIScanDepth[] = ['fast', 'balanced', 'deep'];
const QUICK_GRAM_PRESETS = [50, 100, 150, 250, 330, 500];

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export default function AIAssistantScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{
    mode?: string;
    barcode?: string;
    query?: string;
    autoCamera?: string;
    launch?: string;
  }>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const profile = useAppStore((s) => s.profile);
  const selectedMealType = useAppStore((s) => s.selectedMealType);
  const scanDepth = useAppStore((s) => s.aiScanDepth);
  const setScanDepth = useAppStore((s) => s.setAiScanDepth);
  const aiModelSelection = useAppStore((s) => s.aiModelSelection);
  const setAiModelSelection = useAppStore((s) => s.setAiModelSelection);
  const exhaustedAiModels = useAppStore((s) => s.exhaustedAiModels);
  const markAiModelExhausted = useAppStore((s) => s.markAiModelExhausted);
  const resetExhaustedAiModels = useAppStore((s) => s.resetExhaustedAiModels);
  const logFoodItem = useAppStore((s) => s.logFoodItem);

  const [targetMeal, setTargetMeal] = useState<MealType>(selectedMealType);

  const initialMode: AIMode =
    params.mode === 'ocr'
      ? 'ocr'
      : params.mode === 'dish'
      ? 'dish'
      : params.mode === 'table'
      ? 'table'
      : 'photo';

  const [mode, setMode] = useState<AIMode>(initialMode);
  const [dishQuery, setDishQuery] = useState(
    typeof params.query === 'string' ? params.query : ''
  );
  const [userHint, setUserHint] = useState('');
  const [ocrNetWeight, setOcrNetWeight] = useState('');
  const [barcode, setBarcode] = useState(
    typeof params.barcode === 'string' ? params.barcode : ''
  );
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/jpeg');

  const [loading, setLoading] = useState(false);
  const [refining, setRefining] = useState(false);
  const [result, setResult] = useState<AIFoodEstimateResult | null>(null);
  const [previousResult, setPreviousResult] = useState<AIFoodEstimateResult | null>(null);
  const [adjustedGrams, setAdjustedGrams] = useState('');
  const [lastElapsedSec, setLastElapsedSec] = useState<number | null>(null);
  const [lastUsedDepth, setLastUsedDepth] = useState<AIScanDepth>('balanced');
  const [saveToLibrary, setSaveToLibrary] = useState(true);
  const autoLaunchedRef = useRef(false);

  const aiReady = hasConfiguredAIKey(profile);
  const activeConfig = resolveAIConfig(profile);
  const providerLabel = AI_PROVIDER_PRESETS[activeConfig.provider].label;
  const activeDepthCfg = AI_SCAN_DEPTH_PRESETS[scanDepth];

  const isLiquidUnit = useMemo(
    () => Boolean(result && /(ml|毫升|公升)/i.test(result.serving_label)),
    [result]
  );

  const isOcr100gFallback = useMemo(() => {
    if (!result || mode !== 'ocr') return false;
    if (result.ocr_basis_is_100g === true) return true;
    return (
      result.ocr_basis_is_100g !== false &&
      result.serving_grams === 100 &&
      /100\s*(g|ml|克|毫升)/i.test(result.serving_label)
    );
  }, [result, mode]);

  const displayResult = useMemo<AIFoodEstimateResult | null>(() => {
    if (!result) return null;
    const targetGrams = parseFloat(adjustedGrams.trim());
    if (!Number.isFinite(targetGrams) || targetGrams <= 0) {
      return result;
    }
    const baseGrams = Math.max(1, result.serving_grams);
    if (Math.abs(targetGrams - baseGrams) < 0.05) {
      return result;
    }
    const factor = targetGrams / baseGrams;
    const unitText = isLiquidUnit ? 'ml' : 'g';
    const cleanGrams = Math.round(targetGrams * 10) / 10;
    return {
      ...result,
      serving_grams: cleanGrams,
      serving_label: `${cleanGrams}${unitText}`,
      calories: Math.round(result.calories * factor),
      protein: round1(result.protein * factor),
      carbs: round1(result.carbs * factor),
      fat: round1(result.fat * factor),
      fiber: round1(result.fiber * factor),
      sodium: Math.round(result.sodium * factor),
      sugar: round1(result.sugar * factor),
    };
  }, [result, adjustedGrams, isLiquidUnit]);

  const applyNewResult = (
    res: AIFoodEstimateResult,
    usedDepth: AIScanDepth,
    t0: number,
    options?: { isRefinement?: boolean }
  ) => {
    setLastElapsedSec(Math.round((Date.now() - t0) / 100) / 10);
    setLastUsedDepth(usedDepth);
    setResult(res);
    if (!options?.isRefinement) {
      const st = useAppStore.getState();
      setTargetMeal(
        resolveMealTypeForFood({
          food: { name: res.name_tc || res.name_sc || res.name_en, servingLabel: res.serving_label },
          currentMeal: st.selectedMealType,
          isManualMeal: st.mealTypeManuallyChosen,
        })
      );
    }
    // 微調結果直接採用 AI 重新計算的實際份量克數，避免被掃描前的 ocrNetWeight 強制倍增
    const preWeight = parseFloat(ocrNetWeight.trim());
    if (!options?.isRefinement && mode === 'ocr' && Number.isFinite(preWeight) && preWeight > 0) {
      setAdjustedGrams(String(preWeight));
    } else {
      setAdjustedGrams(String(res.serving_grams));
    }
  };

  const buildOcrProductHint = () => {
    const preWeight = parseFloat(ocrNetWeight.trim());
    return [
      userHint.trim(),
      Number.isFinite(preWeight) && preWeight > 0 ? `用戶指定實際淨重/容量:${preWeight}g` : '',
      barcode.trim() ? `條碼:${barcode.trim()}` : '',
    ]
      .filter(Boolean)
      .join(' ');
  };

  const pickImage = async (useCamera: boolean) => {
    try {
      if (useCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('需要相機權限', '請允許 BitePulse 存取相機以拍攝餐點或營養標籤。');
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

      // 若用戶在相機或相冊按返回／取消，留在 AI 營養助手畫面，不跳回首頁
      if (pickerResult.canceled || !pickerResult.assets?.[0]) {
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

      // 拍完／選完圖後先保留在 AI 營養助手畫面，讓用戶可填寫菜名、選擇模型與思考深度再開始計算
      setImageUri(manipulated.uri);
      setImageBase64(manipulated.base64 ?? null);
      setImageMime('image/jpeg');
      setResult(null);
      setPreviousResult(null);
    } catch {
      Alert.alert('讀取圖片失敗', '請重試選取或拍攝圖片。');
    }
  };

  // 從首頁選擇「相機現在拍」或「從相冊選擇」進入時自動拉起對應來源；拍完後停留在預覽頁待用戶選擇模型與填寫菜名
  useEffect(() => {
    if (!autoLaunchedRef.current && initialMode !== 'dish' && initialMode !== 'table') {
      if (params.launch === 'camera' || params.autoCamera === '1') {
        autoLaunchedRef.current = true;
        pickImage(true);
      } else if (params.launch === 'library') {
        autoLaunchedRef.current = true;
        pickImage(false);
      }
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
    setPreviousResult(null);
    setLastElapsedSec(null);

    const waterfallOpts = {
      modelSelection: aiModelSelection,
      exhaustedModels: exhaustedAiModels,
      onModelExhausted: markAiModelExhausted,
    };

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
          ...waterfallOpts,
        });
        applyNewResult(res, scanDepth, t0);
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
                productHint: buildOcrProductHint(),
                scanDepth,
                ...waterfallOpts,
              })
            : await analyzeMealPhotoUnified({
                profile,
                base64: imageBase64,
                mimeType: imageMime,
                userHint,
                scanDepth,
                ...waterfallOpts,
              });
        applyNewResult(res, scanDepth, t0);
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

  const handleRefineEstimate = async (adjustmentText: string): Promise<boolean> => {
    if (!displayResult || refining) return false;
    const t0 = Date.now();
    setRefining(true);
    try {
      const refined = await refineFoodEstimateUnified({
        profile,
        previousResult: displayResult,
        userAdjustment: adjustmentText,
        modelSelection: aiModelSelection,
        exhaustedModels: exhaustedAiModels,
        onModelExhausted: markAiModelExhausted,
      });
      setPreviousResult(displayResult);
      applyNewResult(refined, 'fast', t0, { isRefinement: true });
      return true;
    } catch (err) {
      Alert.alert(
        '微調估算失敗',
        err instanceof Error ? err.message : '請檢查網絡連線或稍後重試。'
      );
      return false;
    } finally {
      setRefining(false);
    }
  };

  const handleUndoRefine = () => {
    if (!previousResult) return;
    setResult(previousResult);
    setAdjustedGrams(String(previousResult.serving_grams));
    setPreviousResult(null);
  };

  const handleConfirmSaveAndLog = async () => {
    if (!displayResult) return;

    const savedFood = await saveCustomFood({
      name_tc: displayResult.name_tc,
      name_sc: displayResult.name_sc,
      name_en: displayResult.name_en,
      brand_or_chain: displayResult.brand_or_chain,
      category: mode === 'ocr' ? '營養標籤 OCR' : 'AI 估算',
      custom_group: null,
      barcode: barcode.trim() || null,
      serving_label: displayResult.serving_label,
      serving_grams: displayResult.serving_grams,
      calories: displayResult.calories,
      protein: displayResult.protein,
      carbs: displayResult.carbs,
      fat: displayResult.fat,
      fiber: displayResult.fiber,
      sodium: displayResult.sodium,
      sugar: displayResult.sugar,
      is_pinned: 0,
      is_one_off: saveToLibrary ? 0 : 1,
      source: mode === 'ocr' ? 'ocr' : 'ai_estimate',
    });

    await logFoodItem({
      food: savedFood,
      mealType: targetMeal,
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
        {!aiReady && mode !== 'table' ? (
          <Card style={styles.warningCard}>
            <Text style={styles.warningTitle}>尚未設定 AI API Key</Text>
            <Text style={styles.warningDesc}>
              請前往「設定」頁選擇「阿里雲百煉（通義千問）」並貼上 API Key（香港直連無限制）。
            </Text>
          </Card>
        ) : aiReady ? (
          <Text style={[styles.noteText, { marginBottom: Spacing.sm }]}>
            當前引擎：{providerLabel} ·{' '}
            {activeConfig.provider !== 'gemini' && activeConfig.provider !== 'custom_openai'
              ? aiModelSelection === 'auto'
                ? '自動最強瀑布流'
                : aiModelSelection
              : activeConfig.model}
          </Text>
        ) : null}

        {/* 四大 AI 與表格匯入模式切換 */}
        <View style={styles.modeRow}>
          {[
            { id: 'photo' as AIMode, label: '拍照識餐', icon: 'camera-outline' as const },
            { id: 'ocr' as AIMode, label: '營養表 OCR', icon: 'document-text-outline' as const },
            { id: 'dish' as AIMode, label: '新品估算', icon: 'sparkles-outline' as const },
            { id: 'table' as AIMode, label: '表格匯入', icon: 'grid-outline' as const },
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
                  size={15}
                  color={active ? colors.textInverse : colors.textSecondary}
                />
                <Text style={[styles.modeBtnText, active && styles.modeBtnTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {mode === 'table' ? (
          <AiTableImportPanel onComplete={() => router.back()} />
        ) : (
          <>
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
                  <Text style={styles.photoBtnText}>相機現在拍</Text>
                </Pressable>
                <Pressable style={styles.photoBtn} onPress={() => pickImage(false)}>
                  <Ionicons name="images" size={18} color={colors.primaryDark} />
                  <Text style={styles.photoBtnText}>從相冊選擇</Text>
                </Pressable>
              </View>

              {imageUri && (
                <Image source={{ uri: imageUri }} style={styles.previewImage} resizeMode="cover" />
              )}

              <Text style={styles.label}>
                {mode === 'ocr'
                  ? '商品名稱 / 補充說明（選填，提升辨識準確度）'
                  : '食物名稱 / 補充說明（選填，先填菜名再按識別更準確）'}
              </Text>
              <TextInput
                style={styles.input}
                value={userHint}
                onChangeText={setUserHint}
                placeholder={
                  mode === 'ocr'
                    ? '例如：東方樹葉茉莉花茶 500ml'
                    : '例如：大快活手撕雞飯、少飯、走汁'
                }
                placeholderTextColor={colors.textMuted}
              />

              {mode === 'ocr' && (
                <>
                  <Text style={styles.label}>
                    包裝淨重 / 實際克數（選填，留空則自動掃描；掃不到時預設 100g）
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={ocrNetWeight}
                    onChangeText={setOcrNetWeight}
                    placeholder="例如：68 或 500（單位 g / ml）"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                  />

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

          {/* AI 模型優先級選擇器（支援自動最強免費額度瀑布流 / 手動指定模型） */}
          {activeConfig.provider !== 'gemini' && activeConfig.provider !== 'custom_openai' && (
            <AiModelSelector
              taskType={(mode === 'ocr' ? 'ocr' : mode === 'dish' ? 'text' : 'vision') as AITaskType}
              selectedModel={aiModelSelection}
              exhaustedModels={exhaustedAiModels}
              onSelectModel={setAiModelSelection}
              onResetExhausted={resetExhaustedAiModels}
            />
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
            style={[styles.analyzeBtn, (loading || refining) && { opacity: 0.7 }]}
            onPress={handleRunAI}
            disabled={loading || refining}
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
        {result && displayResult && (
          <Card style={styles.card}>
            <View style={styles.resultTitleRow}>
              <Text style={styles.resultName}>{displayResult.name_tc}</Text>
              <View style={styles.aiBadge}>
                <Text style={styles.aiBadgeText}>
                  {result.used_model || (mode === 'ocr' ? 'OCR' : AI_SCAN_DEPTH_PRESETS[lastUsedDepth].shortLabel)}
                  {lastElapsedSec != null ? ` · ${lastElapsedSec}s` : ''}
                </Text>
              </View>
            </View>
            {result.fallback_from && (
              <Text style={[styles.noteText, { color: colors.accent }]}>
                ⚡ {result.fallback_from} 額度已滿或限流，已自動切換至 {result.used_model}
              </Text>
            )}
            <Text style={styles.resultMeta}>
              {displayResult.brand_or_chain ? `${displayResult.brand_or_chain} · ` : ''}
              {displayResult.serving_label} ({displayResult.serving_grams}
              {isLiquidUnit ? 'ml' : 'g'})
            </Text>
            <Text style={styles.noteText}>{result.confidence_note}</Text>

            {/* 實際克數 / 容量換算器（針對香港常見「每 100g」營養標籤即時換算） */}
            <View
              style={[
                styles.weightAdjustBox,
                isOcr100gFallback && styles.weightAdjustBoxHighlight,
              ]}
            >
              <View style={styles.weightAdjustHeader}>
                <Text style={styles.weightAdjustTitle}>
                  實際克數 / 容量（{isLiquidUnit ? 'ml' : 'g'}）
                </Text>
                <Text
                  style={[
                    styles.weightAdjustHint,
                    isOcr100gFallback && { color: colors.accent },
                  ]}
                >
                  {mode === 'ocr'
                    ? isOcr100gFallback
                      ? '未掃到淨重 · 預設 100g，填入即換算'
                      : `已識別 ${result.serving_grams}${isLiquidUnit ? 'ml' : 'g'} · 可微調`
                    : '修改克數即時按比例換算'}
                </Text>
              </View>
              <View style={styles.weightInputRow}>
                <TextInput
                  style={styles.weightInput}
                  value={adjustedGrams}
                  onChangeText={setAdjustedGrams}
                  placeholder={String(result.serving_grams)}
                  placeholderTextColor={colors.textMuted}
                  keyboardType="decimal-pad"
                />
                <Text style={styles.weightUnitText}>{isLiquidUnit ? 'ml' : 'g'}</Text>
              </View>
              <View style={styles.quickGramRow}>
                {QUICK_GRAM_PRESETS.map((g) => {
                  const active = Math.abs(displayResult.serving_grams - g) < 0.05;
                  return (
                    <Pressable
                      key={g}
                      style={[styles.quickGramChip, active && styles.quickGramChipActive]}
                      onPress={() => {
                        hapticSelection();
                        setAdjustedGrams(String(g));
                      }}
                    >
                      <Text
                        style={[
                          styles.quickGramText,
                          active && styles.quickGramTextActive,
                        ]}
                      >
                        {g}
                        {isLiquidUnit ? 'ml' : 'g'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.nutritionBox}>
              <Text style={styles.kcalBig}>{displayResult.calories} kcal</Text>
              <View style={styles.macroGrid}>
                <Text style={styles.macroTag}>蛋白 {displayResult.protein}g</Text>
                <Text style={styles.macroTag}>碳水 {displayResult.carbs}g</Text>
                <Text style={styles.macroTag}>脂肪 {displayResult.fat}g</Text>
                <Text style={styles.macroTag}>纖維 {displayResult.fiber}g</Text>
                <Text
                  style={[
                    styles.macroTag,
                    displayResult.sodium >= 1000 && {
                      backgroundColor: colors.dangerBg,
                      color: colors.danger,
                    },
                  ]}
                >
                  鈉 {displayResult.sodium}mg
                </Text>
                <Text style={styles.macroTag}>糖 {displayResult.sugar}g</Text>
              </View>
            </View>

            <AiEstimateRefinerBox
              loading={refining}
              canUndo={previousResult !== null}
              onRefine={handleRefineEstimate}
              onUndo={handleUndoRefine}
            />

            <Text style={styles.label}>記錄到餐次</Text>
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

            <Pressable
              style={[styles.confirmBtn, refining && { opacity: 0.55 }]}
              disabled={refining}
              onPress={handleConfirmSaveAndLog}
            >
              <Text style={styles.confirmBtnText}>確認記錄到 {t(`meals.${targetMeal}`)}</Text>
            </Pressable>
          </Card>
        )}
          </>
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
      gap: 6,
      marginBottom: Spacing.md,
    },
    modeBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      paddingVertical: 9,
      paddingHorizontal: 4,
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
      fontSize: 11.5,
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
    weightAdjustBox: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      padding: 10,
      gap: 8,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    weightAdjustBoxHighlight: {
      backgroundColor: colors.accentLight,
      borderColor: colors.accentBorder,
    },
    weightAdjustHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
    },
    weightAdjustTitle: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    weightAdjustHint: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.primaryDark,
      flexShrink: 1,
      textAlign: 'right',
    },
    weightInputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    weightInput: {
      flex: 1,
      height: 40,
      borderRadius: Radius.sm,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
      fontSize: 15,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    weightUnitText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textSecondary,
      minWidth: 24,
    },
    quickGramRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    quickGramChip: {
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: Radius.full,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    quickGramChipActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
    },
    quickGramText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    quickGramTextActive: {
      color: colors.primaryDark,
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
