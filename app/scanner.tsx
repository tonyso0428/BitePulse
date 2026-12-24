import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import { BarcodeScanningResult, CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Card } from '@/src/components/Card';
import { findFoodByBarcode, saveCustomFood } from '@/src/db/database';
import { resolveMealTypeForFood } from '@/src/domain/mealInference';
import { getLocalizedFoodName } from '@/src/i18n';
import { estimateRestaurantDishUnified, hasConfiguredAIKey } from '@/src/services/ai';
import {
  fetchOpenFoodFactsLookup,
  isMainlandChinaBarcode,
} from '@/src/services/openFoodFacts';
import { scaleNutrition } from '@/src/services/tdee';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { FoodItem, MealType, UnitMode } from '@/src/types/models';

const MEAL_TABS: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const SERVING_PRESETS = [0.5, 1, 1.5, 2];

export default function ScannerScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const profile = useAppStore((s) => s.profile);
  const lang = profile?.language ?? 'zh-HK';
  const selectedMealType = useAppStore((s) => s.selectedMealType);
  const logFoodItem = useAppStore((s) => s.logFoodItem);

  const [targetMeal, setTargetMeal] = useState<MealType>(selectedMealType);

  const [permission, requestPermission] = useCameraPermissions();
  const [torchOn, setTorchOn] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [aiEstimating, setAiEstimating] = useState(false);
  const [scannedCode, setScannedCode] = useState<string | null>(null);
  const [foundFood, setFoundFood] = useState<FoodItem | null>(null);
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);
  const [partialNotice, setPartialNotice] = useState<string | null>(null);
  const [aiQuickName, setAiQuickName] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const scanSessionRef = useRef(0);

  // 按份 / 100g 切换状态（默认优先按「1 份」填入）
  const [unitMode, setUnitMode] = useState<UnitMode>('serving');
  const [quantityStr, setQuantityStr] = useState('1');

  const lookupBarcode = async (rawCode: string) => {
    const code = rawCode.trim();
    if (!code || loading) return;

    setLoading(true);
    setScannedCode(code);
    setNotFoundCode(null);
    setPartialNotice(null);
    setAiQuickName('');
    setErrorMsg(null);
    setFoundFood(null);

    try {
      // 1. 优先查本地 SQLite（秒出，支持本地已绑定条码）
      const localMatch = await findFoodByBarcode(code);
      if (localMatch) {
        const st = useAppStore.getState();
        setTargetMeal(
          resolveMealTypeForFood({
            food: {
              name: localMatch.name_tc || localMatch.name_sc || localMatch.name_en,
              category: localMatch.category,
              servingLabel: localMatch.serving_label,
            },
            currentMeal: st.selectedMealType,
            isManualMeal: st.mealTypeManuallyChosen,
          })
        );
        setFoundFood(localMatch);
        setUnitMode('serving');
        setQuantityStr('1');
        return;
      }

      // 2. 联网查询 Open Food Facts（完整營養直接緩存；僅有商品名無營養則保留商品名引導 AI 一鍵補全並綁碼）
      const lookup = await fetchOpenFoodFactsLookup(code);
      if (lookup.status === 'complete') {
        const cached = await saveCustomFood({
          ...lookup.food,
          custom_group: null,
          is_pinned: 0,
          is_one_off: 0,
        });
        const st = useAppStore.getState();
        setTargetMeal(
          resolveMealTypeForFood({
            food: {
              name: cached.name_tc || cached.name_sc || cached.name_en,
              category: cached.category,
              servingLabel: cached.serving_label,
            },
            currentMeal: st.selectedMealType,
            isManualMeal: st.mealTypeManuallyChosen,
          })
        );
        setFoundFood(cached);
        setUnitMode('serving');
        setQuantityStr('1');
        return;
      }

      if (lookup.status === 'partial_no_nutrition') {
        const needsBrand =
          lookup.brand &&
          !lookup.productName.toLowerCase().includes(lookup.brand.toLowerCase());
        const prefilled = [
          needsBrand ? lookup.brand : null,
          lookup.productName,
          lookup.servingSize,
        ]
          .filter(Boolean)
          .join(' ');
        setAiQuickName(prefilled);
        setPartialNotice(`已查到商品「${prefilled}」，但公開庫缺營養表 — 一鍵 AI 秒估並永久綁定條碼！`);
        setNotFoundCode(code);
        return;
      }

      // 3. 未收录，引导 AI 商品名秒估 / OCR 拍背面标签 / 手动建档并绑定条码
      setNotFoundCode(code);
    } catch {
      setErrorMsg('查詢條碼時網絡異常，請檢查連線或手動輸入條碼重試。');
    } finally {
      setLoading(false);
    }
  };

  const handleAiEstimateAndBind = async () => {
    if (!notFoundCode || aiEstimating) return;
    const targetCode = notFoundCode;
    const cleanName = aiQuickName.trim();
    if (!cleanName) {
      Alert.alert('請輸入商品名稱與規格', '例如：東方樹葉茉莉花茶 500ml / 山姆每日堅果 25g');
      return;
    }
    if (!hasConfiguredAIKey(profile)) {
      Alert.alert('尚未設定 AI API Key', '請先前往「設定」頁貼上阿里雲百煉 API Key，或改用下方手動建檔。');
      return;
    }

    const sessionId = scanSessionRef.current;
    setAiEstimating(true);
    try {
      const st = useAppStore.getState();
      const est = await estimateRestaurantDishUnified({
        profile,
        dishQuery: cleanName,
        scanDepth: 'balanced',
        modelSelection: st.aiModelSelection,
        exhaustedModels: st.exhaustedAiModels,
        onModelExhausted: st.markAiModelExhausted,
      });

      if (sessionId !== scanSessionRef.current) return;

      const existing = await findFoodByBarcode(targetCode);
      const saved = await saveCustomFood({
        id: existing?.id,
        name_tc: est.name_tc,
        name_sc: est.name_sc,
        name_en: est.name_en,
        brand_or_chain: est.brand_or_chain,
        category: isMainlandChinaBarcode(targetCode) ? '內地條碼商品' : '條碼商品',
        custom_group: null,
        barcode: targetCode,
        serving_label: est.serving_label,
        serving_grams: est.serving_grams,
        calories: est.calories,
        protein: est.protein,
        carbs: est.carbs,
        fat: est.fat,
        fiber: est.fiber,
        sodium: est.sodium,
        sugar: est.sugar,
        is_pinned: existing?.is_pinned ?? 0,
        is_one_off: 0,
        source: 'ai_estimate',
      });

      if (sessionId !== scanSessionRef.current) return;

      setTargetMeal(
        resolveMealTypeForFood({
          food: {
            name: saved.name_tc || saved.name_sc || saved.name_en,
            category: saved.category,
            servingLabel: saved.serving_label,
          },
          currentMeal: st.selectedMealType,
          isManualMeal: st.mealTypeManuallyChosen,
        })
      );
      setNotFoundCode(null);
      setPartialNotice(null);
      setFoundFood(saved);
      setUnitMode('serving');
      setQuantityStr('1');
    } catch (err) {
      if (sessionId !== scanSessionRef.current) return;
      Alert.alert(
        'AI 估算失敗',
        err instanceof Error ? err.message : '請檢查網絡或改拍背面營養標籤 OCR。'
      );
    } finally {
      if (sessionId === scanSessionRef.current) {
        setAiEstimating(false);
      }
    }
  };

  const handleBarcodeScanned = (result: BarcodeScanningResult) => {
    if (loading || foundFood || notFoundCode || !result.data) return;
    if (result.data === scannedCode) return;
    lookupBarcode(result.data);
  };

  const handleResetScan = () => {
    scanSessionRef.current += 1;
    setAiEstimating(false);
    setScannedCode(null);
    setFoundFood(null);
    setNotFoundCode(null);
    setPartialNotice(null);
    setAiQuickName('');
    setErrorMsg(null);
  };

  const parsedQty = Math.max(0.1, Number(quantityStr) || 0);
  const previewNutrition = useMemo(() => {
    if (!foundFood) return null;
    return scaleNutrition(foundFood, parsedQty, unitMode);
  }, [foundFood, parsedQty, unitMode]);

  const handleConfirmLog = async () => {
    if (!foundFood || parsedQty <= 0) return;
    await logFoodItem({
      food: foundFood,
      mealType: targetMeal,
      quantity: parsedQty,
      unitMode,
    });
    router.back();
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* 顶部栏 */}
        <View style={styles.topBar}>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
            <Text style={styles.backText}>{t('scanner.back')}</Text>
          </Pressable>
          <Text style={styles.title}>{t('scanner.title')}</Text>
          <Pressable style={styles.torchBtn} onPress={() => setTorchOn((v) => !v)}>
            <Ionicons
              name={torchOn ? 'flash' : 'flash-outline'}
              size={20}
              color={torchOn ? '#FBBF24' : '#FFFFFF'}
            />
          </Pressable>
        </View>

        {/* 相机取景区域 */}
        {!foundFood && !notFoundCode && (
          <View style={styles.cameraSection}>
            {!permission ? (
              <View style={styles.permissionBox}>
                <ActivityIndicator color={colors.primary} />
              </View>
            ) : !permission.granted ? (
              <View style={styles.permissionBox}>
                <Ionicons name="camera-outline" size={44} color="#94A3B8" />
                <Text style={styles.permissionText}>
                  需要相機權限以掃描食品條碼，或直接在下方手動輸入條碼測試。
                </Text>
                <Pressable style={styles.grantBtn} onPress={requestPermission}>
                  <Text style={styles.grantBtnText}>授予相機權限</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.cameraWrap}>
                <CameraView
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  enableTorch={torchOn}
                  barcodeScannerSettings={{
                    barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128'],
                  }}
                  onBarcodeScanned={handleBarcodeScanned}
                />
                <View style={styles.overlayCenter}>
                  <View style={styles.scanFrame} />
                  <Text style={styles.scanHint}>{t('scanner.hint')}</Text>
                </View>
              </View>
            )}

            {/* 手动输入条码兜底（方便暗光或模拟器测试） */}
            <View style={styles.manualRow}>
              <TextInput
                style={styles.manualInput}
                placeholder="手動輸入條碼（如 4890008100309）"
                placeholderTextColor="#94A3B8"
                keyboardType="number-pad"
                value={manualCode}
                onChangeText={setManualCode}
                onSubmitEditing={() => lookupBarcode(manualCode)}
              />
              <Pressable style={styles.manualBtn} onPress={() => lookupBarcode(manualCode)}>
                <Text style={styles.manualBtnText}>查詢</Text>
              </Pressable>
            </View>

            {loading && (
              <View style={styles.statusBanner}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.statusText}>正在查詢條碼 {scannedCode} ...</Text>
              </View>
            )}
            {errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}
          </View>
        )}

        {/* 扫码命中结果确认卡片（按份 / 100g 一键切换） */}
        {foundFood && previewNutrition && (
          <ScrollView contentContainerStyle={styles.resultScroll}>
            <Card style={styles.resultCard}>
              <View style={styles.resultHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.resultTitle}>{getLocalizedFoodName(foundFood, lang)}</Text>
                  <Text style={styles.resultSub}>
                    {foundFood.brand_or_chain ? `${foundFood.brand_or_chain} · ` : ''}
                    條碼 {foundFood.barcode}
                  </Text>
                </View>
                <Pressable style={styles.rescanBtn} onPress={handleResetScan}>
                  <Text style={styles.rescanText}>重掃</Text>
                </Pressable>
              </View>

              {/* 餐次选择 */}
              <View style={styles.mealRow}>
                {MEAL_TABS.map((meal) => {
                  const active = targetMeal === meal;
                  return (
                    <Pressable
                      key={meal}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => setTargetMeal(meal)}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {t(`meals.${meal}`)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* 按份 / 100g 单位切换 */}
              <Text style={styles.sectionLabel}>份量單位（預設優先按每份）</Text>
              <View style={styles.unitRow}>
                <Pressable
                  style={[styles.unitBtn, unitMode === 'serving' && styles.unitBtnActive]}
                  onPress={() => {
                    setUnitMode('serving');
                    setQuantityStr('1');
                  }}
                >
                  <Text style={[styles.unitText, unitMode === 'serving' && styles.unitTextActive]}>
                    按份 ({foundFood.serving_label})
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.unitBtn, unitMode === 'grams' && styles.unitBtnActive]}
                  onPress={() => {
                    setUnitMode('grams');
                    setQuantityStr('100');
                  }}
                >
                  <Text style={[styles.unitText, unitMode === 'grams' && styles.unitTextActive]}>
                    按克數 (100g)
                  </Text>
                </Pressable>
              </View>

              {/* 快捷份量按钮 + 自定义输入框 */}
              <View style={styles.quickRow}>
                {unitMode === 'serving'
                  ? SERVING_PRESETS.map((preset) => (
                      <Pressable
                        key={preset}
                        style={[
                          styles.quickChip,
                          Number(quantityStr) === preset && styles.quickChipActive,
                        ]}
                        onPress={() => setQuantityStr(String(preset))}
                      >
                        <Text
                          style={[
                            styles.quickChipText,
                            Number(quantityStr) === preset && styles.quickChipTextActive,
                          ]}
                        >
                          {preset} 份
                        </Text>
                      </Pressable>
                    ))
                  : [50, 100, 150, 200].map((g) => (
                      <Pressable
                        key={g}
                        style={[
                          styles.quickChip,
                          Number(quantityStr) === g && styles.quickChipActive,
                        ]}
                        onPress={() => setQuantityStr(String(g))}
                      >
                        <Text
                          style={[
                            styles.quickChipText,
                            Number(quantityStr) === g && styles.quickChipTextActive,
                          ]}
                        >
                          {g}g
                        </Text>
                      </Pressable>
                    ))}
              </View>

              <TextInput
                style={styles.qtyInput}
                value={quantityStr}
                onChangeText={setQuantityStr}
                keyboardType="decimal-pad"
                placeholder={unitMode === 'serving' ? '輸入份數' : '輸入克數 (g)'}
                placeholderTextColor={colors.textMuted}
              />

              {/* 实时换算后的 4+3 营养预览 */}
              <View style={styles.nutritionBox}>
                <Text style={styles.kcalBig}>{previewNutrition.calories} kcal</Text>
                <View style={styles.macroGrid}>
                  <Text style={styles.macroItem}>蛋白 {previewNutrition.protein}g</Text>
                  <Text style={styles.macroItem}>碳水 {previewNutrition.carbs}g</Text>
                  <Text style={styles.macroItem}>脂肪 {previewNutrition.fat}g</Text>
                  <Text style={styles.macroItem}>纖維 {previewNutrition.fiber}g</Text>
                  <Text style={styles.macroItem}>鈉 {previewNutrition.sodium}mg</Text>
                  <Text style={styles.macroItem}>糖 {previewNutrition.sugar}g</Text>
                </View>
              </View>

              <Pressable style={styles.confirmBtn} onPress={handleConfirmLog}>
                <Text style={styles.confirmBtnText}>確認記錄到 {t(`meals.${targetMeal}`)}</Text>
              </Pressable>
            </Card>
          </ScrollView>
        )}

        {/* 条码未收录 / 內地 69 條碼快速建檔綁定卡片 */}
        {notFoundCode && (
          <ScrollView contentContainerStyle={styles.resultScroll}>
            <Card style={styles.resultCard}>
              <View style={styles.notFoundHeaderRow}>
                <Text style={styles.resultTitle}>條碼：{notFoundCode}</Text>
                {isMainlandChinaBarcode(notFoundCode) && (
                  <View style={styles.cnBadge}>
                    <Text style={styles.cnBadgeText}>內地 69 條碼</Text>
                  </View>
                )}
              </View>
              <Text style={styles.notFoundDesc}>
                {partialNotice
                  ? partialNotice
                  : isMainlandChinaBarcode(notFoundCode)
                  ? '內地商品（69 開頭）常未在公開庫填寫完整營養表。輸入商品名秒估或拍背面營養標籤一次，以後再掃這件商品即可 0 延遲秒出！'
                  : '日本 / 香港進口或小眾商品可能尚未收錄於 Open Food Facts。你可以輸入商品名 AI 秒估、拍背面營養表 OCR 或手動建檔並永久綁定此條碼！'}
              </Text>

              <View style={styles.aiBindBox}>
                <Text style={styles.sectionLabel}>方案 1：輸入商品名與規格，AI 秒估並永久綁定</Text>
                <TextInput
                  style={styles.qtyInput}
                  value={aiQuickName}
                  onChangeText={setAiQuickName}
                  placeholder="例如：東方樹葉茉莉花茶 500ml / 元氣森林白桃"
                  placeholderTextColor={colors.textMuted}
                  editable={!aiEstimating}
                />
                <Pressable
                  style={[styles.confirmBtn, aiEstimating && { opacity: 0.7 }]}
                  disabled={aiEstimating}
                  onPress={handleAiEstimateAndBind}
                >
                  {aiEstimating ? (
                    <ActivityIndicator color={colors.textInverse} />
                  ) : (
                    <Text style={styles.confirmBtnText}>✨ AI 依商品名秒估並永久綁定條碼</Text>
                  )}
                </Pressable>
              </View>

              <Pressable
                style={[styles.ocrBindBtn, aiEstimating && { opacity: 0.45 }]}
                disabled={aiEstimating}
                onPress={() => {
                  const targetCode = notFoundCode;
                  handleResetScan();
                  router.replace({
                    pathname: '/ai-assistant',
                    params: { mode: 'ocr', barcode: targetCode },
                  });
                }}
              >
                <Text style={styles.ocrBindBtnText}>📷 拍包裝背面營養表 OCR 精準建檔並綁定</Text>
              </Pressable>
              <Pressable
                style={[styles.secondaryBtn, aiEstimating && { opacity: 0.45 }]}
                disabled={aiEstimating}
                onPress={() => {
                  const targetCode = notFoundCode;
                  handleResetScan();
                  router.replace({
                    pathname: '/food-editor',
                    params: { barcode: targetCode },
                  });
                }}
              >
                <Text style={styles.secondaryBtnText}>手動建檔並綁定此條碼</Text>
              </Pressable>
              <Pressable
                style={[styles.secondaryBtn, aiEstimating && { opacity: 0.45 }]}
                disabled={aiEstimating}
                onPress={handleResetScan}
              >
                <Text style={styles.secondaryBtnText}>重新掃描其他商品</Text>
              </Pressable>
            </Card>
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: '#0B1120',
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
    },
    backBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    backText: {
      color: '#FFFFFF',
      fontSize: 15,
      fontWeight: '600',
    },
    title: {
      color: '#FFFFFF',
      fontSize: 17,
      fontWeight: '700',
    },
    torchBtn: {
      width: 36,
      height: 36,
      borderRadius: Radius.full,
      backgroundColor: 'rgba(255,255,255,0.12)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    cameraSection: {
      flex: 1,
      paddingHorizontal: Spacing.lg,
      paddingBottom: Spacing.lg,
      gap: 12,
    },
    cameraWrap: {
      flex: 1,
      borderRadius: Radius.xl,
      overflow: 'hidden',
      backgroundColor: '#1E293B',
    },
    overlayCenter: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(0,0,0,0.22)',
      padding: 20,
      gap: 16,
    },
    scanFrame: {
      width: 260,
      height: 150,
      borderRadius: Radius.lg,
      borderWidth: 2,
      borderColor: colors.primary,
      backgroundColor: 'transparent',
    },
    scanHint: {
      color: '#F8FAFC',
      fontSize: 13,
      textAlign: 'center',
      backgroundColor: 'rgba(15,23,42,0.72)',
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: Radius.full,
    },
    permissionBox: {
      flex: 1,
      borderRadius: Radius.xl,
      backgroundColor: '#131C2E',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
      gap: 14,
    },
    permissionText: {
      color: '#CBD5E1',
      fontSize: 14,
      textAlign: 'center',
      lineHeight: 20,
    },
    grantBtn: {
      backgroundColor: colors.primary,
      paddingHorizontal: 18,
      paddingVertical: 10,
      borderRadius: Radius.full,
    },
    grantBtnText: {
      color: '#FFFFFF',
      fontSize: 14,
      fontWeight: '700',
    },
    manualRow: {
      flexDirection: 'row',
      gap: 8,
    },
    manualInput: {
      flex: 1,
      height: 44,
      borderRadius: Radius.md,
      backgroundColor: '#131C2E',
      borderWidth: 1,
      borderColor: '#334155',
      paddingHorizontal: 12,
      color: '#F8FAFC',
      fontSize: 14,
    },
    manualBtn: {
      backgroundColor: colors.primary,
      paddingHorizontal: 18,
      height: 44,
      borderRadius: Radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    manualBtnText: {
      color: '#FFFFFF',
      fontSize: 14,
      fontWeight: '700',
    },
    statusBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: 6,
    },
    statusText: {
      color: '#E2E8F0',
      fontSize: 13,
    },
    errorText: {
      color: '#F87171',
      fontSize: 13,
      textAlign: 'center',
    },
    resultScroll: {
      padding: Spacing.lg,
    },
    notFoundWrap: {
      flex: 1,
      justifyContent: 'center',
      padding: Spacing.lg,
    },
    resultCard: {
      gap: 12,
    },
    resultHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 10,
    },
    resultTitle: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    resultSub: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 4,
    },
    rescanBtn: {
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: Radius.full,
    },
    rescanText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    mealRow: {
      flexDirection: 'row',
      gap: 6,
    },
    chip: {
      flex: 1,
      paddingVertical: 7,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
    },
    chipActive: {
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    chipText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    chipTextActive: {
      color: colors.primaryDark,
    },
    sectionLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    unitRow: {
      flexDirection: 'row',
      gap: 8,
    },
    unitBtn: {
      flex: 1,
      paddingVertical: 10,
      paddingHorizontal: 10,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
    },
    unitBtnActive: {
      backgroundColor: colors.primary,
    },
    unitText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    unitTextActive: {
      color: colors.textInverse,
    },
    quickRow: {
      flexDirection: 'row',
      gap: 8,
    },
    quickChip: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: Radius.md,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
    },
    quickChipActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
    },
    quickChipText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    quickChipTextActive: {
      color: colors.primaryDark,
    },
    qtyInput: {
      height: 44,
      borderRadius: Radius.md,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
      fontSize: 15,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    nutritionBox: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      padding: 14,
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
      gap: 10,
    },
    macroItem: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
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
    secondaryBtn: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryBtnText: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    notFoundDesc: {
      fontSize: 13,
      color: colors.textSecondary,
      lineHeight: 20,
    },
    notFoundHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    cnBadge: {
      backgroundColor: colors.accentLight,
      borderWidth: 1,
      borderColor: colors.accentBorder,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: Radius.full,
    },
    cnBadgeText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.accent,
    },
    aiBindBox: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      padding: 12,
      gap: 8,
    },
    ocrBindBtn: {
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
      borderRadius: Radius.md,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ocrBindBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.primaryDark,
    },
  });
