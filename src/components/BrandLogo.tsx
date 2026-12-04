import React from 'react';
import { Image, ImageSourcePropType, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

interface BrandImageEntry {
  source: ImageSourcePropType;
  /** 若圖片帶底色則用滿版圓角裁切，去背圖則留白邊居中 */
  framed?: boolean;
}

const BRAND_IMAGES: Record<string, BrandImageEntry> = {
  // 透明去背 PNG Logo
  '麥當勞 HK': { source: require('@/assets/brands/mcdonalds.png') },
  'KFC HK': { source: require('@/assets/brands/kfc.png') },
  'Subway HK': { source: require('@/assets/brands/subway.png') },
  'Pizza Hut HK': { source: require('@/assets/brands/pizzahut.png') },
  '7-Eleven': { source: require('@/assets/brands/seveneleven.png') },
  'OK便利店': { source: require('@/assets/brands/circlek.png') },
  'Five Guys HK': { source: require('@/assets/brands/fiveguys.png') },
  '壽司郎 HK': { source: require('@/assets/brands/sushiro.png') },
  '吉野家 HK': { source: require('@/assets/brands/yoshinoya.png') },
  'Mos Burger HK': { source: require('@/assets/brands/mosburger.png') },
  '可口可樂': { source: require('@/assets/brands/cocacola.png') },
  '雪碧 Sprite': { source: require('@/assets/brands/sprite.png') },
  'Red Bull': { source: require('@/assets/brands/redbull.png') },
  'Monster': { source: require('@/assets/brands/monster.png') },
  '雀巢 Nestle': { source: require('@/assets/brands/nestle.png') },
  '日清 Nissin': { source: require('@/assets/brands/nissin.png') },
  '卡樂B Calbee': { source: require('@/assets/brands/calbee.png') },
  '明治 Meiji': { source: require('@/assets/brands/meiji.png') },
  '麒麟 Kirin': { source: require('@/assets/brands/kirin.png') },

  // 香港及亞洲連鎖官方圖標（圓角精緻框）
  'Starbucks HK': { source: require('@/assets/brands/starbucks.png'), framed: true },
  '譚仔三哥': { source: require('@/assets/brands/tamjaisamgor.png'), framed: true },
  '大家樂': { source: require('@/assets/brands/cafedecoral.png'), framed: true },
  '大快活': { source: require('@/assets/brands/fairwood.png'), framed: true },
  '美心MX': { source: require('@/assets/brands/maxims.png'), framed: true },
  '元氣壽司': { source: require('@/assets/brands/genkisushi.png'), framed: true },
  '一粥麵': { source: require('@/assets/brands/supersuper.png'), framed: true },
  '南記粉麵': { source: require('@/assets/brands/namkee.jpg'), framed: true },
  '霸王茶姬': { source: require('@/assets/brands/chagee.png'), framed: true },
  '喜茶': { source: require('@/assets/brands/heytea.png'), framed: true },
  '維他奶 Vitasoy': { source: require('@/assets/brands/vitasoy.png'), framed: true },
  '維他 Vita': { source: require('@/assets/brands/vitasoy.png'), framed: true },
  '伊藤園': { source: require('@/assets/brands/itoen.png'), framed: true },
  '維記': { source: require('@/assets/brands/kowloondairy.png'), framed: true },
};

interface BrandBadgeMeta {
  bg: string;
  fg: string;
  label?: string;
  icon?: keyof typeof Ionicons.glyphMap;
}

const BRAND_BADGES: Record<string, BrandBadgeMeta> = {
  'Pacific Coffee': { bg: '#7F1D1D', fg: '#FFFFFF', icon: 'cafe-outline' },
  '譚仔雲南米線': { bg: '#DC2626', fg: '#FFFFFF', label: '譚仔' },
  '薩莉亞 HK': { bg: '#16A34A', fg: '#FFFFFF', label: '薩莉亞' },
  '太興': { bg: '#C2410C', fg: '#FFFFFF', label: '太興' },
  '敏華冰廳': { bg: '#9A3412', fg: '#FFFFFF', label: '敏華' },
  '天仁茗茶': { bg: '#15803D', fg: '#FFFFFF', label: '天仁' },
  '手搖茶飲': { bg: '#D97706', fg: '#FFFFFF', icon: 'wine-outline' },
  '寶礦力': { bg: '#0284C7', fg: '#FFFFFF', label: 'POCARI' },
  '道地 Tao Ti': { bg: '#16A34A', fg: '#FFFFFF', label: '道地' },
  '淳茶舍': { bg: '#047857', fg: '#FFFFFF', label: '淳茶舍' },
  '津路': { bg: '#B45309', fg: '#FFFFFF', label: '津路' },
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
  const entry = BRAND_IMAGES[brand];
  if (entry) {
    const radius = Math.round(size * 0.26);
    if (entry.framed) {
      return (
        <View
          style={[
            styles.framedWrap,
            { width: size, height: size, borderRadius: radius },
          ]}
        >
          <Image
            source={entry.source}
            style={{ width: size * 0.88, height: size * 0.88, borderRadius: Math.round(radius * 0.7) }}
            resizeMode="contain"
          />
        </View>
      );
    }
    return (
      <View style={[styles.imageWrap, { width: size, height: size }]}>
        <Image
          source={entry.source}
          style={{ width: size * 0.88, height: size * 0.88 }}
          resizeMode="contain"
        />
      </View>
    );
  }

  const meta = BRAND_BADGES[brand];
  const bg = meta?.bg ?? '#10B981';
  const fg = meta?.fg ?? '#FFFFFF';
  const shortLabel = meta?.label ?? brand.slice(0, 2);
  const fontSize =
    shortLabel.length >= 4
      ? Math.max(9, size * 0.22)
      : shortLabel.length === 3
      ? Math.max(10, size * 0.25)
      : Math.max(12, size * 0.32);

  return (
    <View
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.26),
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
  },
  framedWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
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
