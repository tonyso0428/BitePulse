import type { FoodItem, NutritionFacts } from '../types/models.ts';

export type OrderModifierDishType =
  | 'rice'
  | 'noodle'
  | 'burger'
  | 'meat'
  | 'drink'
  | 'none';

export interface OrderModifierOption {
  id: string;
  label: string;
  /** 簡短營養變化標註，方便在點餐膠囊上預覽 */
  hint?: string;
  /** 絕對營養增量（負值為扣減、正值為加配） */
  delta?: Partial<NutritionFacts>;
  /** 按比例扣減糖分（飲品少甜/微甜/走甜專用，如 -0.3 代表減 30% 糖與對應熱量） */
  sugarRatioDelta?: number;
}

export interface OrderModifierGroup {
  id: string;
  title: string;
  selectionMode: 'single' | 'multi';
  /** 單選組的預設無變更選項 ID */
  defaultOptionId?: string;
  options: OrderModifierOption[];
}

/**
 * 根據食物名稱與分類，自動辨識其港式點餐客製類型（無需修改 6,500+ 條現有資料）
 */
export function detectDishType(food: FoodItem): OrderModifierDishType {
  const text = `${food.name_tc} ${food.name_sc} ${food.category} ${food.name_en}`.toLowerCase();

  // 1. 飲品優先判斷（咖啡 / 奶茶 / 手搖 / 梳打 / 茶飲）
  if (
    /(咖啡|奶茶|拿鐵|星冰樂|梳打|茶飲|鴛鴦|檸茶|檸檬茶|抹茶|芭菲|latte|coffee|tea|soda|frappuccino|drink|飲料|飲品)/.test(
      text
    ) &&
    !/(飯|麵|粉|飽|堡|雞|扒|飯糰)/.test(text)
  ) {
    return 'drink';
  }

  // 2. 飯類（紅米飯 / 焗飯 / 煲仔飯 / 丼飯 / 兩餸飯 / 燒味飯 / 炒飯）
  if (
    /(紅米飯|白飯|煲仔飯|焗飯|丼|兩餸飯|炒飯|海南雞飯|叉燒飯|切雞飯|雞皇飯|蘑菇飯|配飯|配白飯|雞胸飯|rice|donburi|claypot)/.test(
      text
    ) &&
    !/(飯糰|珍珠堡|onigiri)/.test(text)
  ) {
    return 'rice';
  }

  // 3. 麵粉 / 米線 / 意粉 / 湯粉類
  if (
    /(米線|通粉|意粉|意麵|長通粉|撈麵|湯河|瀨粉|烏冬|拉麵|蕎麥麵|炒麵|米粉|拌麵|noodle|pasta|mixian|ramen|soba|udon)/.test(
      text
    )
  ) {
    return 'noodle';
  }

  // 4. 漢堡 / 潛艇堡 / 三文治 / Bagel / 捲餅類
  if (
    /(漢堡|飽|潛艇堡|三文治|貝果|bagel|意式包|雞肉卷|捲餅|burger|sub|sandwich|wrap|mcmuffin|mcgriddles|twister|ciabatta)/.test(
      text
    ) &&
    !/(湯包|小籠包|叉燒包|菠蘿包)/.test(text)
  ) {
    return 'burger';
  }

  // 5. 燒味 / 扒類 / 炸雞 / 單點肉類
  if (
    /(燒雞|炸雞|脆雞|麥炸雞|雞胸|雞扒|雞翼|豬扒|牛扒|燒味|貴妃雞|醬香雞|燒鵝|叉燒|雜扒|chicken|steak|pork chop|grill)/.test(
      text
    )
  ) {
    return 'meat';
  }

  return 'none';
}

/**
 * 依據菜品類型返回對應的港式手機點餐客製選項組
 */
export function getOrderModifierGroups(food: FoodItem): OrderModifierGroup[] {
  const type = detectDishType(food);
  const isRedRice = /紅米|糙米|red rice/i.test(`${food.name_tc} ${food.name_en}`);

  if (type === 'rice') {
    return [
      {
        id: 'rice_portion',
        title: '飯量選擇',
        selectionMode: 'single',
        defaultOptionId: 'rice_normal',
        options: [
          { id: 'rice_normal', label: '正常飯' },
          {
            id: 'rice_less',
            label: '少飯',
            hint: '-95 kcal',
            delta: {
              calories: -95,
              carbs: -21,
              protein: -1.8,
              fat: -0.5,
              fiber: isRedRice ? -0.9 : -0.2,
            },
          },
          {
            id: 'rice_half',
            label: '半飯',
            hint: '-160 kcal',
            delta: {
              calories: -160,
              carbs: -35,
              protein: -3.0,
              fat: -0.8,
              fiber: isRedRice ? -1.5 : -0.4,
            },
          },
          {
            id: 'rice_to_veg',
            label: '走飯轉灼菜',
            hint: '-275 kcal',
            delta: {
              calories: -275,
              carbs: -60,
              protein: -5.0,
              fat: -1.2,
              fiber: 3.0,
            },
          },
          {
            id: 'rice_more',
            label: '多飯',
            hint: '+125 kcal',
            delta: {
              calories: 125,
              carbs: 28,
              protein: 2.4,
              fat: 0.6,
              fiber: isRedRice ? 1.2 : 0.3,
            },
          },
        ],
      },
      {
        id: 'rice_custom',
        title: '做法與加配（可多選）',
        selectionMode: 'multi',
        options: [
          {
            id: 'no_sauce',
            label: '走汁 / 另上',
            hint: '-75 kcal',
            delta: { calories: -75, fat: -5.0, carbs: -6.0, sodium: -380, sugar: -2.5 },
          },
          {
            id: 'no_skin',
            label: '走皮',
            hint: '-95 kcal',
            delta: { calories: -95, fat: -9.5, protein: -2.0, sodium: -120 },
          },
          ...(!isRedRice
            ? [
                {
                  id: 'to_red_rice',
                  label: '轉紅米飯',
                  hint: '+2g 纖維',
                  delta: { fiber: 2.0 },
                },
              ]
            : []),
          {
            id: 'add_boiled_egg',
            label: '+ 烚蛋',
            hint: '+6.3g 蛋白',
            delta: { calories: 72, protein: 6.3, fat: 4.8, carbs: 0.6, sodium: 65 },
          },
          {
            id: 'add_chicken_breast',
            label: '+ 雞胸',
            hint: '+28g 蛋白',
            delta: { calories: 145, protein: 28, fat: 3.0, carbs: 1.0, sodium: 240 },
          },
        ],
      },
    ];
  }

  if (type === 'noodle') {
    return [
      {
        id: 'noodle_portion',
        title: '麵量選擇',
        selectionMode: 'single',
        defaultOptionId: 'noodle_normal',
        options: [
          { id: 'noodle_normal', label: '正常麵' },
          {
            id: 'noodle_less',
            label: '少麵 / 少米線',
            hint: '-85 kcal',
            delta: { calories: -85, carbs: -19, protein: -1.5 },
          },
          {
            id: 'noodle_to_sprouts',
            label: '轉芽菜底',
            hint: '-220 kcal',
            delta: { calories: -220, carbs: -48, protein: -3.5, fiber: 2.5 },
          },
          {
            id: 'noodle_more',
            label: '加底',
            hint: '+115 kcal',
            delta: { calories: 115, carbs: 26, protein: 2.0 },
          },
        ],
      },
      {
        id: 'noodle_custom',
        title: '湯底與加配（可多選）',
        selectionMode: 'multi',
        options: [
          {
            id: 'no_drink_soup',
            label: '唔飲湯',
            hint: '-650mg 鈉',
            delta: { calories: -45, fat: -3.0, sodium: -650 },
          },
          {
            id: 'clear_soup',
            label: '轉清湯',
            hint: '-65 kcal',
            delta: { calories: -65, fat: -5.5, sodium: -350 },
          },
          {
            id: 'no_fat_meat',
            label: '走肥肉 / 走炸醬',
            hint: '-110 kcal',
            delta: { calories: -110, fat: -10.5, sodium: -220 },
          },
          {
            id: 'add_egg',
            label: '+ 烚蛋/溏心蛋',
            hint: '+6.3g 蛋白',
            delta: { calories: 72, protein: 6.3, fat: 4.8, carbs: 0.6, sodium: 65 },
          },
        ],
      },
    ];
  }

  if (type === 'burger') {
    return [
      {
        id: 'burger_custom',
        title: '點餐客製（可多選）',
        selectionMode: 'multi',
        options: [
          {
            id: 'no_mayo',
            label: '走醬',
            hint: '-80 kcal',
            delta: { calories: -80, fat: -8.0, carbs: -2.0, sodium: -150, sugar: -1.2 },
          },
          {
            id: 'no_cheese',
            label: '走芝士',
            hint: '-70 kcal',
            delta: { calories: -70, fat: -5.5, protein: -4.0, sodium: -220 },
          },
          {
            id: 'lettuce_wrap',
            label: '走包轉生菜',
            hint: '-155 kcal',
            delta: { calories: -155, carbs: -29, protein: -5.0, fiber: 1.5, sodium: -260 },
          },
          {
            id: 'add_fried_egg',
            label: '+ 加蛋',
            hint: '+6.5g 蛋白',
            delta: { calories: 85, protein: 6.5, fat: 6.0, carbs: 0.8, sodium: 90 },
          },
        ],
      },
    ];
  }

  if (type === 'meat') {
    return [
      {
        id: 'meat_custom',
        title: '做法客製（可多選）',
        selectionMode: 'multi',
        options: [
          {
            id: 'no_skin',
            label: '走皮',
            hint: '-90 kcal',
            delta: { calories: -90, fat: -9.0, protein: -2.0, sodium: -110 },
          },
          {
            id: 'no_sauce',
            label: '走汁 / 走薑蓉',
            hint: '-85 kcal',
            delta: { calories: -85, fat: -7.5, carbs: -3.5, sodium: -320, sugar: -2.0 },
          },
          {
            id: 'lean_cut',
            label: '轉全瘦',
            hint: '-75 kcal',
            delta: { calories: -75, fat: -8.0 },
          },
          {
            id: 'add_boiled_egg',
            label: '+ 烚蛋',
            hint: '+6.3g 蛋白',
            delta: { calories: 72, protein: 6.3, fat: 4.8, carbs: 0.6, sodium: 65 },
          },
        ],
      },
    ];
  }

  if (type === 'drink') {
    return [
      {
        id: 'drink_sweetness',
        title: '甜度選擇',
        selectionMode: 'single',
        defaultOptionId: 'sweet_normal',
        options: [
          { id: 'sweet_normal', label: '正常甜' },
          { id: 'sweet_less', label: '少甜 (-30%糖)', sugarRatioDelta: -0.3 },
          { id: 'sweet_light', label: '微甜 (-60%糖)', sugarRatioDelta: -0.6 },
          { id: 'sweet_zero', label: '走甜 / 無糖', sugarRatioDelta: -1.0 },
        ],
      },
      {
        id: 'drink_milk',
        title: '奶類與配料（可多選）',
        selectionMode: 'multi',
        options: [
          {
            id: 'skim_milk',
            label: '轉脫脂奶',
            hint: '-45 kcal',
            delta: { calories: -45, fat: -5.0 },
          },
          {
            id: 'no_cream',
            label: '走奶蓋 / 走忌廉',
            hint: '-115 kcal',
            delta: { calories: -115, fat: -9.5, carbs: -7.5, sugar: -7.5 },
          },
        ],
      },
    ];
  }

  return [];
}

export interface AdjustedNutritionResult {
  nutrition: NutritionFacts;
  deltaCalories: number;
  deltaCarbs: number;
  deltaProtein: number;
  deltaSodium: number;
  activeLabels: string[];
}

/**
 * 將用戶點選的客製選項安全套用到基礎營養數值上（含防負數與合理上限保護）
 */
export function applyOrderModifiers(
  base: NutritionFacts,
  groups: OrderModifierGroup[],
  selectedOptionIds: string[],
  servingMultiplier = 1
): AdjustedNutritionResult {
  const scale = Number.isFinite(servingMultiplier) && servingMultiplier > 0 ? servingMultiplier : 1;
  const selectedSet = new Set(selectedOptionIds);
  const activeOptions: OrderModifierOption[] = [];

  for (const group of groups) {
    for (const opt of group.options) {
      if (selectedSet.has(opt.id) && opt.id !== group.defaultOptionId) {
        activeOptions.push(opt);
      }
    }
  }

  if (activeOptions.length === 0) {
    return {
      nutrition: { ...base },
      deltaCalories: 0,
      deltaCarbs: 0,
      deltaProtein: 0,
      deltaSodium: 0,
      activeLabels: [],
    };
  }

  let calories = base.calories;
  let protein = base.protein;
  let carbs = base.carbs;
  let fat = base.fat;
  let fiber = base.fiber;
  let sodium = base.sodium;
  let sugar = base.sugar;

  for (const opt of activeOptions) {
    if (typeof opt.sugarRatioDelta === 'number' && base.sugar > 0) {
      const sugarDiff = base.sugar * opt.sugarRatioDelta; // 負數
      sugar += sugarDiff;
      carbs += sugarDiff;
      calories += sugarDiff * 4;
    }

    if (opt.delta) {
      // 對負向扣減加入比例保護，並按份數倍率 (scale) 等比縮放固定增減量
      const safeAdd = (cur: number, orig: number, d: number | undefined, maxCutRatio: number) => {
        if (!d) return cur;
        const scaledDelta = d * scale;
        if (scaledDelta < 0) {
          const maxAllowedCut = orig * maxCutRatio;
          return cur - Math.min(Math.abs(scaledDelta), maxAllowedCut);
        }
        return cur + scaledDelta;
      };

      calories = safeAdd(calories, base.calories, opt.delta.calories, 0.72);
      protein = safeAdd(protein, base.protein, opt.delta.protein, 0.55);
      carbs = safeAdd(carbs, base.carbs, opt.delta.carbs, 0.85);
      fat = safeAdd(fat, base.fat, opt.delta.fat, 0.75);
      fiber = safeAdd(fiber, base.fiber, opt.delta.fiber, 0.7);
      sodium = safeAdd(sodium, base.sodium, opt.delta.sodium, 0.65);
      sugar = safeAdd(sugar, base.sugar, opt.delta.sugar, 0.9);
    }
  }

  const r1 = (v: number) => Math.max(0, Math.round(v * 10) / 10);
  const finalNutrition: NutritionFacts = {
    calories: Math.max(0, Math.round(calories)),
    protein: r1(protein),
    carbs: r1(carbs),
    fat: r1(fat),
    fiber: r1(fiber),
    sodium: Math.max(0, Math.round(sodium)),
    sugar: r1(sugar),
  };

  return {
    nutrition: finalNutrition,
    deltaCalories: finalNutrition.calories - Math.round(base.calories),
    deltaCarbs: Math.round((finalNutrition.carbs - base.carbs) * 10) / 10,
    deltaProtein: Math.round((finalNutrition.protein - base.protein) * 10) / 10,
    deltaSodium: finalNutrition.sodium - Math.round(base.sodium),
    activeLabels: activeOptions.map((o) => o.label.replace(/\s*\([^)]*\)/g, '')),
  };
}
