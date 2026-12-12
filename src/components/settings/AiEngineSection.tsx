import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/src/components/Card';
import { AI_PROVIDER_PRESETS } from '@/src/services/ai';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { AIProvider, UserProfile } from '@/src/types/models';

const PROVIDERS: AIProvider[] = [
  'invite_proxy',
  'qwen_intl',
  'qwen_hk',
  'qwen_cn',
  'custom_openai',
  'gemini',
];

interface AiEngineSectionProps {
  profile: UserProfile;
  patchProfile: (patch: Partial<Omit<UserProfile, 'id' | 'updated_at'>>) => Promise<void>;
  onNotice: (msg: string) => void;
}

export function AiEngineSection({ profile, patchProfile, onNotice }: AiEngineSectionProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [aiProvider, setAiProvider] = useState<AIProvider>(profile.ai_provider ?? 'qwen_intl');
  const [aiApiKey, setAiApiKey] = useState(profile.ai_api_key ?? profile.gemini_api_key ?? '');
  const [aiModel, setAiModel] = useState(
    profile.ai_model ?? AI_PROVIDER_PRESETS[profile.ai_provider ?? 'qwen_intl'].defaultModel
  );
  const [aiBaseUrl, setAiBaseUrl] = useState(profile.ai_base_url ?? '');
  const [inviteBundleText, setInviteBundleText] = useState('');
  const [showKeyText, setShowKeyText] = useState(false);

  useEffect(() => {
    const provider = profile.ai_provider ?? 'qwen_intl';
    setAiProvider(provider);
    setAiApiKey(profile.ai_api_key ?? profile.gemini_api_key ?? '');
    setAiModel(profile.ai_model ?? AI_PROVIDER_PRESETS[provider].defaultModel);
    setAiBaseUrl(profile.ai_base_url ?? '');
  }, [profile]);

  const handleSelectProvider = (next: AIProvider) => {
    setAiProvider(next);
    setAiModel(AI_PROVIDER_PRESETS[next].defaultModel);
    if (next !== 'custom_openai') {
      setAiBaseUrl('');
    }
  };

  const handleSave = async () => {
    const cleanKey = aiApiKey.trim() || null;
    await patchProfile({
      ai_provider: aiProvider,
      ai_api_key: cleanKey,
      gemini_api_key: aiProvider === 'gemini' ? cleanKey : profile.gemini_api_key,
      ai_model: aiModel.trim() || AI_PROVIDER_PRESETS[aiProvider].defaultModel,
      ai_base_url: aiProvider === 'gemini' ? null : aiBaseUrl.trim() || null,
    });
    onNotice('✓ AI 引擎設定已儲存');
  };

  return (
    <Card style={styles.card}>
      <Text style={styles.fieldLabel}>選擇 AI 供應商（親友推薦邀請碼模式，自用推薦阿里雲百煉）</Text>
      <View style={styles.chipRow}>
        {PROVIDERS.map((p) => {
          const active = aiProvider === p;
          return (
            <Pressable
              key={p}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => handleSelectProvider(p)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {AI_PROVIDER_PRESETS[p].label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.hintText}>{AI_PROVIDER_PRESETS[aiProvider].hint}</Text>

      {aiProvider === 'invite_proxy' && (
        <View style={{ marginBottom: 8 }}>
          <Text style={styles.fieldLabel}>一鍵貼上親友邀請字串（選填，免手動填網址）</Text>
          <View style={styles.inlineRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={inviteBundleText}
              onChangeText={setInviteBundleText}
              placeholder="BITEPULSE-INVITE|https://...|ALEX88"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => {
                const raw = inviteBundleText.trim();
                const parts = raw.split('|').map((s) => s.trim());
                if (parts.length >= 3 && parts[0].toUpperCase() === 'BITEPULSE-INVITE') {
                  setAiBaseUrl(parts[1]);
                  setAiApiKey(parts[2]);
                  setAiModel('qwen3.8-flash');
                  setInviteBundleText('');
                  onNotice('✓ 已自動解析中轉網址與邀請碼，請點擊下方「儲存 AI 設定」');
                } else {
                  Alert.alert(
                    '格式不正確',
                    '請貼上完整邀請字串，例如：\nBITEPULSE-INVITE|https://xxx.workers.dev/v1|ALEX88'
                  );
                }
              }}
            >
              <Text style={styles.secondaryBtnText}>解析</Text>
            </Pressable>
          </View>
        </View>
      )}

      <Text style={styles.fieldLabel}>
        {aiProvider === 'invite_proxy'
          ? '專屬邀請碼'
          : 'API Key（僅保存在本機 SQLite，匯出備份時自動脫敏）'}
      </Text>
      <View style={styles.inlineRow}>
        <TextInput
          style={[styles.input, { flex: 1 }]}
          value={aiApiKey}
          onChangeText={setAiApiKey}
          placeholder={
            aiProvider === 'invite_proxy'
              ? '輸入朋友給你的邀請碼（如 ALEX88）'
              : aiProvider.startsWith('qwen')
              ? '貼上阿里雲百煉 API Key (sk-...)'
              : '貼上你的 API Key'
          }
          placeholderTextColor={colors.textMuted}
          secureTextEntry={!showKeyText && aiProvider !== 'invite_proxy'}
          autoCapitalize={aiProvider === 'invite_proxy' ? 'characters' : 'none'}
          autoCorrect={false}
        />
        {aiProvider !== 'invite_proxy' && (
          <Pressable style={styles.eyeBtn} onPress={() => setShowKeyText((v) => !v)}>
            <Ionicons
              name={showKeyText ? 'eye-off-outline' : 'eye-outline'}
              size={18}
              color={colors.textSecondary}
            />
          </Pressable>
        )}
      </View>

      <Text style={styles.fieldLabel}>視覺模型名稱</Text>
      <TextInput
        style={styles.input}
        value={aiModel}
        onChangeText={setAiModel}
        placeholder="例如：qwen3.8-flash"
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
      />

      {aiProvider.startsWith('qwen') && (
        <View style={[styles.chipRow, { marginTop: 8 }]}>
          {['qwen3.8-flash', 'qwen3.8-plus', 'qwen-vl-plus'].map((m) => (
            <Pressable
              key={m}
              style={[styles.chip, aiModel === m && styles.chipActive]}
              onPress={() => setAiModel(m)}
            >
              <Text style={[styles.chipText, aiModel === m && styles.chipTextActive]}>{m}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {aiProvider !== 'gemini' && (
        <>
          <Text style={styles.fieldLabel}>
            {aiProvider === 'invite_proxy'
              ? 'Cloudflare Worker 中轉網址'
              : aiProvider === 'custom_openai'
              ? '自訂 Base URL'
              : '專屬空間 Base URL（選填，留空使用預設域名）'}
          </Text>
          <TextInput
            style={styles.input}
            value={aiBaseUrl}
            onChangeText={setAiBaseUrl}
            placeholder={AI_PROVIDER_PRESETS[aiProvider].baseUrl}
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </>
      )}

      <Pressable style={styles.primaryBtn} onPress={handleSave}>
        <Text style={styles.primaryBtnText}>儲存 AI 引擎設定</Text>
      </Pressable>
    </Card>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: { marginBottom: Spacing.lg },
    fieldLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
      marginTop: Spacing.sm,
      marginBottom: 6,
    },
    hintText: { fontSize: 12, color: colors.primaryDark, marginTop: 6, lineHeight: 18 },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      paddingHorizontal: 13,
      paddingVertical: 8,
      borderRadius: Radius.full,
      backgroundColor: colors.surfaceMuted,
    },
    chipActive: { backgroundColor: colors.primary },
    chipText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
      includeFontPadding: false,
    },
    chipTextActive: { color: colors.textInverse },
    inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
    input: {
      height: 42,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: Radius.md,
      paddingHorizontal: 10,
      fontSize: 14,
      color: colors.textPrimary,
    },
    secondaryBtn: {
      height: 42,
      paddingHorizontal: 14,
      borderRadius: Radius.md,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryBtnText: { fontSize: 13, fontWeight: '700', color: colors.primaryDark },
    eyeBtn: {
      width: 42,
      height: 42,
      borderRadius: Radius.md,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryBtn: {
      marginTop: Spacing.md,
      backgroundColor: colors.primary,
      borderRadius: Radius.md,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryBtnText: { fontSize: 14, fontWeight: '700', color: colors.textInverse },
  });
