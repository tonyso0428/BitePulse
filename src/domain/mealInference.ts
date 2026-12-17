import type { MealType } from '../types/models.ts';

export interface FoodMealHint {
  name?: string | null;
  category?: string | null;
  servingLabel?: string | null;
}

const SOLID_FOOD_EXCLUSION_RE =
  /(湯麵|汤面|湯粉|汤粉|米線|米线|拉麵|拉面|烏冬|乌冬|湯飯|汤饭|泡飯|泡饭|粥|漢堡|汉堡|三文治|三明治|雞蛋仔|鸡蛋仔|蛋糕|餅乾|饼干|麵包|面包|方包|吐司|多士|曲奇|沙律|沙拉|便當|便当|套餐|炒飯|炒饭|炒麵|炒面|飯糰|饭团|意粉|義大利麵|意大利面|燒味|烧味|點心|点心|腸粉|肠粉|煎餅|煎饼|飯$|饭$|麵$|面$|扒$|餐[（(]|餐$)/i;

const BEVERAGE_CATEGORY_RE =
  /(飲品|饮品|飲料|饮料|咖啡|茶飲|茶饮|手搖|手摇|奶茶|果汁|汽水|酒|drink|beverage|coffee|tea|juice|soda|smoothie)/i;

const BEVERAGE_NAME_RE =
  /(咖啡|美式|拿鐵|拿铁|卡布奇諾|摩卡|馥芮白|鮮奶|鲜奶|牛奶|純牛奶|纯牛奶|豆漿|豆浆|豆奶|燕麥奶|燕麦奶|杏仁奶|椰奶|奶茶|檸茶|柠茶|檸檬茶|柠檬茶|檸水|柠水|鴛鴦|鸳鸯|好立克|阿華田|美祿|美禄|綠茶|绿茶|紅茶|红茶|烏龍|乌龙|鐵觀音|铁观音|普洱|茉莉|玄米茶|抹茶拿鐵|冷泡茶|果茶|水果茶|茶王|氣泡水|气泡水|梳打|蘇打|苏打|可樂|可乐|雪碧|芬達|汽水|果汁|橙汁|蘋果汁|西瓜汁|椰青|椰子水|寶礦力|宝矿力|運動飲料|运动饮料|能量飲|能量饮|紅牛|红牛|益力多|養樂多|养乐多|乳酸菌飲|乳酪飲|酸奶飲|奶昔|冰沙|沙冰|啤酒|紅酒|白酒|清酒|燒酒|茶飲|茶饮|飲品|饮品|水$|coffee|latte|americano|cappuccino|mocha|espresso|matcha|milk\s*tea|boba|bubble\s*tea|lemon\s*tea|green\s*tea|black\s*tea|oolong|iced\s*tea|tea$|soy\s*milk|oat\s*milk|milk$|cola|coke|sprite|soda|juice|smoothie|shake|beer|wine|water$|drink|beverage)/i;

const BEVERAGE_SERVING_RE =
  /(\d+(?:\.\d+)?\s*(?:ml|毫升)(?![a-zA-Z])|(?:^|[\s(（])(?:1|一)\s*(?:杯|支|罐|瓶|cup|can|bottle)(?![a-zA-Z]))/i;

/**
 * 按當地時間自動推斷預設餐次：
 * - 05:00–10:59 早餐
 * - 11:00–14:59 午餐
 * - 15:00–16:59 加餐 / 飲品（下午茶）
 * - 17:00–21:59 晚餐
 * - 22:00–04:59 加餐 / 飲品（宵夜）
 */
export function inferMealTypeByTime(date: Date = new Date()): MealType {
  const hour = date.getHours();
  if (hour >= 5 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 15) return 'lunch';
  if (hour >= 17 && hour < 22) return 'dinner';
  return 'snack';
}

/**
 * 判斷食物是否屬於飲品（自動歸入「加餐 / 飲品」分組）
 */
export function isBeverageFood(input: FoodMealHint): boolean {
  const name = (input.name ?? '').trim();
  const category = (input.category ?? '').trim();
  const serving = (input.servingLabel ?? '').trim();

  if (name && SOLID_FOOD_EXCLUSION_RE.test(name)) {
    return false;
  }
  if (category && SOLID_FOOD_EXCLUSION_RE.test(category)) {
    return false;
  }
  if (category && BEVERAGE_CATEGORY_RE.test(category)) {
    return true;
  }
  if (name && BEVERAGE_NAME_RE.test(name)) {
    return true;
  }
  if (serving && BEVERAGE_SERVING_RE.test(serving)) {
    return true;
  }
  return false;
}

/**
 * 結合「飲品自動歸飲品」+「按時段預設餐次」+「尊重手動指定餐次」推斷記錄餐次
 */
export function resolveMealTypeForFood(params: {
  food?: FoodMealHint | null;
  currentMeal: MealType;
  isManualMeal: boolean;
  now?: Date;
}): MealType {
  if (params.food && isBeverageFood(params.food)) {
    return 'snack';
  }
  if (params.isManualMeal) {
    return params.currentMeal;
  }
  return inferMealTypeByTime(params.now);
}
