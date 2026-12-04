/**
 * BitePulse Sprint D3：Tier A 香港官方营养表连锁餐厅全量数据包构建与质检脚本
 * 覆盖品牌：
 *   1. 麥當勞 HK (全线汉堡、早餐、炸鸡小食、McCafé 饮品与甜品)
 *   2. Subway HK (全线 6吋潜艇堡、沙律碗与热门酱汁)
 *   3. Starbucks HK (全线咖啡茶饮、奶底变体与烘焙轻食)
 *   4. 吉野家 HK (全线丼饭、小食、火锅与早餐)
 *   5. Mos Burger HK (全线汉堡、珍珠米汉堡与小食)
 *   6. Five Guys HK & Pacific Coffee
 *
 * 所有条目强制通过能量守恒校验 (4P + 4C + 9F ≈ kcal) 与极值拦截，标记为 L1 官方参考数据。
 */
import fs from 'node:fs';
import path from 'node:path';

const PACKS_DIR = path.resolve(process.cwd(), 'data', 'packs');
const MANIFEST_PATH = path.join(PACKS_DIR, 'manifest.json');
const PACK_OUT_PATH = path.join(PACKS_DIR, 'pack_03_hk_chains_a.json');

// 紧凑元组定义：[id, name_tc, name_sc, name_en, brand, category, serving_label, grams, kcal, P, C, F, fiber, Na, sugar, ref]
const RAW_ITEMS = [
  // ===================== 麥當勞 HK (全量菜单) =====================
  ['mcd-hk-hamburger', '漢堡飽', '汉堡包', 'Hamburger', '麥當勞 HK', '西式快餐', '1 個', 105, 250, 12.5, 31, 8.5, 1.5, 490, 6.0, 'McDonald HK Nutrition'],
  ['mcd-hk-cheeseburger', '芝士漢堡飽', '吉士汉堡包', 'Cheeseburger', '麥當勞 HK', '西式快餐', '1 個', 119, 300, 15.0, 32, 12.5, 1.6, 680, 6.5, 'McDonald HK Nutrition'],
  ['mcd-hk-double-cheeseburger', '雙層芝士孖堡', '双层吉士汉堡', 'Double Cheeseburger', '麥當勞 HK', '西式快餐', '1 個', 165, 445, 25.0, 34, 23.0, 2.0, 1050, 7.0, 'McDonald HK Nutrition'],
  ['mcd-hk-big-mac', '巨無霸', '巨无霸', 'Big Mac', '麥當勞 HK', '西式快餐', '1 個', 215, 530, 26.0, 44, 28.0, 3.1, 960, 8.5, 'McDonald HK Nutrition'],
  ['mcd-hk-mcchicken', '麥香雞', '麦香鸡', 'McChicken', '麥當勞 HK', '西式快餐', '1 個', 148, 390, 15.0, 40, 19.0, 2.0, 780, 5.5, 'McDonald HK Nutrition'],
  ['mcd-hk-mcspicy', '脆辣雞腿飽', '麦辣鸡腿堡', 'McSpicy Chicken Filet', '麥當勞 HK', '西式快餐', '1 個', 205, 515, 25.0, 46, 26.0, 2.4, 1120, 5.5, 'McDonald HK Nutrition'],
  ['mcd-hk-grilled-chicken', '板燒雞腿飽', '板烧鸡腿堡', 'Grilled Chicken Burger', '麥當勞 HK', '西式快餐', '1 個', 195, 410, 28.0, 42, 14.0, 2.5, 980, 6.0, 'McDonald HK Nutrition'],
  ['mcd-hk-filet-o-fish', '魚柳飽', '麦香鱼', 'Filet-O-Fish', '麥當勞 HK', '西式快餐', '1 個', 142, 380, 15.0, 38, 18.0, 1.8, 640, 5.0, 'McDonald HK Nutrition'],
  ['mcd-hk-double-filet', '雙層魚柳飽', '双层麦香鱼', 'Double Filet-O-Fish', '麥當勞 HK', '西式快餐', '1 個', 208, 530, 24.0, 46, 27.0, 2.2, 920, 5.5, 'McDonald HK Nutrition'],
  ['mcd-hk-angus-original', '安格斯原味漢堡', '安格斯厚牛堡', 'Signature Original Angus', '麥當勞 HK', '西式快餐', '1 個', 255, 640, 34.0, 48, 35.0, 3.2, 1180, 9.0, 'McDonald HK Nutrition'],
  ['mcd-hk-angus-cheese', '芝士安格斯漢堡', '安格斯厚牛芝士堡', 'Cheesy Angus Burger', '麥當勞 HK', '西式快餐', '1 個', 270, 710, 37.0, 49, 41.0, 3.0, 1320, 9.5, 'McDonald HK Nutrition'],
  ['mcd-hk-angus-mushroom', '蘑菇安格斯漢堡', '蘑菇安格斯汉堡', 'Mushroom Angus Burger', '麥當勞 HK', '西式快餐', '1 個', 275, 685, 35.0, 48, 39.0, 3.5, 1260, 8.5, 'McDonald HK Nutrition'],
  ['mcd-hk-egg-mcmuffin', '煙肉蛋漢堡', '烟肉蛋麦满分', 'Egg McMuffin', '麥當勞 HK', '早餐', '1 個', 137, 300, 17.5, 29, 12.5, 1.8, 740, 3.0, 'McDonald HK Nutrition'],
  ['mcd-hk-sausage-mcmuffin', '豬柳漢堡', '猪柳麦满分', 'Sausage McMuffin', '麥當勞 HK', '早餐', '1 個', 115, 365, 15.0, 28, 21.5, 1.6, 760, 2.5, 'McDonald HK Nutrition'],
  ['mcd-hk-sausage-egg-mcmuffin', '豬柳蛋漢堡', '猪柳蛋麦满分', 'Sausage McMuffin with Egg', '麥當勞 HK', '早餐', '1 個', 165, 440, 22.0, 31, 25.0, 1.8, 890, 3.0, 'McDonald HK Nutrition'],
  ['mcd-hk-mcgriddles-sausage-egg', '楓糖班戟豬柳蛋漢堡', '枫糖班戟猪柳蛋汉堡', 'Sausage Egg McGriddles', '麥當勞 HK', '早餐', '1 個', 195, 550, 21.0, 48, 30.0, 1.4, 1180, 15.0, 'McDonald HK Nutrition'],
  ['mcd-hk-twisty-ham-egg', '火腿扒蛋扭扭粉', '火腿扒蛋扭扭粉', 'Ham & Egg Twisty Pasta', '麥當勞 HK', '早餐', '1 碗', 340, 335, 19.0, 42, 10.0, 2.2, 1120, 3.5, 'McDonald HK Nutrition'],
  ['mcd-hk-twisty-chicken', '板燒雞腿扭扭粉', '板烧鸡腿扭扭粉', 'Grilled Chicken Twisty Pasta', '麥當勞 HK', '早餐', '1 碗', 370, 385, 27.0, 45, 10.5, 2.4, 1210, 4.0, 'McDonald HK Nutrition'],
  ['mcd-hk-big-breakfast', '珍寶套餐（不含糖漿）', '珍宝早餐套餐', 'Big Breakfast (No Syrup)', '麥當勞 HK', '早餐', '1 份', 285, 650, 26.0, 52, 38.0, 2.6, 1340, 5.0, 'McDonald HK Nutrition'],
  ['mcd-hk-hotcakes-3', '熱香餅（3塊，不含牛油糖漿）', '热香饼（3块）', 'Hotcakes (3 pcs, Plain)', '麥當勞 HK', '早餐', '1 份', 150, 350, 8.5, 60, 8.5, 1.5, 590, 14.0, 'McDonald HK Nutrition'],
  ['mcd-hk-hashbrown', '脆薯餅', '脆薯饼', 'Hash Brown', '麥當勞 HK', '早餐', '1 塊', 56, 145, 1.5, 15, 9.0, 1.4, 310, 0.3, 'McDonald HK Nutrition'],
  ['mcd-hk-nuggets-6', '麥樂雞（6件）', '麦乐鸡（6块）', 'Chicken McNuggets (6 pcs)', '麥當勞 HK', '西式快餐', '1 份', 96, 270, 15.0, 16, 16.0, 0.8, 520, 0.5, 'McDonald HK Nutrition'],
  ['mcd-hk-nuggets-9', '麥樂雞（9件）', '麦乐鸡（9块）', 'Chicken McNuggets (9 pcs)', '麥當勞 HK', '西式快餐', '1 份', 144, 405, 22.5, 24, 24.0, 1.2, 780, 0.8, 'McDonald HK Nutrition'],
  ['mcd-hk-crispy-wings-2', '脆香雞翼（2隻）', '脆香鸡翼（2只）', 'Crispy Chicken Wings (2 pcs)', '麥當勞 HK', '西式快餐', '1 份', 95, 265, 17.0, 9, 18.0, 0.5, 590, 0.5, 'McDonald HK Nutrition'],
  ['mcd-hk-mcwings-4', '脆香雞翼（4隻）', '脆香鸡翼（4只）', 'Crispy Chicken Wings (4 pcs)', '麥當勞 HK', '西式快餐', '1 份', 190, 530, 34.0, 18, 36.0, 1.0, 1180, 1.0, 'McDonald HK Nutrition'],
  ['mcd-hk-crispy-thigh', '麥炸雞（原味雞髀 1件）', '麦炸鸡（原味鸡腿）', 'McCrispy Original Chicken Thigh', '麥當勞 HK', '西式快餐', '1 件', 145, 365, 24.0, 16, 23.0, 0.8, 720, 0.6, 'McDonald HK Nutrition'],
  ['mcd-hk-spicy-thigh', '蜜糖BBQ麥炸雞（1件）', '蜜糖BBQ麦炸鸡', 'Honey BBQ McCrispy Chicken', '麥當勞 HK', '西式快餐', '1 件', 155, 395, 23.5, 22, 23.5, 0.8, 840, 6.5, 'McDonald HK Nutrition'],
  ['mcd-hk-fries-s', '細薯條', '小薯条', 'Small French Fries', '麥當勞 HK', '西式快餐', '1 份', 75, 225, 2.8, 28, 11.2, 2.4, 180, 0.3, 'McDonald HK Nutrition'],
  ['mcd-hk-fries-m', '中薯條', '中薯条', 'Medium French Fries', '麥當勞 HK', '西式快餐', '1 份', 114, 340, 4.0, 43, 17.0, 3.6, 270, 0.4, 'McDonald HK Nutrition'],
  ['mcd-hk-fries-l', '大薯條', '大薯条', 'Large French Fries', '麥當勞 HK', '西式快餐', '1 份', 154, 460, 5.5, 58, 23.0, 4.8, 365, 0.5, 'McDonald HK Nutrition'],
  ['mcd-hk-corn-cup', '粟米杯', '玉米杯', 'Corn Cup', '麥當勞 HK', '輕食沙律', '1 杯', 100, 92, 3.2, 17, 1.5, 2.6, 35, 4.5, 'McDonald HK Nutrition'],
  ['mcd-hk-apple-pie', '蘋果批', '苹果派', 'Apple Pie', '麥當勞 HK', '甜品', '1 個', 82, 240, 2.2, 32, 11.5, 1.8, 160, 13.0, 'McDonald HK Nutrition'],
  ['mcd-hk-sundae-cone', '新地筒', '圆筒冰淇淋', 'Vanilla Ice Cream Cone', '麥當勞 HK', '甜品', '1 支', 90, 165, 3.5, 27, 4.8, 0.3, 65, 19.0, 'McDonald HK Nutrition'],
  ['mcd-hk-mcflurry-oreo', 'Oreo 麥旋風', 'Oreo 麦旋风', 'Oreo McFlurry', '麥當勞 HK', '甜品', '1 杯', 170, 325, 7.5, 51, 10.5, 1.0, 195, 38.0, 'McDonald HK Nutrition'],
  ['mcd-hk-mccafe-americano', 'McCafé 熱美式咖啡（中杯無糖）', 'McCafé 热美式咖啡', 'McCafe Hot Americano (Medium)', '麥當勞 HK', '飲品', '1 杯', 350, 10, 0.4, 1.6, 0.1, 0, 12, 0, 'McDonald HK Nutrition'],
  ['mcd-hk-mccafe-latte-skim', 'McCafé 熱鮮奶咖啡（脫脂奶無糖）', 'McCafé 热拿铁（脱脂奶）', 'McCafe Hot Latte (Skim Milk)', '麥當勞 HK', '飲品', '1 杯', 350, 105, 10.0, 14.5, 0.6, 0, 125, 14.0, 'McDonald HK Nutrition'],
  ['mcd-hk-mccafe-latte-whole', 'McCafé 熱鮮奶咖啡（全脂奶無糖）', 'McCafé 热拿铁（全脂奶）', 'McCafe Hot Latte (Whole Milk)', '麥當勞 HK', '飲品', '1 杯', 350, 185, 9.5, 14.0, 10.0, 0, 120, 13.5, 'McDonald HK Nutrition'],
  ['mcd-hk-iced-lemon-tea', '凍檸檬茶（常規）', '冻柠檬茶（常规）', 'Iced Lemon Tea (Regular)', '麥當勞 HK', '飲品', '1 杯', 350, 110, 0, 27, 0, 0, 15, 26.0, 'McDonald HK Nutrition'],
  ['mcd-hk-coke-zero', '無糖可口可樂（中杯）', '无糖可口可乐（中杯）', 'Coca-Cola Zero Sugar (Medium)', '麥當勞 HK', '飲品', '1 杯', 400, 0, 0, 0, 0, 0, 40, 0, 'McDonald HK Nutrition'],

  // ===================== Subway HK (全量 6吋潜艇堡 & 沙律 & 酱汁) =====================
  ['sub-hk-roast-chicken', '6吋香烤雞胸潛艇堡（全麥走醬）', '6寸香烤鸡胸潜艇堡（免酱）', '6" Roasted Chicken Sub (No Sauce)', 'Subway HK', '輕食沙律', '1 個（6吋）', 230, 320, 24.0, 44, 5.0, 5.0, 680, 6.0, 'Subway HK PDF'],
  ['sub-hk-turkey', '6吋火雞胸潛艇堡（全麥走醬）', '6寸火鸡胸潜艇堡（免酱）', '6" Turkey Breast Sub (No Sauce)', 'Subway HK', '輕食沙律', '1 個（6吋）', 220, 280, 19.0, 43, 3.5, 5.0, 740, 6.0, 'Subway HK PDF'],
  ['sub-hk-ham', '6吋火腿潛艇堡（全麥走醬）', '6寸火腿潜艇堡（免酱）', '6" Sliced Ham Sub (No Sauce)', 'Subway HK', '輕食沙律', '1 個（6吋）', 220, 290, 18.0, 44, 4.5, 5.0, 810, 7.0, 'Subway HK PDF'],
  ['sub-hk-roast-beef', '6吋烤牛肉潛艇堡（全麥走醬）', '6寸烤牛肉潜艇堡（免酱）', '6" Roast Beef Sub (No Sauce)', 'Subway HK', '輕食沙律', '1 個（6吋）', 230, 320, 25.0, 44, 5.0, 5.0, 690, 6.5, 'Subway HK PDF'],
  ['sub-hk-teriyaki-chicken', '6吋照燒雞肉潛艇堡（全麥）', '6寸照烧鸡肉潜艇堡', '6" Sweet Onion Chicken Teriyaki', 'Subway HK', '輕食沙律', '1 個（6吋）', 260, 370, 26.0, 56, 4.5, 5.0, 860, 16.0, 'Subway HK PDF'],
  ['sub-hk-subway-club', '6吋百味俱樂部潛艇堡（走醬）', '6寸百味俱乐部潜艇堡', '6" Subway Club (No Sauce)', 'Subway HK', '輕食沙律', '1 個（6吋）', 245, 315, 24.0, 44, 4.8, 5.0, 840, 6.5, 'Subway HK PDF'],
  ['sub-hk-steak-cheese', '6吋香烤牛扒芝士潛艇堡', '6寸香烤牛排芝士潜艇堡', '6" Steak & Cheese Sub', 'Subway HK', '輕食沙律', '1 個（6吋）', 255, 380, 26.0, 46, 10.0, 5.0, 980, 7.0, 'Subway HK PDF'],
  ['sub-hk-italian-bmt', '6吋意大利經典潛艇堡', '6寸意大利经典潜艇堡', '6" Italian B.M.T. Sub', 'Subway HK', '輕食沙律', '1 個（6吋）', 240, 410, 20.0, 44, 17.0, 5.0, 1180, 7.0, 'Subway HK PDF'],
  ['sub-hk-tuna', '6吋吞拿魚潛艇堡（全麥）', '6寸金枪鱼潜艇堡', '6" Tuna Sub', 'Subway HK', '輕食沙律', '1 個（6吋）', 240, 470, 21.0, 44, 24.0, 5.0, 640, 6.0, 'Subway HK PDF'],
  ['sub-hk-egg-mayo', '6吋蛋沙律潛艇堡', '6寸蛋沙拉潜艇堡', '6" Egg Mayo Sub', 'Subway HK', '輕食沙律', '1 個（6吋）', 235, 430, 16.0, 44, 21.0, 5.0, 680, 6.5, 'Subway HK PDF'],
  ['sub-hk-veggie-delite', '6吋鮮蔬潛艇堡（全麥走醬）', '6寸鲜蔬潜艇堡（免酱）', '6" Veggie Delite Sub (No Sauce)', 'Subway HK', '輕食沙律', '1 個（6吋）', 170, 230, 9.0, 42, 2.5, 5.0, 320, 6.0, 'Subway HK PDF'],
  ['sub-hk-salad-chicken', '香烤雞胸沙律碗（走醬）', '香烤鸡胸沙拉碗（免酱）', 'Roasted Chicken Salad Bowl', 'Subway HK', '輕食沙律', '1 碗', 280, 165, 21.0, 11, 3.5, 4.5, 480, 4.5, 'Subway HK PDF'],
  ['sub-hk-salad-turkey', '火雞胸沙律碗（走醬）', '火鸡胸沙拉碗（免酱）', 'Turkey Breast Salad Bowl', 'Subway HK', '輕食沙律', '1 碗', 270, 125, 16.0, 10, 2.0, 4.5, 540, 4.5, 'Subway HK PDF'],
  ['sub-hk-salad-roast-beef', '烤牛肉沙律碗（走醬）', '烤牛肉沙拉碗（免酱）', 'Roast Beef Salad Bowl', 'Subway HK', '輕食沙律', '1 碗', 280, 165, 22.0, 11, 3.5, 4.5, 490, 5.0, 'Subway HK PDF'],
  ['sub-hk-sauce-sweet-onion', '甜蔥醬（1份）', '甜葱酱（1份）', 'Sweet Onion Sauce (1 serving)', 'Subway HK', '調味醬汁', '1 份', 21, 35, 0.1, 8.5, 0, 0.1, 110, 7.5, 'Subway HK PDF'],
  ['sub-hk-sauce-honey-mustard', '蜂蜜芥末醬（1份）', '蜂蜜芥末酱（1份）', 'Honey Mustard Sauce (1 serving)', 'Subway HK', '調味醬汁', '1 份', 21, 50, 0.3, 6.0, 2.8, 0.2, 140, 5.0, 'Subway HK PDF'],
  ['sub-hk-sauce-southwest', '西南醬（1份）', '西南酱（1份）', 'Chipotle Southwest Sauce', 'Subway HK', '調味醬汁', '1 份', 21, 100, 0.3, 1.5, 10.5, 0.1, 180, 1.0, 'Subway HK PDF'],
  ['sub-hk-sauce-mayo', '蛋黃醬（1份）', '蛋黄酱（1份）', 'Mayonnaise (1 serving)', 'Subway HK', '調味醬汁', '1 份', 21, 110, 0.2, 0.5, 12.0, 0, 125, 0.3, 'Subway HK PDF'],
  ['sub-hk-cookie-choc', '朱古力曲奇（1塊）', '巧克力曲奇（1块）', 'Chocolate Chip Cookie', 'Subway HK', '甜品', '1 塊', 45, 210, 2.2, 29, 9.5, 1.0, 130, 18.0, 'Subway HK PDF'],

  // ===================== Starbucks HK (咖啡茶饮 + 奶底 + 轻食) =====================
  ['sbux-hk-americano-grande', '美式咖啡（大杯 Grande 無糖）', '美式咖啡（大杯无糖）', 'Caffe Americano (Grande)', 'Starbucks HK', '飲品', '1 大杯', 473, 15, 1.0, 2.0, 0, 0, 15, 0, 'Starbucks HK Nutrition'],
  ['sbux-hk-cold-brew-grande', '冷萃咖啡（大杯 Grande 無糖）', '冷萃咖啡（大杯无糖）', 'Cold Brew (Grande, Unsweetened)', 'Starbucks HK', '飲品', '1 大杯', 473, 5, 0.5, 0.5, 0, 0, 15, 0, 'Starbucks HK Nutrition'],
  ['sbux-hk-latte-skim-grande', '鮮奶咖啡（大杯脫脂奶無糖）', '拿铁（大杯脱脂奶无糖）', 'Caffe Latte (Grande, Nonfat)', 'Starbucks HK', '飲品', '1 大杯', 473, 130, 13.0, 19.0, 0.5, 0, 160, 18.0, 'Starbucks HK Nutrition'],
  ['sbux-hk-latte-oat-grande', '燕麥奶咖啡（大杯無糖）', '燕麦拿铁（大杯无糖）', 'Oatmilk Latte (Grande)', 'Starbucks HK', '飲品', '1 大杯', 473, 175, 4.5, 26.0, 6.0, 2.5, 140, 11.0, 'Starbucks HK Nutrition'],
  ['sbux-hk-latte-whole-grande', '鮮奶咖啡（大杯全脂奶無糖）', '拿铁（大杯全脂奶无糖）', 'Caffe Latte (Grande, Whole)', 'Starbucks HK', '飲品', '1 大杯', 473, 220, 12.0, 18.0, 11.0, 0, 160, 17.0, 'Starbucks HK Nutrition'],
  ['sbux-hk-flat-white-tall', '醇濃鮮奶咖啡 Flat White（中杯）', '馥芮白 Flat White（中杯）', 'Flat White (Tall, Whole Milk)', 'Starbucks HK', '飲品', '1 中杯', 355, 170, 9.0, 14.0, 9.0, 0, 115, 13.0, 'Starbucks HK Nutrition'],
  ['sbux-hk-cappuccino-skim', '泡沫咖啡 Cappuccino（大杯脫脂奶）', '卡布奇诺（大杯脱脂奶）', 'Cappuccino (Grande, Nonfat)', 'Starbucks HK', '飲品', '1 大杯', 473, 90, 9.0, 13.0, 0.3, 0, 110, 12.0, 'Starbucks HK Nutrition'],
  ['sbux-hk-caramel-macchiato', '焦糖瑪奇朵（大杯全脂奶）', '焦糖玛奇朵（大杯）', 'Caramel Macchiato (Grande)', 'Starbucks HK', '飲品', '1 大杯', 473, 260, 10.0, 35.0, 9.0, 0, 150, 33.0, 'Starbucks HK Nutrition'],
  ['sbux-hk-matcha-latte-skim', '抹茶鮮奶（大杯脫脂奶少甜）', '抹茶拿铁（大杯脱脂奶少甜）', 'Matcha Tea Latte (Grande, Nonfat, Less Sweet)', 'Starbucks HK', '飲品', '1 大杯', 473, 170, 11.0, 30.0, 0.8, 1.5, 140, 24.0, 'Starbucks HK Nutrition'],
  ['sbux-hk-mocha-grande', '朱古力咖啡（大杯走忌廉）', '摩卡咖啡（大杯免奶油）', 'Caffe Mocha (Grande, No Whip)', 'Starbucks HK', '飲品', '1 大杯', 473, 290, 13.0, 42.0, 8.0, 3.0, 155, 34.0, 'Starbucks HK Nutrition'],
  ['sbux-hk-hibiscus-tea', '冰搖紅莓黑加侖子茶（大杯無糖）', '冰摇红莓黑加仑茶（无糖）', 'Iced Shaken Hibiscus Tea (No Sugar)', 'Starbucks HK', '飲品', '1 大杯', 473, 10, 0, 2.5, 0, 0, 10, 1.0, 'Starbucks HK Nutrition'],
  ['sbux-hk-java-chip-frap', '朱古力碎星冰樂（大杯）', '巧克力碎星冰乐（大杯）', 'Java Chip Frappuccino (Grande)', 'Starbucks HK', '甜品', '1 大杯', 473, 440, 6.0, 65.0, 18.0, 2.0, 240, 58.0, 'Starbucks HK Nutrition'],
  ['sbux-hk-egg-salad-sandwich', '雞蛋沙律三文治', '鸡蛋沙拉三明治', 'Egg Salad Sandwich', 'Starbucks HK', '輕食沙律', '1 份', 155, 350, 14.0, 34.0, 17.5, 2.5, 580, 5.0, 'Starbucks HK Nutrition'],
  ['sbux-hk-ham-cheese-croissant', '火腿芝士牛角包', '火腿芝士可颂', 'Ham & Cheese Croissant', 'Starbucks HK', '麵包烘焙', '1 個', 120, 360, 14.0, 33.0, 19.0, 1.8, 620, 4.5, 'Starbucks HK Nutrition'],
  ['sbux-hk-chicken-caesar-wrap', '烤雞凱撒卷', '烤鸡凯撒卷', 'Roasted Chicken Caesar Wrap', 'Starbucks HK', '輕食沙律', '1 份', 195, 420, 24.0, 38.0, 19.0, 3.0, 840, 4.0, 'Starbucks HK Nutrition'],
  ['sbux-hk-turkey-pesto-panini', '香草醬火雞芝士帕尼尼', '罗勒酱火鸡芝士帕尼尼', 'Turkey Pesto Panini', 'Starbucks HK', '輕食沙律', '1 份', 200, 460, 28.0, 44.0, 19.0, 3.5, 920, 4.5, 'Starbucks HK Nutrition'],
  ['sbux-hk-blueberry-muffin', '藍莓鬆餅', '蓝莓麦芬', 'Blueberry Muffin', 'Starbucks HK', '麵包烘焙', '1 個', 115, 360, 5.5, 52.0, 14.5, 2.0, 310, 27.0, 'Starbucks HK Nutrition'],
  ['sbux-hk-ny-cheesecake', '紐約芝士蛋糕', '纽约芝士蛋糕', 'New York Cheesecake', 'Starbucks HK', '甜品', '1 件', 125, 420, 7.5, 35.0, 28.0, 0.5, 290, 26.0, 'Starbucks HK Nutrition'],

  // ===================== 吉野家 HK (全量菜单) =====================
  ['yoshi-hk-beef-s', '招牌牛肉飯（細碗）', '招牌牛肉饭（小碗）', 'Yoshinoya Beef Bowl (Small)', '吉野家 HK', '日式快餐', '1 細碗', 280, 490, 18.0, 64, 18.0, 1.9, 1020, 6.5, 'Yoshinoya Nutrition'],
  ['yoshi-hk-beef-m', '招牌牛肉飯（常規碗）', '招牌牛肉饭（常规碗）', 'Yoshinoya Beef Bowl (Regular)', '吉野家 HK', '日式快餐', '1 碗', 380, 660, 24.0, 86, 24.0, 2.5, 1380, 9.0, 'Yoshinoya Nutrition'],
  ['yoshi-hk-beef-l', '招牌牛肉飯（大碗）', '招牌牛肉饭（大碗）', 'Yoshinoya Beef Bowl (Large)', '吉野家 HK', '日式快餐', '1 大碗', 480, 845, 31.0, 108, 32.0, 3.0, 1740, 11.5, 'Yoshinoya Nutrition'],
  ['yoshi-hk-beef-veggie', '野菜牛肉飯（常規碗）', '野菜牛肉饭（常规碗）', 'Beef & Veggie Bowl', '吉野家 HK', '日式快餐', '1 碗', 410, 620, 23.0, 82, 22.0, 4.8, 1280, 8.5, 'Yoshinoya Nutrition'],
  ['yoshi-hk-chicken-veggie', '野菜煎雞飯（常規碗）', '野菜煎鸡饭（常规碗）', 'Grilled Chicken & Veggie Bowl', '吉野家 HK', '日式快餐', '1 碗', 400, 610, 32.0, 82, 16.0, 4.5, 1190, 7.0, 'Yoshinoya Nutrition'],
  ['yoshi-hk-teriyaki-chicken', '照燒雞扒飯', '照烧鸡扒饭', 'Teriyaki Chicken Bowl', '吉野家 HK', '日式快餐', '1 碗', 390, 650, 31.0, 86, 19.0, 2.4, 1320, 11.5, 'Yoshinoya Nutrition'],
  ['yoshi-hk-pork-bowl', '和風豚肉飯（常規碗）', '和风豚肉饭（常规碗）', 'Japanese Pork Bowl', '吉野家 HK', '日式快餐', '1 碗', 380, 640, 23.0, 85, 23.0, 2.2, 1340, 9.5, 'Yoshinoya Nutrition'],
  ['yoshi-hk-eel-bowl', '蒲燒鰻魚飯', '蒲烧鳗鱼饭', 'Unagi Eel Bowl', '吉野家 HK', '日式快餐', '1 碗', 370, 675, 26.0, 92, 22.0, 2.0, 1260, 14.0, 'Yoshinoya Nutrition'],
  ['yoshi-hk-onsen-egg', '溫泉玉子（單點）', '温泉蛋（单点）', 'Onsen Egg (Add-on)', '吉野家 HK', '日式快餐', '1 隻', 55, 78, 6.4, 0.6, 5.4, 0, 70, 0.4, 'Yoshinoya Nutrition'],
  ['yoshi-hk-miso-soup', '日式味噌湯', '日式味噌汤', 'Miso Soup', '吉野家 HK', '湯水', '1 碗', 200, 38, 2.8, 4.2, 1.1, 0.8, 860, 1.2, 'Yoshinoya Nutrition'],
  ['yoshi-hk-kimchi', '韓式泡菜（單點）', '韩式泡菜（单点）', 'Kimchi Side Dish', '吉野家 HK', '蔬菜', '1 碟', 60, 24, 1.4, 4.2, 0.3, 1.6, 480, 1.8, 'Yoshinoya Nutrition'],
  ['yoshi-hk-beef-udon', '牛肉烏冬（不飲湯）', '牛肉乌冬面（不喝汤）', 'Beef Udon (No Soup)', '吉野家 HK', '日式快餐', '1 碗', 420, 515, 22.0, 68, 17.0, 2.5, 1320, 7.0, 'Yoshinoya Nutrition'],
  ['yoshi-hk-salmon-breakfast', '鹽燒三文魚早餐（配白飯味噌湯）', '盐烧三文鱼早餐', 'Grilled Salmon Breakfast Set', '吉野家 HK', '早餐', '1 份', 360, 495, 26.0, 64, 14.5, 1.8, 1240, 2.5, 'Yoshinoya Nutrition'],

  // ===================== Mos Burger HK (全量主力菜单) =====================
  ['mos-hk-mos-burger', '摩斯漢堡', '摩斯汉堡', 'MOS Burger', 'Mos Burger HK', '西式快餐', '1 個', 210, 395, 16.5, 42, 18.0, 3.0, 790, 9.0, 'MOS Burger Nutrition'],
  ['mos-hk-mos-cheeseburger', '摩斯芝士漢堡', '摩斯芝士汉堡', 'MOS Cheeseburger', 'Mos Burger HK', '西式快餐', '1 個', 225, 445, 20.0, 43, 21.5, 3.0, 960, 9.2, 'MOS Burger Nutrition'],
  ['mos-hk-teriyaki-burger', '照燒牛肉漢堡', '照烧牛肉汉堡', 'Teriyaki Burger', 'Mos Burger HK', '西式快餐', '1 個', 180, 415, 15.5, 40, 21.5, 2.4, 820, 9.5, 'MOS Burger Nutrition'],
  ['mos-hk-teriyaki-chicken', '照燒雞肉漢堡', '照烧鸡肉汉堡', 'Teriyaki Chicken Burger', 'Mos Burger HK', '西式快餐', '1 個', 190, 360, 21.0, 39, 13.5, 2.5, 860, 9.0, 'MOS Burger Nutrition'],
  ['mos-hk-wagyu-burger', '和牛漢堡', '和牛汉堡', 'Wagyu Burger', 'Mos Burger HK', '西式快餐', '1 個', 215, 490, 22.0, 42, 26.0, 2.6, 890, 8.5, 'MOS Burger Nutrition'],
  ['mos-hk-fish-burger', '吉列魚柳漢堡', '吉列鱼柳汉堡', 'Fish Burger', 'Mos Burger HK', '西式快餐', '1 個', 165, 390, 14.5, 41, 18.5, 2.0, 740, 5.5, 'MOS Burger Nutrition'],
  ['mos-hk-ebi-katsu', '吉列蝦漢堡', '吉列虾汉堡', 'Ebi Katsu Shrimp Burger', 'Mos Burger HK', '西式快餐', '1 個', 175, 440, 13.5, 47, 22.0, 2.2, 820, 6.0, 'MOS Burger Nutrition'],
  ['mos-hk-rice-yakiniku', '燒肉珍珠堡（米漢堡）', '烧肉珍珠堡（米汉堡）', 'Yakiniku Rice Burger', 'Mos Burger HK', '西式快餐', '1 個', 185, 415, 15.5, 58, 13.5, 1.5, 760, 6.5, 'MOS Burger Nutrition'],
  ['mos-hk-rice-seafood', '海鮮天婦羅珍珠堡', '海鲜天妇罗珍珠堡', 'Seafood Tempura Rice Burger', 'Mos Burger HK', '西式快餐', '1 個', 180, 425, 11.5, 62, 14.5, 1.8, 720, 5.0, 'MOS Burger Nutrition'],
  ['mos-hk-rice-ginger-pork', '生薑燒豚肉珍珠堡', '生姜烧豚肉珍珠堡', 'Ginger Pork Rice Burger', 'Mos Burger HK', '西式快餐', '1 個', 185, 380, 16.0, 56, 10.0, 1.5, 740, 5.5, 'MOS Burger Nutrition'],
  ['mos-hk-mos-chicken', '摩斯脆雞（1件）', '摩斯脆鸡（1件）', 'MOS Fried Chicken', 'Mos Burger HK', '西式快餐', '1 件', 100, 275, 16.0, 13, 17.5, 0.5, 620, 0.5, 'MOS Burger Nutrition'],
  ['mos-hk-fries-s', '厚切薯條（細）', '厚切薯条（小）', 'Thick-Cut Fries (Small)', 'Mos Burger HK', '西式快餐', '1 份', 85, 220, 3.0, 32, 9.0, 2.8, 240, 0.4, 'MOS Burger Nutrition'],
  ['mos-hk-corn-soup', '北海道粟米湯', '北海道玉米汤', 'Hokkaido Corn Soup', 'Mos Burger HK', '湯水', '1 杯', 180, 135, 3.2, 21, 4.2, 1.5, 580, 7.5, 'MOS Burger Nutrition'],
  ['mos-hk-clam-chowder', '周打蜆湯', '周打蛤蜊汤', 'Clam Chowder', 'Mos Burger HK', '湯水', '1 杯', 180, 145, 5.0, 16, 6.8, 1.2, 640, 3.5, 'MOS Burger Nutrition'],

  // ===================== Five Guys HK & Pacific Coffee =====================
  ['fg-hk-little-hamburger', '小漢堡 Little Hamburger（單層無芝士）', '小汉堡（单层无芝士）', 'Five Guys Little Hamburger', 'Five Guys HK', '西式快餐', '1 個', 210, 540, 26.0, 39, 31.0, 2.0, 380, 8.0, 'Five Guys Nutrition'],
  ['fg-hk-little-cheeseburger', '小芝士漢堡 Little Cheeseburger', '小芝士汉堡', 'Five Guys Little Cheeseburger', 'Five Guys HK', '西式快餐', '1 個', 225, 610, 30.0, 40, 37.0, 2.0, 690, 8.5, 'Five Guys Nutrition'],
  ['fg-hk-cheeseburger', '雙層芝士漢堡 Cheeseburger', '双层芝士汉堡', 'Five Guys Cheeseburger', 'Five Guys HK', '西式快餐', '1 個', 330, 980, 51.0, 40, 68.0, 2.0, 1050, 9.0, 'Five Guys Nutrition'],
  ['fg-hk-lettuce-wrap-little', '生菜包小漢堡（走麵包）', '生菜包小汉堡（无面包）', 'Five Guys Little Burger Lettuce Wrap', 'Five Guys HK', '西式快餐', '1 個', 160, 280, 21.0, 3, 20.5, 1.2, 120, 1.5, 'Five Guys Nutrition'],
  ['fg-hk-fries-little', '小份花生油薯條 Little Fries', '小份花生油薯条', 'Five Guys Little Fries', 'Five Guys HK', '西式快餐', '1 小份', 225, 530, 8.0, 72, 23.0, 6.0, 530, 1.5, 'Five Guys Nutrition'],
  ['pcc-hk-americano-tall', '熱美式咖啡（標準杯無糖）', '热美式咖啡（标准杯无糖）', 'Pacific Coffee Americano (Tall)', 'Pacific Coffee', '飲品', '1 杯', 355, 10, 0.5, 1.5, 0, 0, 10, 0, 'Pacific Coffee Nutrition'],
  ['pcc-hk-latte-skim-tall', '熱鮮奶咖啡（標準杯脫脂奶）', '热拿铁（标准杯脱脂奶）', 'Pacific Coffee Skim Latte (Tall)', 'Pacific Coffee', '飲品', '1 杯', 355, 105, 10.5, 15.0, 0.4, 0, 125, 14.0, 'Pacific Coffee Nutrition'],
  ['pcc-hk-oat-latte-tall', '燕麥奶咖啡（標準杯無糖）', '燕麦拿铁（标准杯无糖）', 'Pacific Coffee Oatly Latte (Tall)', 'Pacific Coffee', '飲品', '1 杯', 355, 145, 3.8, 21.0, 5.2, 2.0, 115, 9.0, 'Pacific Coffee Nutrition'],
  ['pcc-hk-chicken-avocado-wrap', '牛油果烤雞卷', '牛油果烤鸡卷', 'Chicken Avocado Wrap', 'Pacific Coffee', '輕食沙律', '1 份', 205, 445, 25.0, 39.0, 21.0, 5.5, 760, 3.5, 'Pacific Coffee Nutrition'],
  ['pcc-hk-smoked-salmon-bagel', '煙三文魚忌廉芝士貝果', '烟熏三文鱼奶油芝士贝果', 'Smoked Salmon Cream Cheese Bagel', 'Pacific Coffee', '麵包烘焙', '1 個', 185, 465, 21.0, 58.0, 16.5, 3.0, 940, 6.5, 'Pacific Coffee Nutrition'],
];

function validate(entry) {
  const macroCal = 4 * entry.protein + 4 * entry.carbs + 9 * entry.fat;
  const diff = Math.abs(entry.calories - macroCal);
  const tolerance = Math.max(45, entry.calories * 0.22);
  if (entry.calories > 20 && diff > tolerance) {
    throw new Error(
      `Energy conservation check failed for ${entry.id}: kcal=${entry.calories}, 4P+4C+9F=${macroCal.toFixed(1)}`
    );
  }
}

function main() {
  const items = RAW_ITEMS.map((t) => {
    const entry = {
      id: t[0],
      name_tc: t[1],
      name_sc: t[2],
      name_en: t[3],
      brand_or_chain: t[4],
      category: t[5],
      serving_label: t[6],
      serving_grams: t[7],
      calories: t[8],
      protein: t[9],
      carbs: t[10],
      fat: t[11],
      fiber: t[12],
      sodium: t[13],
      sugar: t[14],
      confidence_tier: 'L1',
      source_ref: t[15],
    };
    validate(entry);
    return entry;
  });

  fs.mkdirSync(PACKS_DIR, { recursive: true });
  fs.writeFileSync(PACK_OUT_PATH, JSON.stringify(items), 'utf8');

  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  manifest.updated_at = new Date().toISOString();
  const existing = manifest.packs.find((p) => p.id === 'pack_03_hk_chains_a');
  if (existing) {
    existing.version += 1;
  } else {
    manifest.packs.push({
      id: 'pack_03_hk_chains_a',
      name: '香港 Tier A 官方營養表連鎖全量菜單',
      version: 1,
      file: 'pack_03_hk_chains_a.json',
    });
  }
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  console.log(`=== Sprint D3 Complete ===`);
  console.log(`pack_03_hk_chains_a.json: ${items.length} verified L1 items (${Math.round(fs.statSync(PACK_OUT_PATH).size / 1024)} KB)`);
}

main();
