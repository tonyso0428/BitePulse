import React, { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/src/components/Card';
import {
  cancelAutoCloudSync,
  loginCloudAccount,
  logoutCloudAccount,
  normalizeCloudSyncUrl,
  pullCloudBackup,
  pushCloudBackup,
  registerCloudAccount,
} from '@/src/services/cloudSync';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { type DbMutationOptions } from '@/src/db/database';
import { UserProfile } from '@/src/types/models';

interface CloudSyncSectionProps {
  profile: UserProfile;
  patchProfile: (
    patch: Partial<Omit<UserProfile, 'id' | 'updated_at'>>,
    options?: DbMutationOptions
  ) => Promise<void>;
  bootstrap: () => Promise<void>;
  onNotice: (msg: string) => void;
}

export function CloudSyncSection({
  profile,
  patchProfile,
  bootstrap,
  onNotice,
}: CloudSyncSectionProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [cloudUrl, setCloudUrl] = useState(
    profile.cloud_sync_url ??
      (profile.ai_provider === 'invite_proxy' && profile.ai_base_url
        ? normalizeCloudSyncUrl(profile.ai_base_url)
        : '')
  );
  const [cloudUsernameInput, setCloudUsernameInput] = useState(profile.cloud_username ?? '');
  const [cloudPasswordInput, setCloudPasswordInput] = useState('');
  const [cloudBusy, setCloudBusy] = useState(false);

  const handleCloudAuth = async (mode: 'login' | 'register') => {
    if (cloudBusy) return;
    const cleanUrl = normalizeCloudSyncUrl(cloudUrl);
    if (!cleanUrl.startsWith('http')) {
      Alert.alert('請輸入中轉網址', '請輸入你部署的 Cloudflare Worker 網址（以 https:// 開頭）。');
      return;
    }
    if (!cloudUsernameInput.trim() || !cloudPasswordInput) {
      Alert.alert('請填寫帳號密碼', '請輸入帳號與至少 6 位密碼。');
      return;
    }

    setCloudBusy(true);
    try {
      const auth =
        mode === 'register'
          ? await registerCloudAccount(cleanUrl, cloudUsernameInput.trim(), cloudPasswordInput)
          : await loginCloudAccount(cleanUrl, cloudUsernameInput.trim(), cloudPasswordInput);

      await patchProfile(
        {
          cloud_sync_url: cleanUrl,
          cloud_username: auth.username,
          cloud_auth_token: auth.token,
          cloud_last_sync_at: auth.lastSyncAt,
        },
        { skipCloudSync: true }
      );
      setCloudPasswordInput('');

      if (mode === 'login' && auth.recordCount > 0) {
        Alert.alert(
          `歡迎回來 @${auth.username}`,
          `偵測到雲端已有 ${auth.recordCount} 條歷史記錄，是否立即還原到這台手機？`,
          [
            {
              text: '稍後再說',
              style: 'cancel',
              onPress: () => onNotice(`✓ 已登入雲端帳號 @${auth.username}`),
            },
            {
              text: '立即還原雲端資料',
              onPress: async () => {
                try {
                  const pulled = await pullCloudBackup(cleanUrl, auth.token);
                  await bootstrap();
                  onNotice(
                    `✓ 已從雲端還原 ${pulled.imported?.foodLogs ?? 0} 條飲食、${pulled.imported?.workoutLogs ?? 0} 條運動與 ${pulled.imported?.weightLogs ?? 0} 條體重！`
                  );
                } catch (err) {
                  Alert.alert('還原失敗', err instanceof Error ? err.message : '請稍後重試');
                }
              },
            },
          ]
        );
      } else {
        const pushed = await pushCloudBackup(cleanUrl, auth.token);
        await bootstrap();
        onNotice(
          `✓ 已${mode === 'register' ? '註冊並' : ''}開啟雲端自動同步（已備份 ${pushed.recordCount} 條記錄）`
        );
      }
    } catch (err) {
      Alert.alert(
        mode === 'register' ? '註冊失敗' : '登入失敗',
        err instanceof Error ? err.message : '請檢查網路與 Worker 網址是否正確。'
      );
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCloudPushNow = async () => {
    if (!profile.cloud_sync_url || !profile.cloud_auth_token || cloudBusy) return;
    setCloudBusy(true);
    try {
      const res = await pushCloudBackup(profile.cloud_sync_url, profile.cloud_auth_token);
      await bootstrap();
      onNotice(`✓ 已同步 ${res.recordCount} 條記錄至 Cloudflare D1 雲端！`);
    } catch (err) {
      Alert.alert('雲端備份失敗', err instanceof Error ? err.message : '請檢查網路連線');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCloudPullNow = () => {
    if (!profile.cloud_sync_url || !profile.cloud_auth_token || cloudBusy) return;
    Alert.alert(
      '確認從雲端還原？',
      '將會把雲端最新備份合併還原至本機（同 ID 自動更新不重複，本機今日新記錄亦會保留），確定繼續嗎？',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '確定還原',
          onPress: async () => {
            if (!profile.cloud_sync_url || !profile.cloud_auth_token) return;
            setCloudBusy(true);
            try {
              const res = await pullCloudBackup(profile.cloud_sync_url, profile.cloud_auth_token);
              if (!res.hasSnapshot) {
                Alert.alert('雲端尚無備份', '請先在舊手機點擊「立即備份到雲端」。');
              } else {
                await bootstrap();
                onNotice(
                  `✓ 已從雲端還原 ${res.imported?.foodLogs ?? 0} 條飲食、${res.imported?.workoutLogs ?? 0} 條運動與 ${res.imported?.weightLogs ?? 0} 條體重！`
                );
              }
            } catch (err) {
              Alert.alert('還原失敗', err instanceof Error ? err.message : '請檢查網路連線');
            } finally {
              setCloudBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleCloudLogout = async () => {
    cancelAutoCloudSync();
    if (profile.cloud_sync_url && profile.cloud_auth_token) {
      await logoutCloudAccount(profile.cloud_sync_url, profile.cloud_auth_token);
    }
    await patchProfile(
      {
        cloud_username: null,
        cloud_auth_token: null,
        cloud_last_sync_at: null,
      },
      { skipCloudSync: true }
    );
    onNotice('已登出雲端帳號（本機資料仍完整保留）');
  };

  return (
    <Card style={styles.card}>
      {profile.cloud_auth_token && profile.cloud_username ? (
        <>
          <View style={styles.banner}>
            <Text style={styles.bannerText}>
              ✓ 已登入雲端帳號：@{profile.cloud_username}（自動靜默備份已開啟）
            </Text>
          </View>
          <Text style={styles.aboutText}>
            伺服器：{profile.cloud_sync_url}
            {'\n'}
            上次同步：
            {profile.cloud_last_sync_at
              ? new Date(profile.cloud_last_sync_at).toLocaleString()
              : '尚未同步'}
          </Text>
          <Text style={styles.hintText}>
            每次修改身體資料、記錄飲食、運動、體重或飲水後 4 秒，App 會自動在背景把資料備份到你的 Cloudflare D1 雲端資料庫。換新手機或安裝新版 APK 時，登入同一個帳號即可一鍵完整還原！
          </Text>

          <Pressable
            style={[styles.primaryBtn, cloudBusy && { opacity: 0.6 }]}
            disabled={cloudBusy}
            onPress={handleCloudPushNow}
          >
            <Text style={styles.primaryBtnText}>
              {cloudBusy ? '同步處理中...' : '立即備份到雲端'}
            </Text>
          </Pressable>

          <Pressable
            style={[styles.importToggleBtn, { marginTop: 10 }, cloudBusy && { opacity: 0.6 }]}
            disabled={cloudBusy}
            onPress={handleCloudPullNow}
          >
            <Ionicons name="cloud-download-outline" size={16} color={colors.primaryDark} />
            <Text style={styles.importToggleText}>從雲端還原到這台手機</Text>
          </Pressable>

          <Pressable
            style={[styles.secondaryBtn, { marginTop: 12, alignSelf: 'center' }]}
            onPress={handleCloudLogout}
          >
            <Text style={styles.secondaryBtnText}>登出雲端帳號</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Text style={styles.aboutSubheading}>開啟 Cloudflare D1 免費雲端備份</Text>
          <Text style={styles.aboutText}>
            登入後，你的身體資料（含體脂率）、飲食、運動、體重、打卡天數與自訂食物將自動同步至個人專屬雲端空間，換手機或升級不同簽名 APK 永不遺失資料。
          </Text>

          <Text style={styles.fieldLabel}>Cloudflare Worker 雲端網址</Text>
          <TextInput
            style={styles.input}
            value={cloudUrl}
            onChangeText={setCloudUrl}
            placeholder="https://bitepulse-ai-proxy.your-subdomain.workers.dev"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={styles.fieldLabel}>帳號（3–40 位英數字或 Email）</Text>
          <TextInput
            style={styles.input}
            value={cloudUsernameInput}
            onChangeText={setCloudUsernameInput}
            placeholder="例如：alex_hk"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={styles.fieldLabel}>密碼（至少 6 位，雲端以 PBKDF2 加密存儲）</Text>
          <TextInput
            style={styles.input}
            value={cloudPasswordInput}
            onChangeText={setCloudPasswordInput}
            placeholder="輸入密碼"
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
          />

          <View style={styles.backupBtnRow}>
            <Pressable
              style={[styles.exportBtn, cloudBusy && { opacity: 0.6 }]}
              disabled={cloudBusy}
              onPress={() => handleCloudAuth('login')}
            >
              <Ionicons name="log-in-outline" size={16} color={colors.textInverse} />
              <Text style={styles.exportBtnText}>{cloudBusy ? '連線中...' : '登入帳號'}</Text>
            </Pressable>
            <Pressable
              style={[styles.importToggleBtn, cloudBusy && { opacity: 0.6 }]}
              disabled={cloudBusy}
              onPress={() => handleCloudAuth('register')}
            >
              <Ionicons name="person-add-outline" size={16} color={colors.primaryDark} />
              <Text style={styles.importToggleText}>註冊新帳號</Text>
            </Pressable>
          </View>
        </>
      )}
    </Card>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: { marginBottom: Spacing.lg },
    banner: {
      backgroundColor: colors.primaryLight,
      borderRadius: Radius.md,
      padding: 12,
      marginBottom: Spacing.md,
    },
    bannerText: { fontSize: 13, fontWeight: '700', color: colors.primaryDark },
    fieldLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
      marginTop: Spacing.sm,
      marginBottom: 6,
    },
    hintText: { fontSize: 12, color: colors.primaryDark, marginTop: 6, lineHeight: 18 },
    aboutSubheading: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: 6,
    },
    aboutText: { fontSize: 13, color: colors.textSecondary, lineHeight: 21 },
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
    primaryBtn: {
      marginTop: Spacing.md,
      backgroundColor: colors.primary,
      borderRadius: Radius.md,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryBtnText: { fontSize: 14, fontWeight: '700', color: colors.textInverse },
    secondaryBtn: {
      height: 42,
      paddingHorizontal: 14,
      borderRadius: Radius.md,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryBtnText: { fontSize: 13, fontWeight: '700', color: colors.primaryDark },
    backupBtnRow: { flexDirection: 'row', gap: 10, marginTop: Spacing.md },
    exportBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.primary,
      height: 44,
      borderRadius: Radius.md,
    },
    exportBtnText: { fontSize: 13, fontWeight: '700', color: colors.textInverse },
    importToggleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.primaryLight,
      height: 44,
      paddingHorizontal: 14,
      borderRadius: Radius.md,
    },
    importToggleText: { fontSize: 13, fontWeight: '700', color: colors.primaryDark },
  });
