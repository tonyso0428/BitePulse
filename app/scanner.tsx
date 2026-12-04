import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Colors, Radius, Spacing } from '@/src/theme/tokens';

/**
 * 独立全屏条码扫描页骨架
 * Phase 1 下一步将接入 expo-camera 实时扫码 + Open Food Facts 多源查询 + 按份/100g 切换
 */
export default function ScannerScreen() {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.topBar}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color={Colors.textInverse} />
          <Text style={styles.backText}>{t('scanner.back')}</Text>
        </Pressable>
        <Text style={styles.title}>{t('scanner.title')}</Text>
        <View style={{ width: 64 }} />
      </View>

      <View style={styles.viewfinderWrap}>
        <View style={styles.viewfinderFrame}>
          <Ionicons name="barcode-outline" size={64} color={Colors.primary} />
        </View>
        <Text style={styles.hintText}>{t('scanner.hint')}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
    padding: Spacing.lg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  backText: {
    color: Colors.textInverse,
    fontSize: 15,
    fontWeight: '600',
  },
  title: {
    color: Colors.textInverse,
    fontSize: 17,
    fontWeight: '700',
  },
  viewfinderWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
  },
  viewfinderFrame: {
    width: 260,
    height: 170,
    borderRadius: Radius.lg,
    borderWidth: 2,
    borderColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
  },
  hintText: {
    color: '#CBD5E1',
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 24,
    lineHeight: 20,
  },
});
