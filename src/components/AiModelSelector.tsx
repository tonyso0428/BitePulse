import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  AITaskType,
  getModelCapability,
  getSelectableModelsForTask,
} from '@/src/domain/aiModelCatalog';
import { Radius, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { hapticSelection } from '@/src/utils/haptics';

interface AiModelSelectorProps {
  taskType: AITaskType;
  selectedModel: string;
  exhaustedModels: string[];
  onSelectModel: (modelId: string) => void;
  onResetExhausted: () => void;
}

export function AiModelSelector({
  taskType,
  selectedModel,
  exhaustedModels,
  onSelectModel,
  onResetExhausted,
}: AiModelSelectorProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const models = useMemo(() => getSelectableModelsForTask(taskType), [taskType]);
  const exhaustedSet = useMemo(() => new Set(exhaustedModels), [exhaustedModels]);

  const activeCap = selectedModel !== 'auto' ? getModelCapability(selectedModel) : null;
  const activeValid =
    selectedModel === 'auto' || models.some((m) => m.id === selectedModel);
  const effectiveSelected = activeValid ? selectedModel : 'auto';

  const nextAutoModel = useMemo(() => {
    const firstAvailable = models.find((m) => !exhaustedSet.has(m.id));
    return firstAvailable ?? models[0];
  }, [models, exhaustedSet]);

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <Text style={styles.label}>AI 模型選擇（百煉免費額度瀑布流）</Text>
        {exhaustedModels.length > 0 ? (
          <Pressable
            onPress={() => {
              hapticSelection();
              onResetExhausted();
            }}
            hitSlop={6}
          >
            <Text style={styles.resetText}>重置已滿 ({exhaustedModels.length})</Text>
          </Pressable>
        ) : (
          <View style={styles.tierTag}>
            <Text style={styles.tierTagText}>
              {effectiveSelected === 'auto'
                ? `首選 ${nextAutoModel?.label ?? 'Qwen4-Max'}`
                : `${activeCap?.tier ?? 'S'} 級模型`}
            </Text>
          </View>
        )}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.pillRow}
      >
        <Pressable
          style={[styles.pill, effectiveSelected === 'auto' && styles.pillActive]}
          onPress={() => {
            hapticSelection();
            onSelectModel('auto');
          }}
        >
          <Ionicons
            name="flash"
            size={12}
            color={effectiveSelected === 'auto' ? colors.primaryDark : colors.accent}
          />
          <Text style={[styles.pillText, effectiveSelected === 'auto' && styles.pillTextActive]}>
            自動最強降級
          </Text>
        </Pressable>

        {models.map((m) => {
          const active = effectiveSelected === m.id;
          const isExhausted = exhaustedSet.has(m.id);
          return (
            <Pressable
              key={m.id}
              style={[
                styles.pill,
                active && styles.pillActive,
                isExhausted && !active && styles.pillExhausted,
              ]}
              onPress={() => {
                hapticSelection();
                onSelectModel(m.id);
              }}
            >
              <Text style={[styles.tierMini, active && styles.tierMiniActive]}>{m.tier}</Text>
              <Text style={[styles.pillText, active && styles.pillTextActive]}>
                {m.label}
                {isExhausted ? ' (已滿)' : ''}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <Text style={styles.hint}>
        {effectiveSelected === 'auto'
          ? `自動從最強「${nextAutoModel?.label ?? 'Qwen4-Max'}」開始，遇百煉「用完即停」自動無縫切換下一級。`
          : `${activeCap?.shortHint ?? '指定單一模型'}（若額度用完仍會自動順延下一級）`}
      </Text>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    section: { gap: 6, paddingTop: 2 },
    headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
    label: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
    resetText: { fontSize: 11, fontWeight: '700', color: colors.accent },
    tierTag: { backgroundColor: colors.primaryLight, paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full },
    tierTagText: { fontSize: 10.5, fontWeight: '700', color: colors.primaryDark },
    pillRow: { flexDirection: 'row', gap: 6, paddingVertical: 2 },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    pillActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
    pillExhausted: { opacity: 0.55 },
    tierMini: { fontSize: 10, fontWeight: '800', color: colors.textMuted },
    tierMiniActive: { color: colors.primaryDark },
    pillText: { fontSize: 11.5, fontWeight: '700', color: colors.textSecondary },
    pillTextActive: { color: colors.primaryDark },
    hint: { fontSize: 11, color: colors.textMuted, lineHeight: 16 },
  });
