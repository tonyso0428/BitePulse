import { FoodItem } from '@/src/types/models';

export interface DietaryExclusionPreset {
  id: string;
  label: string;
  emoji: string;
  keywords: string[];
}

export interface DietaryExclusionsState {
  presetIds: string[];
  customKeywords: string[];
}

export type RecommendationTab = 'all' | 'gym' | 'convenience' | 'light';

export interface RecommendedFoodResult {
  food: FoodItem;
  reasonTag: string;
  score: number;
}

export const DIETARY_EXCLUSION_PRESETS: DietaryExclusionPreset[] = [
  {
    id: 'seafood',
    label: '海鮮過敏 / 不吃海鮮',
    emoji: '🦐',
    keywords: [
      '蝦', '虾', '蟹', '魚', '鱼', '三文魚', '吞拿', '鰻', '带子', '帶子', '魷魚', '墨魚',
      '八爪魚', '蜆', '蠔', '蚝', '貝', '贝', '鮑魚', '龍蝦', '海鮮', '海鲜', '壽司', '寿司',
      '刺身', '魚蛋', '魚片', '魚柳', '魚扒', '魚腩', '蟹柳', '蟹籽', '帆立貝', '鯖魚', '鯛魚',
      '鮮蝦', '明太子', '鱈魚', '海苔', '紫菜', '花膠', '瑤柱',
      'shrimp', 'prawn', 'crab', 'fish', 'salmon', 'tuna', 'seafood', 'sushi', 'sashimi',
      'oyster', 'squid', 'scallop', 'lobster', 'eel', 'calamari', 'filet-o-fish',
    ],
  },
  {
    id: 'beef',
    label: '不吃牛肉',
    emoji: '🐄',
    keywords: [
      '牛', '肥牛', '牛腩', '牛扒', '牛肉', '牛丸', '牛筋', '牛舌', '和牛', '巨無霸', '足三両',
      '漢堡扒', 'beef', 'steak', 'wagyu', 'brisket', 'big mac', 'quarter pounder',
    ],
  },
  {
    id: 'pork',
    label: '不吃豬肉',
    emoji: '🐖',
    keywords: [
      '豬', '猪', '豚', '叉燒', '燒肉', '煙肉', '培根', '火腿', '午餐肉', '腸仔', '香腸',
      '豬柳', '豬扒', '排骨', '腩肉', '肉鬆', '燒賣',
      'pork', 'bacon', 'ham', 'sausage', 'char siu', 'tonkotsu',
    ],
  },
  {
    id: 'nuts',
    label: '堅果 / 花生過敏',
    emoji: '🥜',
    keywords: [
      '花生', '堅果', '坚果', '杏仁', '核桃', '腰果', '開心果', '榛子', '沙嗲', '麻醬', '芝麻',
      'nut', 'peanut', 'almond', 'walnut', 'cashew', 'pistachio', 'hazelnut', 'satay',
    ],
  },
  {
    id: 'dairy',
    label: '奶類 / 乳糖不耐',
    emoji: '🥛',
    keywords: [
      '奶', '芝士', '起司', '忌廉', '奶油', '牛油', '乳酪', '優格', '雪糕', '拿鐵', '鮮奶',
      '奶茶', '芝芝', '瑪奇朵', '白醬', '忌廉湯',
      'milk', 'cheese', 'cream', 'butter', 'yogurt', 'latte', 'cappuccino', 'ice cream', 'dairy',
    ],
  },
  {
    id: 'egg',
    label: '蛋類過敏',
    emoji: '🥚',
    keywords: [
      '蛋', '滑蛋', '炒蛋', '烚蛋', '溫泉蛋', '溏心蛋', '蛋沙律', '蛋撻', '奄列', '玉子',
      'egg', 'omelette', 'mayo', '蛋黃醬', '沙律醬',
    ],
  },
  {
    id: 'spicy',
    label: '不吃辣 / 戒辛辣',
    emoji: '🌶️',
    keywords: [
      '辣', '麻辣', '酸辣', '糊辣', '泡椒', '水煮', '咖喱', '咖哩', '冬蔭功', '譚仔', '三哥',
      'spicy', 'mala', 'chili', 'chilli', 'curry', 'hot',
    ],
  },
  {
    id: 'gluten',
    label: '麩質 / 戒麵粉',
    emoji: '🌾',
    keywords: [
      '麵', '面', '飽', '包', '漢堡', '烏冬', '拉麵', '意粉', '通粉', '多士', '餅', '蛋糕',
      '披薩', 'pizza', 'pasta', 'bread', 'burger', 'noodle', 'udon', 'ramen', 'wheat', 'toast', 'bun', 'wrap',
    ],
  },
];

export function parseDietaryExclusions(raw: string | null | undefined): DietaryExclusionsState {
  if (!raw) return { presetIds: [], customKeywords: [] };
  try {
    const parsed = JSON.parse(raw) as Partial<DietaryExclusionsState>;
    return {
      presetIds: Array.isArray(parsed.presetIds)
        ? parsed.presetIds.filter((x): x is string => typeof x === 'string')
        : [],
      customKeywords: Array.isArray(parsed.customKeywords)
        ? parsed.customKeywords.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : [],
    };
  } catch {
    return { presetIds: [], customKeywords: [] };
  }
}

export function serializeDietaryExclusions(state: DietaryExclusionsState): string {
  return JSON.stringify({
    presetIds: Array.from(new Set(state.presetIds)),
    customKeywords: Array.from(
      new Set(state.customKeywords.map((k) => k.trim()).filter(Boolean))
    ),
  });
}

function buildExcludedKeywordList(exclusions: DietaryExclusionsState): string[] {
  const list: string[] = [];
  for (const preset of DIETARY_EXCLUSION_PRESETS) {
    if (exclusions.presetIds.includes(preset.id)) {
      list.push(...preset.keywords);
    }
  }
  for (const kw of exclusions.customKeywords) {
    const clean = kw.trim();
    if (clean) list.push(clean);
  }
  return list.map((k) => k.toLowerCase());
}

function matchesAnyKeyword(food: FoodItem, lowerKeywords: string[]): boolean {
  if (lowerKeywords.length === 0) return false;
  const haystack = [
    food.name_tc,
    food.name_sc,
    food.name_en,
    food.brand_or_chain ?? '',
    food.category,
  ]
    .join(' ')
    .toLowerCase();

  return lowerKeywords.some((kw) => haystack.includes(kw));
}

function matchesTab(food: FoodItem, tab: RecommendationTab): boolean {
  if (tab === 'all') return true;
  const brand = (food.brand_or_chain ?? '').toLowerCase();
  const cat = (food.category ?? '').toLowerCase();
  const name = `${food.name_tc} ${food.name_en}`.toLowerCase();

  if (tab === 'gym') {
    const proteinDensity = food.calories > 0 ? (food.protein * 4) / food.calories : 0;
    return (
      food.protein >= 22 ||
      proteinDensity >= 0.28 ||
      cat.includes('健身') ||
      cat.includes('gym') ||
      name.includes('雞胸') ||
      name.includes('紅米') ||
      name.includes('蛋白')
    );
  }
  if (tab === 'convenience') {
    return (
      brand.includes('7-eleven') ||
      brand.includes('ok便利') ||
      brand.includes('circle k') ||
      brand.includes('donki') ||
      cat.includes('便利店')
    );
  }
  // light
  return food.calories <= 320;
}

/**
 * 0 延遲本地智能推薦引擎：
 * 1. 嚴格過濾所有過敏原與忌口關鍵字
 * 2. 控制熱量不超過剩餘額度（若剩餘極低則放寬至 220 kcal 輕食）
 * 3. 依「蛋白質缺口匹配度 + 蛋白密度 + 合理鈉含量」綜合排序
 */
export function filterAndRankRecommendations(params: {
  pool: FoodItem[];
  remainingCalories: number;
  remainingProtein: number;
  exclusions: DietaryExclusionsState;
  tab: RecommendationTab;
  limit?: number;
}): { items: RecommendedFoodResult[]; excludedCount: number } {
  const { pool, remainingCalories, remainingProtein, exclusions, tab, limit = 15 } = params;
  const lowerKeywords = buildExcludedKeywordList(exclusions);
  const effectiveMaxCal = remainingCalories >= 160 ? remainingCalories : 220;

  let excludedCount = 0;
  const scored: RecommendedFoodResult[] = [];

  for (const food of pool) {
    if (matchesAnyKeyword(food, lowerKeywords)) {
      excludedCount += 1;
      continue;
    }
    if (food.calories > effectiveMaxCal) continue;
    if (!matchesTab(food, tab)) continue;

    const proteinDensity = food.calories > 0 ? (food.protein * 100) / food.calories : 0;
    const proteinCoverage =
      remainingProtein > 0 ? Math.min(1, food.protein / remainingProtein) : 0.5;
    const calFit =
      effectiveMaxCal > 0
        ? 1 - Math.abs(food.calories - effectiveMaxCal * 0.72) / effectiveMaxCal
        : 0.5;
    const sodiumPenalty = food.sodium > 1500 ? -18 : food.sodium > 1000 ? -6 : 4;
    const fiberBonus = food.fiber >= 4 ? 6 : 0;

    const score =
      proteinDensity * 4.5 +
      proteinCoverage * 26 +
      calFit * 18 +
      sodiumPenalty +
      fiberBonus +
      (food.is_pinned ? 5 : 0);

    let reasonTag = '均衡之選';
    if (food.protein >= 30 && food.calories <= 650) {
      reasonTag = `高蛋白 ${food.protein}g · 增肌減脂首選`;
    } else if (proteinDensity >= 7) {
      reasonTag = `超高蛋白密度 · 補蛋白首選`;
    } else if (food.calories <= 220 && food.protein >= 10) {
      reasonTag = '低卡高蛋白輕食';
    } else if (
      (food.brand_or_chain ?? '').includes('7-Eleven') ||
      (food.brand_or_chain ?? '').includes('OK便利店')
    ) {
      reasonTag = '便利店即買即食';
    } else if (food.sodium <= 650) {
      reasonTag = '低鈉少負擔';
    }

    scored.push({ food, reasonTag, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return {
    items: scored.slice(0, limit),
    excludedCount,
  };
}
