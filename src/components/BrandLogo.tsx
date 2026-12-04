import React from 'react';
import { Image, ImageSourcePropType, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Radius } from '@/src/theme/tokens';

const BRAND_IMAGES: Record<string, ImageSourcePropType> = {
  '麥當勞 HK': require('@/assets/brands/mcdonalds.png'),
  'KFC HK': require('@/assets/brands/kfc.png'),
  'Subway HK': require('@/assets/brands/subway.png'),
  'Pizza Hut HK': require('@/assets/brands/pizzahut.png'),
  '7-Eleven': require('@/assets/brands/seveneleven.png'),
  'OK便利店': require('@/assets/brands/circlek.png'),
  'Five Guys HK': require('@/assets/brands/fiveguys.png'),
  '壽司郎 HK': require('@/assets/brands/sushiro.png'),
  '吉野家 HK': require('@/assets/brands/yoshinoya.png'),
  'Mos Burger HK': require('@/assets/brands/mosburger.png'),
  '可口可樂': require('@/assets/brands/cocacola.png'),
  '雪碧 Sprite': require('@/assets/brands/sprite.png'),
  'Red Bull': require('@/assets/brands/redbull.png'),
  'Monster': require('@/assets/brands/monster.png'),
  '雀巢 Nestle': require('@/assets/brands/nestle.png'),
  '日清 Nissin': require('@/assets/brands/nissin.png'),
  '卡樂B Calbee': require('@/assets/brands/calbee.png'),
  '明治 Meiji': require('@/assets/brands/meiji.png'),
  '麒麟 Kirin': require('@/assets/brands/kirin.png'),
};

interface BrandBadgeMeta {
  bg: string;
  fg: string;
  label?: string;
  icon?: keyof typeof Ionicons.glyphMap;
}

const BRAND_BADGES: Record<string, BrandBadgeMeta> = {
  'Starbucks HK': { bg: '#00704A', fg: '#FFFFFF', icon: 'cafe' },
  'Pacific Coffee': { bg: '#7F1D1D', fg: '#FFFFFF', icon: 'cafe-outline' },
  '譚仔三哥': { bg: '#E11D48', fg: '#FFFFFF', label: '三哥' },
  '譚仔雲南米線': { bg: '#DC2626', fg: '#FFFFFF', label: '譚仔' },
  '大家樂': { bg: '#EA580C', fg: '#FFFFFF', label: '大家樂' },
  '大快活': { bg: '#F97316', fg: '#FFFFFF', label: '大快活' },
  '美心MX': { bg: '#B91C1C', fg: '#FFFFFF', label: 'MX' },
  '薩莉亞 HK': { bg: '#16A34A', fg: '#FFFFFF', label: '薩莉亞' },
  '元氣壽司': { bg: '#EAB308', fg: '#1F2937', label: '元氣' },
  '太興': { bg: '#C2410C', fg: '#FFFFFF', label: '太興' },
  '敏華冰廳': { bg: '#9A3412', fg: '#FFFFFF', label: '敏華' },
  '一粥麵': { bg: '#D97706', fg: '#FFFFFF', label: '一粥麵' },
  '南記粉麵': { bg: '#EF4444', fg: '#FFFFFF', label: '南記' },
  '天仁茗茶': { bg: '#15803D', fg: '#FFFFFF', label: '天仁' },
  '霸王茶姬': { bg: '#991B1B', fg: '#FFFFFF', label: '茶姬' },
  '喜茶': { bg: '#18181B', fg: '#FFFFFF', label: '喜茶' },
  '手搖茶飲': { bg: '#D97706', fg: '#FFFFFF', icon: 'wine-outline' },
  '維他奶 Vitasoy': { bg: '#15803D', fg: '#FFFFFF', label: '維他奶' },
  '維他 Vita': { bg: '#0284C7', fg: '#FFFFFF', label: '維他' },
  '寶礦力': { bg: '#0284C7', fg: '#FFFFFF', label: 'POCARI' },
  '道地 Tao Ti': { bg: '#16A34A', fg: '#FFFFFF', label: '道地' },
  '淳茶舍': { bg: '#047857', fg: '#FFFFFF', label: '淳茶舍' },
  '津路': { bg: '#B45309', fg: '#FFFFFF', label: '津路' },
  '伊藤園': { bg: '#166534', fg: '#FFFFFF', label: '伊藤園' },
  '維記': { bg: '#2563EB', fg: '#FFFFFF', label: '維記' },
  '兩餸飯': { bg: '#EA580C', fg: '#FFFFFF', icon: 'fast-food-outline' },
  '港式點心': { bg: '#D97706', fg: '#FFFFFF', label: '點心' },
  '港式糖水': { bg: '#EC4899', fg: '#FFFFFF', label: '糖水' },
  '街頭小食': { bg: '#F59E0B', fg: '#1F2937', label: '小食' },
  '生鮮蔬果': { bg: '#10B981', fg: '#FFFFFF', icon: 'leaf' },
  '基礎食材': { bg: '#0EA5E9', fg: '#FFFFFF', icon: 'nutrition' },
  '日本食品庫 (MEXT)': { bg: '#E11D48', fg: '#FFFFFF', label: 'JP' },
};

interface BrandLogoProps {
  brand: string;
  size?: number;
}

export function BrandLogo({ brand, size = 44 }: BrandLogoProps) {
  const imageSource = BRAND_IMAGES[brand];
  if (imageSource) {
    return (
      <View style={[styles.imageWrap, { width: size, height: size }]}>
        <Image
          source={imageSource}
          style={{ width: size * 0.86, height: size * 0.86 }}
          resizeMode="contain"
        />
      </View>
    );
  }

  const meta = BRAND_BADGES[brand];
  const bg = meta?.bg ?? '#10B981';
  const fg = meta?.fg ?? '#FFFFFF';
  const shortLabel = meta?.label ?? brand.slice(0, 2);
  const fontSize = shortLabel.length >= 4 ? Math.max(9, size * 0.22) : shortLabel.length === 3 ? Math.max(10, size * 0.25) : Math.max(12, size * 0.32);

  return (
    <View
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderRadius: size * 0.28,
          backgroundColor: bg,
        },
      ]}
    >
      {meta?.icon ? (
        <Ionicons name={meta.icon} size={Math.round(size * 0.5)} color={fg} />
      ) : (
        <Text
          style={[styles.badgeText, { color: fg, fontSize }]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {shortLabel}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  imageWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.md,
  },
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    fontWeight: '800',
    includeFontPadding: false,
    letterSpacing: -0.3,
  },
});
