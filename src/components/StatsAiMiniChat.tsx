import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/src/components/Card';
import { DateRangeStats } from '@/src/db/database';
import { SimpleChatMessage } from '@/src/domain/aiModelCatalog';
import { chatWithNutritionCoachUnified, hasConfiguredAIKey } from '@/src/services/ai';
import { PeriodEnergyBalanceSummary } from '@/src/services/tdee';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { DailyNutritionTarget, UserProfile } from '@/src/types/models';
import { hapticSelection } from '@/src/utils/haptics';

const QUICK_QUESTIONS = [
  '這段期間減脂進度正常嗎？',
  '今晚想吃高蛋白低卡推薦什麼？',
  '最近鈉和糖控制得怎樣？',
  '體重停滯該怎麼微調？',
];

interface StatsAiMiniChatProps {
  profile: UserProfile;
  targets: DailyNutritionTarget;
  rangeStats: DateRangeStats;
  periodEnergy: PeriodEnergyBalanceSummary;
  weightDeltaText: string;
}

export function StatsAiMiniChat({
  profile,
  targets,
  rangeStats,
  periodEnergy,
  weightDeltaText,
}: StatsAiMiniChatProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const aiModelSelection = useAppStore((s) => s.aiModelSelection);
  const exhaustedAiModels = useAppStore((s) => s.exhaustedAiModels);
  const markAiModelExhausted = useAppStore((s) => s.markAiModelExhausted);

  const [messages, setMessages] = useState<SimpleChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [lastModel, setLastModel] = useState<string | null>(null);
  const chatEpochRef = useRef(0);

  const contextSummary = useMemo(() => {
    return [
      `目標：${profile.goal_type}（目前 ${profile.current_weight_kg}kg → 目標 ${profile.target_weight_kg}kg，近期7日均線變化：${weightDeltaText}）`,
      `統計區間：${rangeStats.startDate} 至 ${rangeStats.endDate}（有效記錄 ${rangeStats.loggedDays}/${periodEnergy.calendarDays} 天）`,
      `熱量收支：日均攝入 ${rangeStats.avgCalories} kcal / 日均總消耗 ${periodEnergy.avgDailyBurnCalories} kcal / 區間累計總缺口 ${periodEnergy.totalDeficitCalories} kcal（≈ ${periodEnergy.estimatedFatDeltaKg} kg 脂肪）`,
      `營養均值：蛋白 ${rangeStats.avgProtein}g（目標 ${targets.protein}g）、碳水 ${rangeStats.avgCarbs}g、脂肪 ${rangeStats.avgFat}g、纖維 ${rangeStats.avgFiber}g、鈉 ${rangeStats.avgSodium}mg（高鈉 ${rangeStats.highSodiumDays}天）、糖 ${rangeStats.avgSugar}g`,
      `運動：區間運動 ${rangeStats.workoutDays} 天，共消耗 ${rangeStats.totalWorkoutCalories} kcal`,
    ].join('\n');
  }, [profile, targets, rangeStats, periodEnergy, weightDeltaText]);

  const sendQuestion = async (rawQuestion: string) => {
    const clean = rawQuestion.trim();
    if (!clean || loading) return;

    if (!hasConfiguredAIKey(profile)) {
      Alert.alert('尚未設定 AI API Key', '請先前往「設定」頁貼上阿里雲百煉 API Key 即可隨時對話。');
      return;
    }

    const epoch = chatEpochRef.current;
    const nextUserMsg: SimpleChatMessage = { role: 'user', content: clean };
    const historySnapshot = messages;
    setMessages((prev) => [...prev, nextUserMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await chatWithNutritionCoachUnified({
        profile,
        contextSummary,
        history: historySnapshot,
        userMessage: clean,
        modelSelection: aiModelSelection,
        exhaustedModels: exhaustedAiModels,
        onModelExhausted: markAiModelExhausted,
      });
      if (epoch !== chatEpochRef.current) return;
      setLastModel(res.usedModel);
      setMessages((prev) => [...prev, { role: 'assistant', content: res.reply }]);
    } catch (err) {
      if (epoch !== chatEpochRef.current) return;
      setMessages((prev) => prev.slice(0, -1));
      setInput(clean);
      Alert.alert(
        '對話發送失敗',
        err instanceof Error ? err.message : '請檢查網絡或稍後重試。'
      );
    } finally {
      if (epoch === chatEpochRef.current) {
        setLoading(false);
      }
    }
  };

  return (
    <Card style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <Ionicons name="chatbubbles-outline" size={16} color={colors.primaryDark} />
          <Text style={styles.title}>隨身 AI 聊兩句</Text>
          {lastModel && (
            <View style={styles.modelPill}>
              <Text style={styles.modelPillText}>{lastModel}</Text>
            </View>
          )}
        </View>
        {messages.length > 0 && (
          <Pressable
            disabled={loading}
            style={loading ? { opacity: 0.45 } : undefined}
            onPress={() => {
              if (loading) return;
              hapticSelection();
              chatEpochRef.current += 1;
              setMessages([]);
            }}
            hitSlop={8}
          >
            <Text style={styles.clearText}>清空</Text>
          </Pressable>
        )}
      </View>

      <Text style={styles.subText}>
        已自動帶入上方區間數據，像日常聊天一樣簡短回覆（保留最近 6 輪記憶 · 極省額度）。
      </Text>

      {messages.length === 0 ? (
        <View style={styles.chipRow}>
          {QUICK_QUESTIONS.map((q) => (
            <Pressable
              key={q}
              style={styles.quickChip}
              onPress={() => {
                hapticSelection();
                sendQuestion(q);
              }}
            >
              <Text style={styles.quickChipText}>{q}</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={styles.thread}>
          {messages.map((msg, idx) => {
            const isUser = msg.role === 'user';
            return (
              <View
                key={`${idx}-${msg.role}`}
                style={[styles.bubble, isUser ? styles.userBubble : styles.aiBubble]}
              >
                <Text style={[styles.bubbleText, isUser && styles.userBubbleText]}>
                  {msg.content}
                </Text>
              </View>
            );
          })}
          {loading && (
            <View style={[styles.bubble, styles.aiBubble, styles.typingBubble]}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.typingText}>回覆中...</Text>
            </View>
          )}
        </View>
      )}

      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder="隨便問一句，例如：今晚還剩點熱量吃什麼？"
          placeholderTextColor={colors.textMuted}
          editable={!loading}
          returnKeyType="send"
          onSubmitEditing={() => sendQuestion(input)}
        />
        <Pressable
          style={[styles.sendBtn, (!input.trim() || loading) && styles.sendBtnDisabled]}
          disabled={!input.trim() || loading}
          onPress={() => sendQuestion(input)}
        >
          <Ionicons name="send" size={15} color={colors.textInverse} />
        </Pressable>
      </View>
    </Card>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: { marginBottom: Spacing.lg, gap: 10 },
    headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    titleWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', flex: 1 },
    title: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
    modelPill: { backgroundColor: colors.primaryLight, paddingHorizontal: 7, paddingVertical: 2, borderRadius: Radius.full },
    modelPillText: { fontSize: 10, fontWeight: '700', color: colors.primaryDark },
    clearText: { fontSize: 12, fontWeight: '700', color: colors.textMuted },
    subText: { fontSize: 11.5, color: colors.textMuted, lineHeight: 16 },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    quickChip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    quickChipText: { fontSize: 11.5, fontWeight: '600', color: colors.textSecondary },
    thread: { gap: 8, paddingVertical: 2 },
    bubble: { maxWidth: '88%', paddingHorizontal: 11, paddingVertical: 8, borderRadius: Radius.md },
    userBubble: { alignSelf: 'flex-end', backgroundColor: colors.primary },
    aiBubble: { alignSelf: 'flex-start', backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.borderSubtle },
    bubbleText: { fontSize: 13, color: colors.textPrimary, lineHeight: 19 },
    userBubbleText: { color: colors.textInverse, fontWeight: '600' },
    typingBubble: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    typingText: { fontSize: 12, color: colors.textSecondary },
    inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    input: {
      flex: 1,
      height: 40,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: Radius.md,
      paddingHorizontal: 12,
      fontSize: 13,
      color: colors.textPrimary,
    },
    sendBtn: {
      width: 40,
      height: 40,
      borderRadius: Radius.md,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sendBtnDisabled: { opacity: 0.45 },
  });
