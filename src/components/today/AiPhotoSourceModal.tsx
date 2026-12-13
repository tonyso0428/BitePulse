import React, { useMemo } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { hapticLight, hapticMedium } from '@/src/utils/haptics';

export type AiPhotoLaunchMode = 'photo' | 'ocr';

interface AiPhotoSourceModalProps {
  visible: boolean;
  mode: AiPhotoLaunchMode;
  onClose: () => void;
}

export function AiPhotoSourceModal({ visible, mode, onClose }: AiPhotoSourceModalProps) {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const isOcr = mode === 'ocr';

  const handleLaunch = (launch: 'camera' | 'library' | 'none') => {
    if (launch === 'none') {
      hapticLight();
    } else {
      hapticMedium();
    }
    onClose();
    if (launch === 'none') {
      router.push({ pathname: '/ai-assistant', params: { mode } });
    } else {
      router.push({ pathname: '/ai-assistant', params: { mode, launch } });
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>{isOcr ? 'AI 營養標籤 OCR' : 'AI 拍照識餐'}</Text>
              <Text style={styles.subtitle}>
                {isOcr
                  ? '選擇拍攝包裝背面營養表，或從相冊載入圖片'
                  : '選擇圖片來源（返回後將留在 AI 營養助手頁面）'}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.twoBtnRow}>
            <Pressable
              style={({ pressed }) => [styles.primaryOption, pressed && styles.pressed]}
              onPress={() => handleLaunch('camera')}
            >
              <View style={styles.iconCircleCamera}>
                <Ionicons name="camera" size={24} color={colors.textInverse} />
              </View>
              <Text style={styles.primaryOptionTitle}>相機現在拍</Text>
              <Text style={styles.primaryOptionSub}>開啟相機即時拍攝</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [styles.secondaryOption, pressed && styles.pressed]}
              onPress={() => handleLaunch('library')}
            >
              <View style={styles.iconCircleGallery}>
                <Ionicons name="images" size={24} color={colors.primaryDark} />
              </View>
              <Text style={styles.secondaryOptionTitle}>從相冊選擇</Text>
              <Text style={styles.secondaryOptionSub}>選取手機現有照片</Text>
            </Pressable>
          </View>

          <Pressable
            style={({ pressed }) => [styles.assistantLinkBtn, pressed && styles.pressed]}
            onPress={() => handleLaunch('none')}
          >
            <Ionicons name="sparkles" size={16} color={colors.primaryDark} />
            <Text style={styles.assistantLinkText}>
              直接進入 AI 營養助手（可先填備註／切換分析強度）
            </Text>
            <Ionicons name="chevron-forward" size={15} color={colors.primaryDark} />
          </Pressable>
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
      gap: 14,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 10,
    },
    title: { fontSize: 17, fontWeight: '800', color: colors.textPrimary },
    subtitle: { fontSize: 12, fontWeight: '500', color: colors.textSecondary, marginTop: 3 },
    twoBtnRow: { flexDirection: 'row', gap: 10 },
    pressed: { transform: [{ scale: 0.97 }], opacity: 0.92 },
    primaryOption: {
      flex: 1,
      backgroundColor: colors.primary,
      borderRadius: Radius.lg,
      paddingVertical: 18,
      paddingHorizontal: 12,
      alignItems: 'center',
      gap: 6,
    },
    iconCircleCamera: {
      width: 44,
      height: 44,
      borderRadius: Radius.full,
      backgroundColor: 'rgba(255,255,255,0.22)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 2,
    },
    primaryOptionTitle: { fontSize: 15, fontWeight: '800', color: colors.textInverse },
    primaryOptionSub: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textInverse,
      opacity: 0.88,
    },
    secondaryOption: {
      flex: 1,
      backgroundColor: colors.primaryLight,
      borderRadius: Radius.lg,
      borderWidth: 1,
      borderColor: colors.primary,
      paddingVertical: 18,
      paddingHorizontal: 12,
      alignItems: 'center',
      gap: 6,
    },
    iconCircleGallery: {
      width: 44,
      height: 44,
      borderRadius: Radius.full,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 2,
    },
    secondaryOptionTitle: { fontSize: 15, fontWeight: '800', color: colors.primaryDark },
    secondaryOptionSub: { fontSize: 11, fontWeight: '600', color: colors.textSecondary },
    assistantLinkBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.surfaceMuted,
      borderRadius: Radius.md,
      paddingVertical: 11,
      paddingHorizontal: 12,
    },
    assistantLinkText: {
      flex: 1,
      fontSize: 12,
      fontWeight: '700',
      color: colors.primaryDark,
    },
  });
