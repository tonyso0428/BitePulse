import React, { useMemo } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { AiPhotoLaunchMode } from '@/src/components/today/AiPhotoSourceModal';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { hapticLight, hapticMedium } from '@/src/utils/haptics';

interface QuickFoodEntryModalProps {
  visible: boolean;
  onClose: () => void;
  onRequestAiPhoto?: (mode: AiPhotoLaunchMode) => void;
}

export function QuickFoodEntryModal({
  visible,
  onClose,
  onRequestAiPhoto,
}: QuickFoodEntryModalProps) {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <View style={styles.header}>
            <Text style={styles.title}>選擇記錄飲食方式</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>
          <View style={styles.grid}>
            <Pressable
              style={styles.tile}
              onPress={() => {
                hapticLight();
                onClose();
                router.push({ pathname: '/(tabs)/food', params: { tab: 'all' } });
              }}
            >
              <Ionicons name="search-outline" size={26} color={colors.primary} />
              <Text style={styles.tileTitle}>搜尋食物庫</Text>
              <Text style={styles.tileSub}>6,400+ 秒搜</Text>
            </Pressable>

            <Pressable
              style={styles.tile}
              onPress={() => {
                hapticLight();
                onClose();
                router.push('/scanner');
              }}
            >
              <Ionicons name="barcode-outline" size={26} color={colors.fat} />
              <Text style={styles.tileTitle}>條碼掃描</Text>
              <Text style={styles.tileSub}>按份 / 100g 切換</Text>
            </Pressable>

            <Pressable
              style={styles.tile}
              onPress={() => {
                hapticLight();
                onClose();
                router.push({ pathname: '/(tabs)/food', params: { tab: 'favorites' } });
              }}
            >
              <Ionicons name="star-outline" size={26} color={colors.carbs} />
              <Text style={styles.tileTitle}>我的收藏</Text>
              <Text style={styles.tileSub}>常吃清單秒記</Text>
            </Pressable>

            <Pressable
              style={styles.tile}
              onPress={() => {
                hapticMedium();
                onClose();
                if (onRequestAiPhoto) {
                  onRequestAiPhoto('photo');
                } else {
                  router.push({ pathname: '/ai-assistant', params: { mode: 'photo' } });
                }
              }}
            >
              <Ionicons name="camera-outline" size={26} color={colors.accent} />
              <Text style={styles.tileTitle}>AI 拍照識餐</Text>
              <Text style={styles.tileSub}>相機現在拍・從相冊選</Text>
            </Pressable>

            <Pressable
              style={[styles.tile, styles.tileWide]}
              onPress={() => {
                hapticMedium();
                onClose();
                if (onRequestAiPhoto) {
                  onRequestAiPhoto('ocr');
                } else {
                  router.push({ pathname: '/ai-assistant', params: { mode: 'ocr' } });
                }
              }}
            >
              <Ionicons name="document-text-outline" size={22} color={colors.sodium} />
              <View>
                <Text style={styles.tileTitle}>營養標籤 OCR 建檔</Text>
                <Text style={styles.tileSub}>相機現在拍或從相冊載入背面營養表</Text>
              </View>
            </Pressable>

            <Pressable
              style={[styles.tile, styles.tileWide]}
              onPress={() => {
                hapticLight();
                onClose();
                router.push('/ai-assistant');
              }}
            >
              <Ionicons name="sparkles-outline" size={22} color={colors.primaryDark} />
              <View>
                <Text style={styles.tileTitle}>打開 AI 營養助手</Text>
                <Text style={styles.tileSub}>拍照識餐・標籤 OCR・外食新品文字估算</Text>
              </View>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.62)',
      justifyContent: 'center',
      padding: Spacing.lg,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: Radius.xl,
      padding: Spacing.lg,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Spacing.md,
    },
    title: { fontSize: 17, fontWeight: '800', color: colors.textPrimary },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    tile: {
      width: '48%',
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.lg,
      paddingVertical: 18,
      paddingHorizontal: 12,
      alignItems: 'center',
      gap: 6,
    },
    tileWide: {
      width: '100%',
      flexDirection: 'row',
      justifyContent: 'flex-start',
      paddingHorizontal: 16,
      paddingVertical: 14,
      gap: 12,
    },
    tileTitle: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
    tileSub: { fontSize: 11, color: colors.textSecondary },
  });
