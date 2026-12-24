import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Radius, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { hapticSelection } from '@/src/utils/haptics';

const QUICK_REFINEMENTS = [
  '飯只吃了半碗',
  '整份只吃了一半',
  '沒吃皮與肥肉',
  '走汁／沒喝湯',
  '改成少甜／無糖',
];

interface AiEstimateRefinerBoxProps {
  loading: boolean;
  canUndo: boolean;
  onRefine: (adjustmentText: string) => Promise<boolean>;
  onUndo: () => void;
}

export function AiEstimateRefinerBox({
  loading,
  canUndo,
  onRefine,
  onUndo,
}: AiEstimateRefinerBoxProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [text, setText] = useState('');

  const appendChip = (chip: string) => {
    hapticSelection();
    setText((prev) => {
      const clean = prev.trim();
      if (!clean) return chip;
      if (clean.includes(chip)) return clean;
      return `${clean}，${chip}`;
    });
  };

  const handleSubmit = async () => {
    const clean = text.trim();
    if (!clean || loading) return;
    const ok = await onRefine(clean);
    if (ok) {
      setText('');
    }
  };

  return (
    <View style={styles.box}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Ionicons name="chatbubble-ellipses-outline" size={14} color={colors.primaryDark} />
          <Text style={styles.title}>叫 AI 幫我調整／重新估量</Text>
        </View>
        {canUndo && (
          <Pressable
            disabled={loading}
            style={loading ? { opacity: 0.45 } : undefined}
            onPress={() => {
              if (loading) return;
              hapticSelection();
              onUndo();
            }}
            hitSlop={6}
          >
            <Text style={styles.undoText}>恢復上一版</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.chipRow}>
        {QUICK_REFINEMENTS.map((chip) => (
          <Pressable key={chip} style={styles.chip} onPress={() => appendChip(chip)}>
            <Text style={styles.chipText}>+ {chip}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder="例如：飯只吃了半碗、多加了一隻煎蛋..."
          placeholderTextColor={colors.textMuted}
          editable={!loading}
          returnKeyType="send"
          onSubmitEditing={handleSubmit}
        />
        <Pressable
          style={[styles.sendBtn, (!text.trim() || loading) && styles.sendBtnDisabled]}
          disabled={!text.trim() || loading}
          onPress={handleSubmit}
        >
          {loading ? (
            <ActivityIndicator size="small" color={colors.textInverse} />
          ) : (
            <Text style={styles.sendBtnText}>重估</Text>
          )}
        </Pressable>
      </View>
      <Text style={styles.hint}>⚡ 純文字極速微調（不重傳圖片，極省額度）</Text>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    box: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      padding: 10,
      gap: 8,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    title: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
    undoText: { fontSize: 11, fontWeight: '700', color: colors.accent },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: Radius.full,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    chipText: { fontSize: 11, fontWeight: '600', color: colors.textSecondary },
    inputRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    input: {
      flex: 1,
      height: 38,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: Radius.sm,
      paddingHorizontal: 10,
      fontSize: 12.5,
      color: colors.textPrimary,
    },
    sendBtn: {
      height: 38,
      paddingHorizontal: 14,
      borderRadius: Radius.sm,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sendBtnDisabled: { opacity: 0.45 },
    sendBtnText: { fontSize: 12.5, fontWeight: '700', color: colors.textInverse },
    hint: { fontSize: 10.5, color: colors.textMuted },
  });
