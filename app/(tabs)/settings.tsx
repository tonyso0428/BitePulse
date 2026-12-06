import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { AiMenuDiscoveryModal } from '@/src/components/AiMenuDiscoveryModal';
import { Card } from '@/src/components/Card';
import { getTotalFoodCount } from '@/src/db/database';
import { AI_PROVIDER_PRESETS, hasConfiguredAIKey, resolveAIConfig } from '@/src/services/ai';
import {
  checkAppUpdate,
  getCurrentAppVersion,
  openAppUpdateDownload,
} from '@/src/services/appUpdater';
import { openHealthConnectAppSettings } from '@/src/services/healthConnect';
import { syncRemoteFoodPacks } from '@/src/services/packUpdater';
import { calculateDailyTargets } from '@/src/services/tdee';
import { useAppStore } from '@/src/stores/useAppStore';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { ActivityLevel, AppLanguage, ThemeMode } from '@/src/types/models';

const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedentary: '久坐',
  light: '輕度活動',
  moderate: '中度活動',
  active: '經常運動',
  very_active: '高強度訓練',
};

const LANG_ORDER: AppLanguage[] = ['zh-HK', 'zh-CN', 'en'];
const LANG_NAMES: Record<AppLanguage, string> = {
  'zh-HK': '繁體中文（香港）',
  'zh-CN': '简体中文',
  en: 'English',
};

const THEME_ORDER: ThemeMode[] = ['system', 'light', 'dark'];

interface MenuRowProps {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  title: string;
  subtitle: string;
  onPress: () => void;
  rightNode?: React.ReactNode;
  isLast?: boolean;
  colors: ThemeColors;
}

function MenuRow({
  icon,
  iconColor,
  title,
  subtitle,
  onPress,
  rightNode,
  isLast = false,
  colors,
}: MenuRowProps) {
  return (
    <Pressable
      style={[
        menuStyles.row,
        !isLast && { borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
      ]}
      onPress={onPress}
    >
      <View style={[menuStyles.iconWrap, { backgroundColor: `${iconColor}18` }]}>
        <Ionicons name={icon} size={19} color={iconColor} />
      </View>
      <View style={menuStyles.textWrap}>
        <Text style={[menuStyles.title, { color: colors.textPrimary }]}>{title}</Text>
        <Text style={[menuStyles.subtitle, { color: colors.textSecondary }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      {rightNode ?? <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />}
    </Pressable>
  );
}

const menuStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 12,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
});

export default function ProfileScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, themeMode } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const profile = useAppStore((s) => s.profile);
  const checkInStats = useAppStore((s) => s.checkInStats);
  const workoutLogs = useAppStore((s) => s.workoutLogs);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const setThemeMode = useAppStore((s) => s.setThemeMode);
  const syncWatchWorkout = useAppStore((s) => s.syncWatchWorkout);

  const [foodCount, setFoodCount] = useState(0);
  const [syncingPacks, setSyncingPacks] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [showAiDiscovery, setShowAiDiscovery] = useState(false);

  const loadFoodCount = useCallback(async () => {
    const count = await getTotalFoodCount();
    setFoodCount(count);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadFoodCount();
    }, [loadFoodCount])
  );

  const workoutBurned = useMemo(
    () => workoutLogs.reduce((sum, w) => sum + w.calories_burned, 0),
    [workoutLogs]
  );

  const targets = useMemo(() => {
    if (!profile) return null;
    return calculateDailyTargets(profile, workoutBurned);
  }, [profile, workoutBurned]);

  if (!profile || !targets) return null;

  const displayName = profile.nickname?.trim() || 'BitePulse 用戶';
  const avatarChar = displayName.slice(0, 1).toUpperCase();
  const aiConfig = resolveAIConfig(profile);
  const aiConfigured = hasConfiguredAIKey(profile);

  const handleCycleTheme = () => {
    const idx = THEME_ORDER.indexOf(themeMode);
    const next = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    setThemeMode(next);
  };

  const handleCycleLanguage = () => {
    const idx = LANG_ORDER.indexOf(profile.language);
    const next = LANG_ORDER[(idx + 1) % LANG_ORDER.length];
    setLanguage(next);
  };

  const handleSyncFoodPacks = async () => {
    if (syncingPacks) return;
    setSyncingPacks(true);
    try {
      const summary = await syncRemoteFoodPacks();
      setFoodCount(summary.totalFoodsInDb);
      Alert.alert('食物庫更新完成', summary.message);
    } catch (err) {
      Alert.alert(
        '檢查更新失敗',
        err instanceof Error ? err.message : '無法連線至雲端食物庫，請稍後重試。'
      );
    } finally {
      setSyncingPacks(false);
    }
  };

  const handleHealthConnect = async () => {
    const res = await syncWatchWorkout({ silent: false });
    if (res.status === 'unsupported') {
      Alert.alert('Health Connect', res.message, [
        { text: '知道了', style: 'cancel' },
        {
          text: '開啟健康連線設定',
          onPress: () => openHealthConnectAppSettings(),
        },
      ]);
      return;
    }
    if (res.status === 'no_data') {
      Alert.alert('Health Connect', res.message);
      return;
    }
    if (res.status === 'unchanged') {
      Alert.alert(
        '今日步數已記錄',
        `今日手錶數據（${res.stepsToday.toLocaleString()} 步 · ${res.caloriesBurned} kcal）已經記錄，暫無新變化，無需重複寫入。\n\n已開啟每 3 小時自動同步。`
      );
      return;
    }
    if (res.status === 'updated') {
      const prevStepStr =
        res.prevSteps != null ? `${res.prevSteps.toLocaleString()} 步 → ` : '';
      Alert.alert(
        '已覆蓋更新今日手錶數據',
        `偵測到最新步數，已自動覆蓋舊記錄：\n${prevStepStr}${res.stepsToday.toLocaleString()} 步（${res.prevCalories ?? 0} → ${res.caloriesBurned} kcal）\n\n每 3 小時將自動靜默同步。`
      );
      return;
    }
    Alert.alert(
      '手錶同步成功',
      `已記錄今日手錶數據：${res.stepsToday.toLocaleString()} 步 · ${res.caloriesBurned} kcal。\n\n已啟用每 3 小時自動同步，步數變化時將自動覆蓋更新。`
    );
  };

  const healthSyncSubtitle = useMemo(() => {
    if (!profile.health_auto_sync_enabled) {
      return '紅米手錶 / 小米運動健康（防重複覆蓋 · 每 3 小時自動同步）';
    }
    if (!profile.health_last_sync_at) {
      return '已啟用每 3 小時自動同步 · 點擊立即同步';
    }
    const d = new Date(profile.health_last_sync_at);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `每 3 小時自動同步 · 上次同步 ${hh}:${mm}`;
  }, [profile.health_auto_sync_enabled, profile.health_last_sync_at]);

  const handleCheckAppUpdate = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const info = await checkAppUpdate();
      if (info.hasUpdate) {
        Alert.alert(
          `發現新版本 v${info.latestVersion}`,
          `${info.releaseNotes ? `${info.releaseNotes}\n\n` : ''}目前版本：v${info.currentVersion}\n點擊下方按鈕將直接下載最新 APK 覆蓋安裝（資料完整保留）。`,
          [
            { text: '稍後再說', style: 'cancel' },
            {
              text: '立即下載新版 APK',
              onPress: () => openAppUpdateDownload(info.downloadUrl),
            },
          ]
        );
      } else {
        Alert.alert('已是最新版本', `目前安裝的 BitePulse v${info.currentVersion} 已是最新版本！`);
      }
    } catch (err) {
      Alert.alert(
        '檢查更新失敗',
        err instanceof Error ? err.message : '無法連接 GitHub 更新伺服器，請稍後重試。'
      );
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.pageTitle}>{t('tabs.settings')}</Text>

        {/* 顶部个人档案 + 5 格自动打卡成就卡片 */}
        <Card style={styles.heroCard} padded={false}>
          <Pressable
            style={styles.heroTop}
            onPress={() =>
              router.push({ pathname: '/profile-setting', params: { section: 'body' } })
            }
          >
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{avatarChar}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.nameRow}>
                <Text style={styles.nickname}>{displayName}</Text>
                <Ionicons name="pencil-outline" size={14} color={colors.textMuted} />
              </View>
              <Text style={styles.goalSub}>
                {t(`settings.goals.${profile.goal_type}`)} · {profile.current_weight_kg} kg →{' '}
                {profile.target_weight_kg} kg
              </Text>
            </View>
          </Pressable>

          <View style={styles.streakDivider} />

          <View style={styles.streakRow}>
            <View style={styles.streakCell}>
              <Ionicons name="flame" size={16} color={colors.accent} />
              <Text style={styles.streakNum}>{checkInStats.currentStreak}</Text>
              <Text style={styles.streakLabel}>連續</Text>
            </View>
            <View style={styles.streakCell}>
              <Ionicons name="trophy" size={16} color={colors.carbs} />
              <Text style={styles.streakNum}>{checkInStats.longestStreak}</Text>
              <Text style={styles.streakLabel}>最長</Text>
            </View>
            <View style={styles.streakCell}>
              <Ionicons name="calendar" size={16} color={colors.protein} />
              <Text style={styles.streakNum}>{checkInStats.totalDays}</Text>
              <Text style={styles.streakLabel}>累計天數</Text>
            </View>
            <View style={styles.streakCell}>
              <Ionicons name="restaurant" size={16} color={colors.primary} />
              <Text style={styles.streakNum}>{checkInStats.totalLogs}</Text>
              <Text style={styles.streakLabel}>記錄次數</Text>
            </View>
            <View style={styles.streakCell}>
              <Ionicons name="radio-button-on" size={16} color={colors.fat} />
              <Text style={styles.streakNum}>{targets.calories}</Text>
              <Text style={styles.streakLabel}>今日配額</Text>
            </View>
          </View>
        </Card>

        {/* 分组一：身體與目標 */}
        <Text style={styles.groupTitle}>身體與目標</Text>
        <Card style={styles.groupCard} padded={false}>
          <MenuRow
            icon="person-outline"
            iconColor={colors.primary}
            title="編輯身體資料"
            subtitle={`${profile.height_cm}cm · ${profile.current_weight_kg}kg · ${ACTIVITY_LABELS[profile.activity_level]}`}
            onPress={() =>
              router.push({ pathname: '/profile-setting', params: { section: 'body' } })
            }
            colors={colors}
          />
          <MenuRow
            icon="disc-outline"
            iconColor={colors.accent}
            title="營養與運動目標"
            subtitle={`${t(`settings.goals.${profile.goal_type}`)} · 運動折算 ${Math.round(profile.workout_calorie_ratio * 100)}% · 飲水 ${profile.daily_water_goal_ml}ml`}
            onPress={() =>
              router.push({ pathname: '/profile-setting', params: { section: 'goals' } })
            }
            colors={colors}
          />
          <MenuRow
            icon="watch-outline"
            iconColor={colors.protein}
            title="Health Connect 裝置聯動"
            subtitle={healthSyncSubtitle}
            onPress={handleHealthConnect}
            isLast
            colors={colors}
          />
        </Card>

        {/* 分组二：AI 與食物庫 */}
        <Text style={styles.groupTitle}>AI 與食物庫</Text>
        <Card style={styles.groupCard} padded={false}>
          <MenuRow
            icon="sparkles-outline"
            iconColor={colors.sodium}
            title="AI 營養引擎設定"
            subtitle={
              aiConfigured
                ? `${AI_PROVIDER_PRESETS[aiConfig.provider].label} · ${aiConfig.model}`
                : '尚未設定 API Key（點此配置）'
            }
            onPress={() =>
              router.push({ pathname: '/profile-setting', params: { section: 'ai' } })
            }
            colors={colors}
          />
          <MenuRow
            icon="cloud-download-outline"
            iconColor={colors.primary}
            title="雲端食物庫熱更新"
            subtitle={`本地已收錄 ${foodCount} 項 · 點擊同步最新香港餐廳分包`}
            onPress={handleSyncFoodPacks}
            rightNode={
              syncingPacks ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : undefined
            }
            colors={colors}
          />
          <MenuRow
            icon="search-circle-outline"
            iconColor={colors.accent}
            title="AI 聯網搜尋香港餐廳新品"
            subtitle="按 SOP 即時搜尋近 2 個月限定新品並自動去重入庫"
            onPress={() => setShowAiDiscovery(true)}
            isLast
            colors={colors}
          />
        </Card>

        {/* 分组三：偏好設定 */}
        <Text style={styles.groupTitle}>偏好設定</Text>
        <Card style={styles.groupCard} padded={false}>
          <MenuRow
            icon="contrast-outline"
            iconColor={colors.carbs}
            title={t('settings.themeSection')}
            subtitle={`${t(`settings.themes.${themeMode}`)}（點擊切換）`}
            onPress={handleCycleTheme}
            colors={colors}
          />
          <MenuRow
            icon="globe-outline"
            iconColor={colors.protein}
            title={t('settings.languageSection')}
            subtitle={`${LANG_NAMES[profile.language]}（點擊切換）`}
            onPress={handleCycleLanguage}
            colors={colors}
          />
          <MenuRow
            icon="cloud-upload-outline"
            iconColor={colors.primary}
            title="雲端帳號與自動同步"
            subtitle={
              profile.cloud_auth_token && profile.cloud_username
                ? `已登入 @${profile.cloud_username} · 換機自動備份已啟用`
                : '未登入 · 啟用 Cloudflare D1 換機不遺失資料'
            }
            onPress={() =>
              router.push({ pathname: '/profile-setting', params: { section: 'cloud' } })
            }
            colors={colors}
          />
          <MenuRow
            icon="save-outline"
            iconColor={colors.primaryDark}
            title="本地備份與 Excel 匯出"
            subtitle="JSON 備份還原 / 多工作表 .xlsx 匯出"
            onPress={() =>
              router.push({ pathname: '/profile-setting', params: { section: 'backup' } })
            }
            isLast
            colors={colors}
          />
        </Card>

        {/* 分组四：關於與更新 */}
        <Text style={styles.groupTitle}>資訊與更新</Text>
        <Card style={styles.groupCard} padded={false}>
          <MenuRow
            icon="arrow-up-circle-outline"
            iconColor={colors.primary}
            title="檢查 App 版本更新"
            subtitle={`目前版本 v${getCurrentAppVersion()} · 支援 App 內直接下載新版 APK`}
            onPress={handleCheckAppUpdate}
            rightNode={
              checkingUpdate ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : undefined
            }
            colors={colors}
          />
          <MenuRow
            icon="book-outline"
            iconColor={colors.textSecondary}
            title="數據來源與版本資訊"
            subtitle={`BitePulse v${getCurrentAppVersion()} · Open Food Facts (ODbL) / CFS`}
            onPress={() =>
              router.push({ pathname: '/profile-setting', params: { section: 'about' } })
            }
            isLast
            colors={colors}
          />
        </Card>
      </ScrollView>

      <AiMenuDiscoveryModal
        visible={showAiDiscovery}
        onClose={() => setShowAiDiscovery(false)}
        onImported={() => {
          loadFoodCount();
        }}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: Spacing.lg,
      paddingBottom: 36,
    },
    pageTitle: {
      fontSize: 22,
      fontWeight: '800',
      color: colors.textPrimary,
      marginBottom: Spacing.md,
    },
    heroCard: {
      marginBottom: Spacing.lg,
      overflow: 'hidden',
    },
    heroTop: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: Spacing.lg,
      gap: 14,
    },
    avatar: {
      width: 54,
      height: 54,
      borderRadius: Radius.full,
      backgroundColor: colors.primaryLight,
      borderWidth: 2,
      borderColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: {
      fontSize: 22,
      fontWeight: '800',
      color: colors.primaryDark,
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    nickname: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    goalSub: {
      fontSize: 13,
      color: colors.textSecondary,
      marginTop: 3,
    },
    streakDivider: {
      height: 1,
      backgroundColor: colors.borderSubtle,
    },
    streakRow: {
      flexDirection: 'row',
      paddingVertical: 14,
      paddingHorizontal: 8,
    },
    streakCell: {
      flex: 1,
      alignItems: 'center',
      gap: 3,
    },
    streakNum: {
      fontSize: 16,
      fontWeight: '800',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    streakLabel: {
      fontSize: 10,
      fontWeight: '600',
      color: colors.textMuted,
    },
    groupTitle: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textSecondary,
      marginBottom: 8,
      marginLeft: 4,
    },
    groupCard: {
      marginBottom: Spacing.lg,
      overflow: 'hidden',
    },
  });
