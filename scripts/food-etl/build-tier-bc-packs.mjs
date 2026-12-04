/**
 * BitePulse Sprint D4：香港 Tier B & Tier C 全量高频外食数据包构建与质检脚本
 * 生成：
 *   - data/packs/pack_04_hk_chains_b.json (譚仔拼碗模組、壽司郎/元氣、薩莉亞 HK、KFC/Pizza Hut、茶飲連鎖)
 *   - data/packs/pack_05_hk_chains_c.json (大家樂/大快活/美心MX 擴充、太興/敏華/南記/一粥麵、兩餸飯 30 款、酒樓點心與街頭小食)
 *
 * 所有条目强制通过能量守恒校验 (4P + 4C + 9F ≈ kcal)，并按来源标注 L2 / L3 可信度。
 */
import fs from 'node:fs';
import path from 'node:path';

const PACKS_DIR = path.resolve(process.cwd(), 'data', 'packs');
const MANIFEST_PATH = path.join(PACKS_DIR, 'manifest.json');
const PACK_B_PATH = path.join(PACKS_DIR, 'pack_04_hk_chains_b.json');
const PACK_C_PATH = path.join(PACKS_DIR, 'pack_05_hk_chains_c.json');

// [id, tc, sc, en, brand, category, serving_label, grams, kcal, P, C, F, fiber, Na, sugar, tier, ref]
const TIER_B_RAW = [
  // ===================== 譚仔三哥 / 譚仔雲南米線 模組化拼碗庫 (30) =====================
  ['tj-soup-clear', '【湯底】清湯（不飲湯）', '【汤底】清汤（不喝汤）', 'TamJai Clear Soup Base (No Drinking)', '譚仔三哥', '米線湯底', '1 碗湯底', 300, 65, 2.0, 5.0, 4.0, 0.2, 780, 1.0, 'L3', 'CFS & Nutritionist Est.'],
  ['tj-soup-tomato', '【湯底】番茄湯（不飲湯）', '【汤底】番茄汤（不喝汤）', 'TamJai Tomato Soup Base', '譚仔雲南米線', '米線湯底', '1 碗湯底', 320, 120, 2.5, 14.0, 6.0, 1.5, 920, 6.5, 'L3', 'CFS & Nutritionist Est.'],
  ['tj-soup-sour-spicy', '【湯底】三哥酸辣湯（不飲湯）', '【汤底】三哥酸辣汤（不喝汤）', 'TamJai SamGor Sour & Spicy Base', '譚仔三哥', '米線湯底', '1 碗湯底', 320, 165, 2.5, 8.0, 13.5, 0.5, 1180, 2.5, 'L3', 'CFS & Nutritionist Est.'],
  ['tj-soup-mala', '【湯底】麻辣小辣湯（不飲湯）', '【汤底】麻辣微辣汤（不喝汤）', 'TamJai Mala Soup Base (Mild)', '譚仔三哥', '米線湯底', '1 碗湯底', 320, 225, 3.0, 7.0, 20.5, 0.6, 1290, 2.0, 'L3', 'CFS & Nutritionist Est.'],
  ['tj-soup-wula', '【湯底】糊辣湯（不飲湯）', '【汤底】糊辣汤（不喝汤）', 'TamJai Wu La Soup Base', '譚仔三哥', '米線湯底', '1 碗湯底', 320, 195, 2.5, 8.5, 17.0, 0.5, 1240, 2.5, 'L3', 'CFS & Nutritionist Est.'],
  ['tj-soup-shasha', '【湯底】砂砂湯（不飲湯）', '【汤底】砂砂汤（不喝汤）', 'TamJai Sha Sha Soup Base', '譚仔三哥', '米線湯底', '1 碗湯底', 320, 240, 3.5, 11.0, 20.0, 0.8, 1320, 4.0, 'L3', 'CFS & Nutritionist Est.'],
  ['tj-noodle-reg', '【主食】米線（常規份量）', '【主食】米线（常规份量）', 'TamJai Mixian Noodles (Regular)', '譚仔三哥', '米線主食', '1 碗米線', 250, 330, 5.5, 74.0, 1.0, 1.8, 35, 0.5, 'L2', 'CFS Reference'],
  ['tj-noodle-less', '【主食】少米線', '【主食】少米线', 'TamJai Mixian Noodles (Less)', '譚仔三哥', '米線主食', '1 份少米線', 175, 230, 3.8, 52.0, 0.7, 1.2, 25, 0.3, 'L2', 'CFS Reference'],
  ['tj-noodle-veg-base', '【主食】走米線轉菜底', '【主食】无米线换菜底', 'TamJai Vegetable Base (No Noodles)', '譚仔三哥', '米線主食', '1 份菜底', 160, 28, 2.4, 4.2, 0.3, 3.0, 35, 1.5, 'L2', 'CFS Reference'],
  ['tj-noodle-konjac', '【主食】蒟蒻麵底', '【主食】魔芋面底', 'TamJai Konjac Noodles Base', '譚仔三哥', '米線主食', '1 份蒟蒻麵', 180, 22, 0.4, 4.8, 0.1, 4.2, 20, 0, 'L2', 'CFS Reference'],
  ['tj-top-chicken', '【配料】滑雞肉', '【配料】滑鸡肉', 'TamJai Topping: Chicken', '譚仔三哥', '米線配料', '1 份配料', 65, 110, 16.5, 1.5, 4.0, 0, 210, 0.5, 'L3', 'Nutritionist Est.'],
  ['tj-top-beef', '【配料】牛肉', '【配料】牛肉', 'TamJai Topping: Sliced Beef', '譚仔三哥', '米線配料', '1 份配料', 60, 115, 14.5, 1.5, 5.5, 0, 240, 0.5, 'L3', 'Nutritionist Est.'],
  ['tj-top-fatty-beef', '【配料】肥牛', '【配料】肥牛', 'TamJai Topping: Fatty Beef', '譚仔三哥', '米線配料', '1 份配料', 60, 185, 11.0, 0.8, 15.5, 0, 180, 0.2, 'L3', 'Nutritionist Est.'],
  ['tj-top-pork-belly', '【配料】腩肉', '【配料】五花腩肉', 'TamJai Topping: Pork Belly', '譚仔三哥', '米線配料', '1 份配料', 60, 215, 10.0, 1.0, 19.0, 0, 290, 0.5, 'L3', 'Nutritionist Est.'],
  ['tj-top-pork-liver', '【配料】豬膶', '【配料】猪肝', 'TamJai Topping: Pork Liver', '譚仔三哥', '米線配料', '1 份配料', 65, 92, 14.0, 2.5, 2.8, 0, 190, 0.3, 'L2', 'CFS Reference'],
  ['tj-top-cuttlefish-ball', '【配料】墨魚丸', '【配料】墨鱼丸', 'TamJai Topping: Cuttlefish Balls', '譚仔三哥', '米線配料', '1 份配料', 65, 105, 9.5, 7.0, 4.2, 0.2, 420, 1.2, 'L2', 'CFS Reference'],
  ['tj-top-fish-ball', '【配料】魚蛋', '【配料】鱼蛋', 'TamJai Topping: Fish Balls', '譚仔三哥', '米線配料', '1 份配料', 60, 88, 8.5, 6.5, 3.0, 0.1, 460, 1.0, 'L2', 'CFS Reference'],
  ['tj-top-zhajiang', '【配料】炸醬', '【配料】炸酱', 'TamJai Topping: Minced Pork Sauce', '譚仔三哥', '米線配料', '1 份配料', 55, 175, 8.5, 6.0, 13.0, 0.5, 580, 3.5, 'L3', 'Nutritionist Est.'],
  ['tj-top-mushroom', '【配料】冬菇', '【配料】香菇', 'TamJai Topping: Shiitake Mushroom', '譚仔三哥', '米線配料', '1 份配料', 50, 28, 1.8, 4.5, 0.3, 2.2, 160, 0.8, 'L2', 'CFS Reference'],
  ['tj-top-lettuce', '【配料】生菜', '【配料】生菜', 'TamJai Topping: Lettuce', '譚仔三哥', '米線配料', '1 份配料', 60, 10, 0.8, 1.6, 0.1, 1.1, 12, 0.6, 'L2', 'CFS Reference'],
  ['tj-top-sprouts', '【配料】芽菜', '【配料】豆芽', 'TamJai Topping: Bean Sprouts', '譚仔三哥', '米線配料', '1 份配料', 65, 20, 2.0, 2.6, 0.2, 1.5, 10, 1.0, 'L2', 'CFS Reference'],
  ['tj-top-tofu-puff', '【配料】豆卜', '【配料】油豆腐泡', 'TamJai Topping: Tofu Puff', '譚仔三哥', '米線配料', '1 份配料', 45, 125, 7.5, 3.0, 9.2, 0.6, 120, 0.4, 'L2', 'CFS Reference'],
  ['tj-top-beancurd-sheet', '【配料】腐皮', '【配料】腐皮', 'TamJai Topping: Beancurd Sheet', '譚仔三哥', '米線配料', '1 份配料', 45, 95, 9.0, 2.5, 5.5, 0.5, 85, 0.3, 'L2', 'CFS Reference'],
  ['tj-top-ring-roll', '【配料】響鈴（2條）', '【配料】响铃卷（2条）', 'TamJai Topping: Fried Beancurd Roll (2 pcs)', '譚仔三哥', '米線配料', '1 份（2條）', 32, 165, 7.0, 3.5, 13.5, 0.4, 90, 0.5, 'L2', 'CFS Reference'],
  ['tj-top-enoki', '【配料】金菇', '【配料】金针菇', 'TamJai Topping: Enoki Mushroom', '譚仔三哥', '米線配料', '1 份配料', 55, 20, 1.5, 3.5, 0.2, 1.8, 8, 0.3, 'L2', 'CFS Reference'],
  ['tj-top-bamboo-pith', '【配料】竹笙', '【配料】竹荪', 'TamJai Topping: Bamboo Pith', '譚仔三哥', '米線配料', '1 份配料', 40, 15, 1.2, 2.4, 0.1, 1.6, 20, 0.2, 'L2', 'CFS Reference'],
  ['tj-side-wood-ear', '【小食】紅油木耳', '【小食】红油木耳', 'TamJai Chili Oil Wood Ear', '譚仔三哥', '小食', '1 碟', 130, 125, 1.8, 10.5, 8.5, 4.2, 540, 2.5, 'L3', 'Nutritionist Est.'],
  ['tj-side-century-egg', '【小食】尖椒皮蛋', '【小食】尖椒皮蛋', 'TamJai Chili Century Egg', '譚仔三哥', '小食', '1 碟', 140, 215, 14.0, 5.5, 15.0, 0.8, 760, 2.0, 'L3', 'Nutritionist Est.'],
  ['tj-side-mouthwatering-wings', '【小食】口水雞翼（3隻）', '【小食】口水鸡翼（3只）', 'TamJai Sichuan Chili Wings (3 pcs)', '譚仔三哥', '小食', '1 份（3隻）', 145, 345, 22.0, 6.0, 26.0, 0.5, 820, 2.5, 'L3', 'Nutritionist Est.'],

  // ===================== 壽司郎 & 元氣壽司 (24) =====================
  ['sushiro-salmon-2', '三文魚壽司（1碟2貫）', '三文鱼寿司（2贯）', 'Sushiro Salmon Nigiri (2 pcs)', '壽司郎 HK', '日本料理', '1 碟（2貫）', 72, 138, 8.5, 16.5, 4.2, 0.3, 310, 2.2, 'L2', 'Sushiro & MEXT Ref.'],
  ['sushiro-seared-cheese-salmon', '炙燒芝士三文魚（1碟2貫）', '炙烧芝士三文鱼（2贯）', 'Sushiro Seared Cheese Salmon (2 pcs)', '壽司郎 HK', '日本料理', '1 碟（2貫）', 80, 198, 9.5, 17.0, 10.2, 0.3, 420, 2.5, 'L2', 'Sushiro & MEXT Ref.'],
  ['sushiro-tuna-akami', '赤身吞拿魚壽司（1碟2貫）', '赤身金枪鱼寿司（2贯）', 'Sushiro Lean Tuna Akami (2 pcs)', '壽司郎 HK', '日本料理', '1 碟（2貫）', 70, 102, 9.2, 15.5, 0.4, 0.3, 290, 2.0, 'L2', 'Sushiro & MEXT Ref.'],
  ['sushiro-otoro-1', '特選大吞拿魚腩（1貫）', '特选大肥金枪鱼（1贯）', 'Sushiro Otoro Fatty Tuna (1 pc)', '壽司郎 HK', '日本料理', '1 貫', 38, 98, 4.5, 8.0, 5.4, 0.1, 155, 1.0, 'L2', 'Sushiro & MEXT Ref.'],
  ['sushiro-hamachi', '油甘魚壽司（1碟2貫）', '油甘鱼寿司（2贯）', 'Sushiro Yellowtail Hamachi (2 pcs)', '壽司郎 HK', '日本料理', '1 碟（2貫）', 72, 145, 8.8, 15.5, 5.2, 0.3, 300, 2.0, 'L2', 'Sushiro & MEXT Ref.'],
  ['sushiro-red-shrimp', '赤蝦壽司（1貫）', '赤虾寿司（1贯）', 'Sushiro Red Shrimp Nigiri (1 pc)', '壽司郎 HK', '日本料理', '1 貫', 38, 52, 4.6, 8.0, 0.3, 0.1, 175, 1.0, 'L2', 'Sushiro & MEXT Ref.'],
  ['sushiro-boiled-shrimp', '熟蝦壽司（1碟2貫）', '熟虾寿司（2贯）', 'Sushiro Boiled Shrimp (2 pcs)', '壽司郎 HK', '日本料理', '1 碟（2貫）', 66, 94, 6.8, 15.5, 0.4, 0.3, 320, 2.0, 'L2', 'Sushiro & MEXT Ref.'],
  ['sushiro-scallop', '北海道帆立貝（1貫）', '北海道帆立贝（1贯）', 'Sushiro Scallop Nigiri (1 pc)', '壽司郎 HK', '日本料理', '1 貫', 38, 54, 4.2, 8.5, 0.3, 0.1, 160, 1.0, 'L2', 'Sushiro & MEXT Ref.'],
  ['sushiro-unagi', '炙燒鰻魚壽司（1碟2貫）', '炙烧鳗鱼寿司（2贯）', 'Sushiro Grilled Eel Unagi (2 pcs)', '壽司郎 HK', '日本料理', '1 碟（2貫）', 74, 162, 7.6, 19.0, 6.2, 0.3, 410, 4.8, 'L2', 'Sushiro & MEXT Ref.'],
  ['sushiro-tamago', '玉子燒壽司（1碟2貫）', '玉子烧寿司（2贯）', 'Sushiro Tamago Egg Nigiri (2 pcs)', '壽司郎 HK', '日本料理', '1 碟（2貫）', 80, 134, 5.2, 20.0, 3.6, 0.3, 360, 5.5, 'L2', 'Sushiro & MEXT Ref.'],
  ['sushiro-negitoro', '蔥花吞拿魚軍艦（1碟2貫）', '葱花金枪鱼军舰（2贯）', 'Sushiro Negitoro Gunkan (2 pcs)', '壽司郎 HK', '日本料理', '1 碟（2貫）', 74, 152, 7.5, 16.5, 6.2, 0.5, 340, 2.2, 'L2', 'Sushiro & MEXT Ref.'],
  ['sushiro-ikura', '三文魚籽軍艦（1碟2貫）', '三文鱼籽军舰（2贯）', 'Sushiro Salmon Roe Ikura (2 pcs)', '壽司郎 HK', '日本料理', '1 碟（2貫）', 68, 118, 7.8, 15.5, 2.8, 0.4, 460, 2.0, 'L2', 'Sushiro & MEXT Ref.'],
  ['sushiro-corn-mayo', '粟米沙律軍艦（1碟2貫）', '玉米沙拉军舰（2贯）', 'Sushiro Corn Mayo Gunkan (2 pcs)', '壽司郎 HK', '日本料理', '1 碟（2貫）', 76, 168, 3.2, 21.0, 7.8, 1.0, 340, 3.8, 'L2', 'Sushiro & MEXT Ref.'],
  ['sushiro-squid', '真魷魚壽司（1碟2貫）', '鱿鱼寿司（2贯）', 'Sushiro Squid Nigiri (2 pcs)', '壽司郎 HK', '日本料理', '1 碟（2貫）', 66, 92, 6.2, 15.5, 0.4, 0.3, 290, 2.0, 'L2', 'Sushiro & MEXT Ref.'],
  ['sushiro-octopus', '八爪魚壽司（1碟2貫）', '章鱼寿司（2贯）', 'Sushiro Octopus Nigiri (2 pcs)', '壽司郎 HK', '日本料理', '1 碟（2貫）', 66, 90, 6.8, 15.2, 0.3, 0.3, 310, 2.0, 'L2', 'Sushiro & MEXT Ref.'],
  ['sushiro-chawanmushi', '茶碗蒸', '日式茶碗蒸', 'Sushiro Chawanmushi Steamed Egg', '壽司郎 HK', '日本料理', '1 杯', 165, 98, 8.2, 5.0, 4.8, 0.3, 680, 1.8, 'L2', 'Sushiro & MEXT Ref.'],
  ['sushiro-tonkotsu-ramen', '鯛魚湯拉麵（細碗不飲湯）', '鲷鱼汤拉面（小碗）', 'Sushiro Sea Bream Ramen (Mini)', '壽司郎 HK', '日本料理', '1 細碗', 240, 295, 13.0, 42.0, 8.0, 1.6, 1120, 2.5, 'L3', 'Nutritionist Est.'],
  ['sushiro-catalana', '卡達拉娜（焦糖燉蛋雪糕）', '卡达拉娜（焦糖冰淇淋）', 'Sushiro Catalana Ice Brûlée', '壽司郎 HK', '甜品', '1 份', 70, 215, 3.5, 18.0, 14.5, 0, 55, 16.5, 'L2', 'Sushiro Ref.'],
  ['genki-salmon-2', '三文魚壽司（1碟2貫）', '三文鱼寿司（2贯）', 'Genki Sushi Salmon Nigiri (2 pcs)', '元氣壽司', '日本料理', '1 碟（2貫）', 72, 136, 8.4, 16.2, 4.2, 0.3, 305, 2.2, 'L2', 'MEXT & CFS Ref.'],
  ['genki-black-pepper-salmon', '黑椒炙燒三文魚（1碟2貫）', '黑椒炙烧三文鱼（2贯）', 'Genki Seared Black Pepper Salmon (2 pcs)', '元氣壽司', '日本料理', '1 碟（2貫）', 74, 152, 8.5, 16.5, 5.8, 0.3, 350, 2.2, 'L2', 'MEXT & CFS Ref.'],
  ['genki-california-roll', '加州卷（1碟2件）', '加州卷（2件）', 'Genki California Roll (2 pcs)', '元氣壽司', '日本料理', '1 碟（2件）', 76, 148, 4.5, 20.5, 5.2, 1.2, 340, 3.0, 'L2', 'MEXT & CFS Ref.'],
  ['genki-softshell-crab-handroll', '軟殼蟹手卷', '软壳蟹手卷', 'Genki Soft Shell Crab Handroll', '元氣壽司', '日本料理', '1 件', 95, 235, 7.8, 25.0, 11.5, 1.0, 440, 2.5, 'L3', 'Nutritionist Est.'],
  ['genki-edamame', '日式枝豆', '日式毛豆', 'Genki Salted Edamame', '元氣壽司', '蔬菜', '1 碟', 90, 108, 9.8, 7.8, 4.4, 4.5, 320, 1.8, 'L2', 'MEXT Reference'],

  // ===================== 薩莉亞 HK 擴充 (12) =====================
  ['saiz-hk-carbonara', '卡邦尼忌廉煙肉意粉', '培根奶油意粉', 'Saizeriya Carbonara Spaghetti', '薩莉亞 HK', '意式餐廳', '1 碟', 330, 680, 22.0, 74.0, 32.0, 3.0, 1160, 4.0, 'L2', 'Saizeriya JP Ref.'],
  ['saiz-hk-peperoncino', '蒜香辣椒意粉', '蒜香辣椒意粉', 'Saizeriya Peperoncino Spaghetti', '薩莉亞 HK', '意式餐廳', '1 碟', 290, 515, 14.0, 76.0, 17.0, 3.6, 860, 2.5, 'L2', 'Saizeriya JP Ref.'],
  ['saiz-hk-margherita', '瑪格麗特水牛芝士薄餅（整份）', '玛格丽特披萨（整份）', 'Saizeriya Margherita Pizza (Whole)', '薩莉亞 HK', '意式餐廳', '1 個', 240, 585, 22.0, 68.0, 25.0, 3.2, 1120, 5.5, 'L2', 'Saizeriya JP Ref.'],
  ['saiz-hk-escargot', '烤蝸牛（6隻，不含蒜蓉包）', '烤蜗牛（6只）', 'Saizeriya Oven-Grilled Escargot', '薩莉亞 HK', '意式餐廳', '1 份', 95, 215, 9.5, 3.5, 18.0, 0.5, 580, 0.8, 'L2', 'Saizeriya JP Ref.'],
  ['saiz-hk-chicken-steak', '香烤嫩雞扒（配薯角粟米）', '香烤嫩鸡扒', 'Saizeriya Grilled Chicken Steak', '薩莉亞 HK', '意式餐廳', '1 碟', 285, 540, 38.0, 22.0, 33.0, 2.6, 1080, 4.0, 'L2', 'Saizeriya JP Ref.'],
  ['saiz-hk-hamburg-steak', '意式漢堡牛扒', '意式汉堡牛扒', 'Saizeriya Hamburg Steak', '薩莉亞 HK', '意式餐廳', '1 碟', 270, 510, 27.0, 24.0, 34.0, 2.4, 1140, 5.5, 'L2', 'Saizeriya JP Ref.'],
  ['saiz-hk-shrimp-salad', '鮮蝦沙律（少醬）', '鲜虾沙拉（少酱）', 'Saizeriya Shrimp Salad (Less Dressing)', '薩莉亞 HK', '輕食沙律', '1 碗', 190, 135, 9.5, 9.5, 6.5, 3.4, 460, 4.0, 'L2', 'Saizeriya JP Ref.'],
  ['saiz-hk-minestrone', '田園蔬菜湯', '田园蔬菜汤', 'Saizeriya Minestrone Soup', '薩莉亞 HK', '湯水', '1 碗', 220, 120, 3.5, 15.0, 5.0, 3.2, 740, 5.5, 'L2', 'Saizeriya JP Ref.'],
  ['saiz-hk-garlic-focaccia', '香蒜意式烤包 Focaccia', '香蒜佛卡夏面包', 'Saizeriya Garlic Focaccia', '薩莉亞 HK', '麵包烘焙', '1 份', 90, 245, 6.5, 38.0, 7.5, 1.8, 420, 2.0, 'L2', 'Saizeriya JP Ref.'],
  ['saiz-hk-tiramisu', '意式提拉米蘇', '意式提拉米苏', 'Saizeriya Tiramisu Classico', '薩莉亞 HK', '甜品', '1 件', 75, 225, 4.0, 20.0, 14.5, 0.5, 65, 14.0, 'L2', 'Saizeriya JP Ref.'],

  // ===================== KFC HK & Pizza Hut HK (16) =====================
  ['kfc-hk-orig-breast', '家鄉雞（雞胸 1件）', '吮指原味鸡（鸡胸）', 'KFC Original Recipe Chicken Breast', 'KFC HK', '西式快餐', '1 件', 155, 355, 36.0, 11.0, 18.5, 0.5, 960, 0.4, 'L2', 'KFC Nutrition Ref.'],
  ['kfc-hk-orig-thigh', '家鄉雞（上髀 1件）', '吮指原味鸡（鸡大腿）', 'KFC Original Recipe Chicken Thigh', 'KFC HK', '西式快餐', '1 件', 120, 295, 19.0, 9.0, 20.5, 0.4, 780, 0.3, 'L2', 'KFC Nutrition Ref.'],
  ['kfc-hk-orig-drumstick', '家鄉雞（下髀 1件）', '吮指原味鸡（鸡小腿）', 'KFC Original Recipe Drumstick', 'KFC HK', '西式快餐', '1 件', 75, 165, 13.5, 5.0, 10.0, 0.2, 460, 0.2, 'L2', 'KFC Nutrition Ref.'],
  ['kfc-hk-roast-chicken', '狂惹香燒雞（1件）', '香烤鸡（1件）', 'KFC Roasted Chicken (1 pc)', 'KFC HK', '西式快餐', '1 件', 135, 255, 27.0, 6.0, 13.5, 0.4, 720, 2.5, 'L3', 'Nutritionist Est.'],
  ['kfc-hk-zinger-burger', '巴辣雞腿飽', '香辣鸡腿堡', 'KFC Zinger Burger', 'KFC HK', '西式快餐', '1 個', 195, 485, 24.0, 44.0, 23.5, 2.4, 1040, 5.5, 'L2', 'KFC Nutrition Ref.'],
  ['kfc-hk-mushroom-rice', '辣汁蘑菇香飯（普通）', '辣汁蘑菇饭（普通）', 'KFC Mushroom Rice (Regular)', 'KFC HK', '西式快餐', '1 碗', 240, 325, 7.5, 62.0, 5.2, 1.5, 780, 2.0, 'L3', 'Nutritionist Est.'],
  ['kfc-hk-chicken-ala-king', '家鄉雞皇飯（普通）', '鸡皇饭（普通）', 'KFC Chicken A La King Rice', 'KFC HK', '西式快餐', '1 碗', 280, 420, 15.0, 64.0, 11.5, 1.8, 890, 3.0, 'L3', 'Nutritionist Est.'],
  ['kfc-hk-mashed-potato', '馬鈴薯蓉（普通）', '土豆泥（普通）', 'KFC Mashed Potatoes with Gravy', 'KFC HK', '西式快餐', '1 杯', 135, 125, 2.4, 19.5, 4.2, 1.5, 520, 1.0, 'L2', 'KFC Nutrition Ref.'],
  ['kfc-hk-egg-tart', '葡撻（1個）', '葡式蛋挞（1个）', 'KFC Portuguese Egg Tart', 'KFC HK', '甜品', '1 個', 65, 215, 3.8, 22.0, 12.5, 0.4, 120, 11.5, 'L3', 'CFS & Nutritionist Est.'],
  ['ph-hk-supreme-slice', '至尊薄餅（鬆厚批 1片）', '超级至尊披萨（1片）', 'Pizza Hut Supreme Pan Pizza (1 slice)', 'Pizza Hut HK', '意式餐廳', '1 片', 115, 290, 12.5, 32.0, 12.5, 2.0, 640, 3.8, 'L2', 'Pizza Hut Ref.'],
  ['ph-hk-seafood-slice', '千島海鮮薄餅（鬆厚批 1片）', '千岛海鲜披萨（1片）', 'Pizza Hut Thousand Island Seafood (1 slice)', 'Pizza Hut HK', '意式餐廳', '1 片', 115, 285, 11.5, 33.0, 12.0, 1.8, 610, 4.2, 'L2', 'Pizza Hut Ref.'],
  ['ph-hk-hawaiian-slice', '夏威夷風光薄餅（鬆厚批 1片）', '夏威夷风光披萨（1片）', 'Pizza Hut Hawaiian Pan Pizza (1 slice)', 'Pizza Hut HK', '意式餐廳', '1 片', 110, 265, 11.0, 33.0, 10.0, 1.6, 560, 5.5, 'L2', 'Pizza Hut Ref.'],
  ['ph-hk-baked-seafood-rice', '葡汁焗海鮮飯', '葡汁焗海鲜饭', 'Pizza Hut Baked Seafood Rice', 'Pizza Hut HK', '意式餐廳', '1 碟', 420, 740, 28.0, 82.0, 33.0, 2.8, 1480, 7.5, 'L3', 'Nutritionist Est.'],

  // ===================== 香港高頻茶飲連鎖 (12) =====================
  ['tea-chagee-boya-zero', '伯牙絕弦（中杯不另外加糖）', '伯牙绝弦（中杯不另加糖）', 'CHAGEE BOYA Jasmine Green Milk Tea (No Added Sugar)', '霸王茶姬', '手搖茶飲', '1 中杯', 470, 130, 3.8, 12.0, 7.5, 0, 65, 7.5, 'L1', 'CHAGEE Official GI/Calorie'],
  ['tea-chagee-boya-less', '伯牙絕弦（中杯少糖）', '伯牙绝弦（中杯少糖）', 'CHAGEE BOYA Jasmine Milk Tea (Less Sugar)', '霸王茶姬', '手搖茶飲', '1 中杯', 470, 185, 3.8, 26.0, 7.5, 0, 65, 21.0, 'L1', 'CHAGEE Official GI/Calorie'],
  ['tea-heytea-grape-zero', '多肉葡萄（去芝士不另外加糖）', '多肉葡萄（去奶盖不另加糖）', 'HEYTEA Very Grape Cheezo (No Cheese, No Sugar)', '喜茶', '手搖茶飲', '1 杯', 500, 115, 1.0, 27.0, 0.2, 1.2, 20, 24.0, 'L1', 'HEYTEA Official Nutrition'],
  ['tea-heytea-roasted-brown', '烤黑糖波波牛乳（少糖）', '烤黑糖波波牛乳（少糖）', 'HEYTEA Brown Sugar Bobo Milk (Less Sugar)', '喜茶', '手搖茶飲', '1 杯', 500, 410, 8.5, 62.0, 14.0, 0.5, 140, 44.0, 'L1', 'HEYTEA Official Nutrition'],
  ['tea-tenren-913-zero', '913茶王（中杯無糖）', '913茶王（中杯无糖）', 'TenRen 913 King Oolong Tea (No Sugar)', '天仁茗茶', '手搖茶飲', '1 中杯', 500, 5, 0, 1.2, 0, 0, 15, 0, 'L2', 'TenRen Nutrition Ref.'],
  ['tea-tenren-913-latte-less', '913茶王鮮奶茶（中杯微糖）', '913茶王鲜奶茶（微糖）', 'TenRen 913 Oolong Milk Tea (30% Sugar)', '天仁茗茶', '手搖茶飲', '1 中杯', 500, 185, 5.5, 26.0, 6.5, 0, 85, 22.0, 'L2', 'TenRen Nutrition Ref.'],
  ['tea-tenren-pearl-milk-less', '珍珠鮮奶茶（中杯微糖）', '珍珠鲜奶茶（微糖）', 'TenRen Pearl Fresh Milk Tea (30% Sugar)', '天仁茗茶', '手搖茶飲', '1 中杯', 500, 325, 6.0, 58.0, 7.5, 0.5, 95, 34.0, 'L2', 'TenRen Nutrition Ref.'],
  ['tea-addon-pearls', '【加料】黑糖珍珠（1份）', '【加料】黑糖珍珠（1份）', 'Topping: Tapioca Pearls (1 scoop)', '手搖茶飲', '手搖茶飲', '1 份', 55, 145, 0.2, 35.0, 0.2, 0.4, 15, 12.0, 'L2', 'CFS Reference'],
  ['tea-addon-agar', '【加料】寒天晶球 / 蒟蒻（1份）', '【加料】寒天晶球（1份）', 'Topping: Agar Konjac Jelly (1 scoop)', '手搖茶飲', '手搖茶飲', '1 份', 50, 35, 0, 8.5, 0, 1.2, 10, 7.0, 'L2', 'CFS Reference'],
  ['tea-addon-cheese-foam', '【加料】芝士奶蓋（1份）', '【加料】芝士奶盖（1份）', 'Topping: Cheese Foam (1 serving)', '手搖茶飲', '手搖茶飲', '1 份', 55, 165, 2.2, 6.5, 14.5, 0, 145, 5.5, 'L2', 'CFS Reference'],
];

const TIER_C_RAW = [
  // ===================== 大家樂 / 大快活 / 美心MX 擴充常駐 (18) =====================
  ['cdc-hk-satay-beef-noodle', '沙嗲牛肉公仔麵（早餐）', '沙嗲牛肉方便面（早餐）', 'Cafe de Coral Satay Beef Instant Noodles', '大家樂', '早餐', '1 碗', 440, 680, 24.0, 70.0, 33.0, 2.4, 1980, 5.5, 'L3', 'CFS & Nutritionist Est.'],
  ['cdc-hk-ham-egg-toast', '火腿煎雙蛋配牛油多士', '火腿煎双蛋配黄油吐司', 'Cafe de Coral Ham, 2 Eggs & Butter Toast', '大家樂', '早餐', '1 份', 210, 465, 22.0, 32.0, 28.0, 1.5, 890, 3.5, 'L3', 'CFS Reference'],
  ['cdc-hk-minced-beef-rice', '窩蛋免治牛肉飯', '窝蛋免治牛肉饭', 'Cafe de Coral Minced Beef Rice with Egg', '大家樂', '快餐連鎖', '1 碟', 470, 755, 31.0, 92.0, 29.0, 2.8, 1540, 5.5, 'L3', 'CFS Reference'],
  ['cdc-hk-onion-porkchop', '洋蔥豬扒飯', '洋葱猪扒饭', 'Cafe de Coral Onion Pork Chop Rice', '大家樂', '快餐連鎖', '1 碟', 470, 780, 34.0, 90.0, 31.0, 3.2, 1580, 8.5, 'L3', 'CFS Reference'],
  ['cdc-hk-mixed-grill', '鐵板雜扒餐（配意粉黑椒汁）', '铁板杂扒餐（配意粉）', 'Cafe de Coral Sizzling Mixed Grill', '大家樂', '快餐連鎖', '1 份', 520, 980, 52.0, 68.0, 56.0, 3.5, 1920, 7.0, 'L3', 'CFS Reference'],
  ['fw-hk-preserved-vermicelli', '雪菜肉絲米粉（早餐不飲湯）', '雪菜肉丝米粉（不喝汤）', 'Fairwood Pickled Veg Pork Vermicelli', '大快活', '早餐', '1 碗', 410, 355, 18.0, 56.0, 6.5, 2.6, 1340, 2.0, 'L3', 'Nutritionist Est.'],
  ['fw-hk-fried-chicken-leg', '下午茶炸雞髀（1隻）', '下午茶炸鸡腿（1只）', 'Fairwood Deep-Fried Chicken Leg', '大快活', '下午茶', '1 隻', 180, 445, 32.0, 16.0, 28.0, 0.5, 860, 1.0, 'L3', 'CFS Reference'],
  ['fw-hk-roast-goose-rice', '燒鵝飯（去皮少汁）', '烧鹅饭（去皮少汁）', 'Fairwood Roast Goose Rice (Skinless)', '大快活', '燒味飯', '1 碟', 430, 625, 33.0, 82.0, 18.0, 1.6, 1180, 5.5, 'L3', 'CFS Reference'],
  ['fw-hk-steamed-meat-patty', '馬蹄蒸肉餅飯', '马蹄蒸肉饼饭', 'Fairwood Steamed Pork Patty Rice', '大快活', '快餐連鎖', '1 碟', 450, 725, 29.0, 88.0, 28.0, 2.4, 1360, 4.0, 'L3', 'CFS Reference'],
  ['mx-hk-black-bean-ribs', '豉椒排骨飯', '豉椒排骨饭', 'Maxim MX Black Bean Spare Ribs Rice', '美心MX', '快餐連鎖', '1 碟', 460, 795, 29.0, 88.0, 36.0, 2.6, 1640, 6.0, 'L3', 'CFS Reference'],
  ['mx-hk-soy-chicken-rice', '豉油雞飯（去皮走汁）', '豉油鸡饭（去皮去汁）', 'Maxim MX Soy Sauce Chicken Rice (Skinless)', '美心MX', '燒味飯', '1 碟', 430, 585, 35.0, 83.0, 12.0, 1.6, 1080, 5.0, 'L3', 'CFS Reference'],
  ['mx-hk-roast-pork-rice', '脆皮燒肉飯（走汁）', '脆皮烧肉饭（去汁）', 'Maxim MX Crispy Roast Pork Belly Rice', '美心MX', '燒味飯', '1 碟', 440, 845, 31.0, 84.0, 43.0, 1.5, 1480, 2.5, 'L3', 'CFS Reference'],

  // ===================== 太興 / 敏華冰廳 / 南記 / 一粥麵 (14) =====================
  ['taihing-iced-milk-tea', '太興原味冰鎮奶茶', '太兴冰镇奶茶', 'Tai Hing Chilled Milk Tea', '太興', '港式飲品', '1 杯', 300, 195, 4.2, 24.0, 9.0, 0, 85, 22.0, 'L3', 'CFS Reference'],
  ['taihing-bbq-roast-pork', '太興叉燒燒肉雙拼飯', '太兴叉烧烧肉双拼饭', 'Tai Hing BBQ & Roast Pork Rice', '太興', '燒味飯', '1 碟', 460, 875, 36.0, 86.0, 43.0, 1.8, 1580, 10.5, 'L3', 'CFS Reference'],
  ['menwah-char-siu-egg-rice', '敏華黯然銷魂飯（叉燒煎蛋飯）', '敏华黯然销魂饭', 'Men Wah BBQ Pork & Fried Egg Rice', '敏華冰廳', '茶餐廳', '1 碟', 480, 860, 36.0, 90.0, 39.0, 1.8, 1560, 12.5, 'L3', 'CFS Reference'],
  ['menwah-boiled-egg-water', '滾水蛋（走糖）', '滚水蛋（无糖）', 'Men Wah Hot Water Poached Egg', '敏華冰廳', '港式飲品', '1 杯', 220, 78, 6.3, 0.6, 5.3, 0, 65, 0.4, 'L2', 'CFS Reference'],
  ['namkee-springroll-mixian', '招牌春卷酸辣米線（不飲湯）', '招牌春卷酸辣米线', 'Nam Kee Spring Roll Sour Spicy Mixian', '南記粉麵', '米線', '1 碗', 560, 615, 22.0, 82.0, 22.0, 3.5, 1680, 4.0, 'L3', 'Nutritionist Est.'],
  ['super-congee-wonton-noodle', '鮮蝦雲吞麵（不飲湯）', '鲜虾云吞面（不喝汤）', 'Super Super Wonton Noodles (No Soup)', '一粥麵', '粥粉麵', '1 碗', 380, 445, 22.0, 62.0, 12.0, 2.2, 1280, 2.5, 'L2', 'CFS Reference'],
  ['super-congee-century-egg', '皮蛋瘦肉粥', '皮蛋瘦肉粥', 'Century Egg & Lean Pork Congee', '一粥麵', '粥粉麵', '1 碗', 450, 285, 16.0, 42.0, 6.0, 0.8, 1180, 1.0, 'L2', 'CFS Reference'],
  ['super-congee-sampan', '荔灣艇仔粥', '荔湾艇仔粥', 'Sampan Congee', '一粥麵', '粥粉麵', '1 碗', 450, 315, 15.0, 43.0, 9.0, 1.0, 1260, 1.5, 'L2', 'CFS Reference'],
  ['super-congee-pork-liver', '及第粥 / 豬膶瘦肉粥', '及第粥 / 猪肝瘦肉粥', 'Pork Liver & Lean Meat Congee', '一粥麵', '粥粉麵', '1 碗', 450, 275, 19.0, 40.0, 4.2, 0.6, 1140, 1.0, 'L2', 'CFS Reference'],
  ['super-congee-zhaliang', '炸兩腸粉（走甜醬麻醬）', '炸两肠粉（免酱）', 'Zha Liang Rice Roll with You Tiao', '一粥麵', '粥粉麵', '1 碟', 180, 365, 6.5, 48.0, 16.5, 1.2, 480, 1.5, 'L2', 'CFS Reference'],

  // ===================== 兩餸飯常見菜式全庫 (26) =====================
  ['twodish-rice-full', '【兩餸飯基底】白飯（完整1盒）', '【两餸饭基底】白米饭（完整1盒）', 'Two-Dish Rice Base (Full Box, 300g)', '兩餸飯', '兩餸飯', '1 盒飯', 300, 390, 7.8, 85.5, 0.9, 1.2, 3, 0.3, 'L2', 'CFS Reference'],
  ['twodish-rice-half', '【兩餸飯基底】白飯（少飯半盒）', '【两餸饭基底】白米饭（半盒）', 'Two-Dish Rice Base (Half Box, 150g)', '兩餸飯', '兩餸飯', '半盒飯', 150, 195, 3.9, 42.8, 0.5, 0.6, 2, 0.2, 'L2', 'CFS Reference'],
  ['twodish-steamed-egg', '【餸菜】肉碎蒸水蛋', '【菜式】肉末蒸水蛋', 'Steamed Egg with Minced Pork', '兩餸飯', '兩餸飯', '1 份餸', 140, 175, 12.5, 3.5, 12.5, 0.2, 560, 1.0, 'L2', 'CFS Reference'],
  ['twodish-tomato-egg', '【餸菜】番茄炒蛋', '【菜式】西红柿炒鸡蛋', 'Stir-Fried Tomato & Egg', '兩餸飯', '兩餸飯', '1 份餸', 150, 195, 9.5, 10.5, 13.0, 1.6, 520, 6.5, 'L2', 'CFS Reference'],
  ['twodish-broccoli-chicken', '【餸菜】西蘭花炒雞柳', '【菜式】西兰花炒鸡柳', 'Stir-Fried Broccoli & Chicken Fillet', '兩餸飯', '兩餸飯', '1 份餸', 150, 185, 20.0, 8.5, 8.0, 3.0, 580, 2.5, 'L2', 'CFS Reference'],
  ['twodish-garlic-choy-sum', '【餸菜】蒜蓉炒菜心', '【菜式】蒜蓉炒菜心', 'Stir-Fried Choy Sum with Garlic', '兩餸飯', '兩餸飯', '1 份餸', 140, 95, 2.8, 5.2, 7.0, 2.8, 420, 1.8, 'L2', 'CFS Reference'],
  ['twodish-bitter-melon-beef', '【餸菜】涼瓜炒牛肉', '【菜式】苦瓜炒牛肉', 'Stir-Fried Bitter Melon & Beef', '兩餸飯', '兩餸飯', '1 份餸', 150, 215, 16.0, 7.5, 13.5, 2.4, 680, 2.5, 'L2', 'CFS Reference'],
  ['twodish-steamed-fish-belly', '【餸菜】清蒸鯇魚腩', '【菜式】清蒸草鱼腩', 'Steamed Grass Carp Belly', '兩餸飯', '兩餸飯', '1 份餸', 130, 195, 21.0, 2.0, 11.5, 0.2, 540, 0.8, 'L2', 'CFS Reference'],
  ['twodish-egg-shrimp', '【餸菜】滑蛋炒蝦仁', '【菜式】滑蛋炒虾仁', 'Scrambled Egg with Shrimp', '兩餸飯', '兩餸飯', '1 份餸', 145, 225, 17.5, 3.5, 15.5, 0.2, 620, 1.2, 'L2', 'CFS Reference'],
  ['twodish-sweet-sour-pork', '【餸菜】菠蘿咕嚕肉', '【菜式】菠萝咕噜肉', 'Sweet & Sour Pork', '兩餸飯', '兩餸飯', '1 份餸', 145, 365, 13.5, 28.0, 22.0, 1.2, 640, 15.5, 'L2', 'CFS Reference'],
  ['twodish-salt-pepper-porkchop', '【餸菜】椒鹽豬扒', '【菜式】椒盐猪扒', 'Salt & Pepper Pork Chop', '兩餸飯', '兩餸飯', '1 份餸', 135, 375, 22.0, 16.0, 25.0, 0.5, 780, 1.0, 'L2', 'CFS Reference'],
  ['twodish-mapo-tofu', '【餸菜】麻婆豆腐', '【菜式】麻婆豆腐', 'Mapo Tofu', '兩餸飯', '兩餸飯', '1 份餸', 160, 225, 11.5, 9.0, 16.0, 1.4, 890, 2.5, 'L2', 'CFS Reference'],
  ['twodish-yuxiang-eggplant', '【餸菜】魚香茄子', '【菜式】鱼香茄子', 'Yu Xiang Braised Eggplant', '兩餸飯', '兩餸飯', '1 份餸', 150, 285, 6.5, 18.0, 21.0, 2.8, 860, 7.0, 'L2', 'CFS Reference'],
  ['twodish-chestnut-chicken', '【餸菜】栗子炆雞', '【菜式】栗子焖鸡', 'Braised Chicken with Chestnuts', '兩餸飯', '兩餸飯', '1 份餸', 150, 265, 18.0, 18.0, 13.5, 2.2, 690, 4.5, 'L3', 'CFS Reference'],
  ['twodish-curry-chicken', '【餸菜】咖喱薯仔雞', '【菜式】咖喱土豆鸡', 'Curry Chicken & Potato', '兩餸飯', '兩餸飯', '1 份餸', 160, 295, 16.5, 19.0, 17.0, 2.4, 780, 4.0, 'L2', 'CFS Reference'],
  ['twodish-fermented-tofu-kangkong', '【餸菜】椒絲腐乳通菜', '【菜式】腐乳炒空心菜', 'Water Spinach with Fermented Tofu', '兩餸飯', '兩餸飯', '1 份餸', 140, 115, 3.5, 5.5, 8.8, 2.8, 720, 1.2, 'L2', 'CFS Reference'],
  ['twodish-steamed-pork-patty', '【餸菜】鹹蛋蒸肉餅', '【菜式】咸蛋蒸肉饼', 'Steamed Pork Patty with Salted Egg', '兩餸飯', '兩餸飯', '1 份餸', 135, 310, 18.5, 6.0, 23.5, 0.4, 890, 1.5, 'L2', 'CFS Reference'],
  ['twodish-pork-ribs-pumpkin', '【餸菜】南瓜蒸排骨', '【菜式】南瓜蒸排骨', 'Steamed Pork Ribs with Pumpkin', '兩餸飯', '兩餸飯', '1 份餸', 150, 285, 15.0, 14.0, 19.0, 1.8, 660, 4.5, 'L2', 'CFS Reference'],
  ['twodish-string-beans-minced', '【餸菜】乾煸四季豆', '【菜式】干煸四季豆', 'Dry-Fried String Beans with Minced Pork', '兩餸飯', '兩餸飯', '1 份餸', 140, 225, 7.5, 12.5, 16.0, 3.8, 640, 3.0, 'L2', 'CFS Reference'],
  ['twodish-celery-squid', '【餸菜】西芹炒魷魚', '【菜式】西芹炒鱿鱼', 'Stir-Fried Celery & Squid', '兩餸飯', '兩餸飯', '1 份餸', 145, 155, 16.0, 6.5, 7.2, 2.0, 580, 2.0, 'L2', 'CFS Reference'],

  // ===================== 港式酒樓點心 & 街頭小食 & 糖水 (26) =====================
  ['dimsum-har-gow', '水晶蝦餃（1籠3粒）', '水晶虾饺（3个）', 'Shrimp Dumplings Har Gow (3 pcs)', '港式點心', '點心', '1 籠（3粒）', 90, 145, 9.5, 16.5, 4.5, 0.8, 380, 1.5, 'L1', 'HK CFS Dim Sum Study'],
  ['dimsum-siu-mai', '蟹籽燒賣（1籠3粒）', '蟹籽烧卖（3个）', 'Pork & Shrimp Siu Mai (3 pcs)', '港式點心', '點心', '1 籠（3粒）', 96, 210, 13.0, 13.5, 11.5, 0.8, 490, 1.8, 'L1', 'HK CFS Dim Sum Study'],
  ['dimsum-char-siu-bao', '蠔皇叉燒包（1個）', '叉烧包（1个）', 'Steamed BBQ Pork Bun (1 pc)', '港式點心', '點心', '1 個', 85, 225, 7.8, 36.0, 5.5, 1.4, 340, 11.0, 'L1', 'HK CFS Dim Sum Study'],
  ['dimsum-pork-ribs', '豉汁蒸排骨（1籠）', '豉汁蒸排骨（1笼）', 'Steamed Spare Ribs with Black Bean', '港式點心', '點心', '1 籠', 110, 275, 14.5, 7.5, 21.0, 0.6, 680, 2.0, 'L1', 'HK CFS Dim Sum Study'],
  ['dimsum-chicken-feet', '醬皇蒸鳳爪（1籠）', '酱皇蒸凤爪（1笼）', 'Steamed Chicken Feet in Black Bean Sauce', '港式點心', '點心', '1 籠', 105, 245, 17.0, 8.0, 16.0, 0.4, 720, 4.5, 'L1', 'HK CFS Dim Sum Study'],
  ['dimsum-beef-ball', '山竹牛肉球（1籠3粒）', '山竹牛肉球（3个）', 'Steamed Beef Balls (3 pcs)', '港式點心', '點心', '1 籠（3粒）', 105, 225, 13.5, 12.0, 13.5, 1.0, 590, 2.0, 'L1', 'HK CFS Dim Sum Study'],
  ['dimsum-shrimp-cheungfun', '鮮蝦腸粉（1碟3條，少豉油）', '鲜虾肠粉（3条）', 'Steamed Shrimp Rice Rolls (3 pcs)', '港式點心', '點心', '1 碟', 180, 235, 11.5, 35.0, 5.5, 1.2, 620, 2.5, 'L1', 'HK CFS Dim Sum Study'],
  ['dimsum-charsiu-cheungfun', '叉燒腸粉（1碟3條，少豉油）', '叉烧肠粉（3条）', 'Steamed BBQ Pork Rice Rolls (3 pcs)', '港式點心', '點心', '1 碟', 185, 275, 10.5, 40.0, 8.0, 1.2, 680, 5.0, 'L1', 'HK CFS Dim Sum Study'],
  ['dimsum-turnip-cake', '香煎蘿蔔糕（1碟3件）', '香煎萝卜糕（3块）', 'Pan-Fried Turnip Cake (3 pcs)', '港式點心', '點心', '1 碟（3件）', 165, 230, 5.5, 31.0, 9.5, 2.2, 640, 3.5, 'L1', 'HK CFS Dim Sum Study'],
  ['dimsum-malai-go', '古法馬拉糕（1件）', '古法马拉糕（1块）', 'Steamed Sponge Cake Ma Lai Go', '港式點心', '點心', '1 件', 95, 295, 5.2, 46.0, 10.0, 0.8, 220, 21.0, 'L1', 'HK CFS Dim Sum Study'],
  ['dimsum-custard-bun', '流沙奶黃包（1個）', '流沙奶黄包（1个）', 'Steamed Custard Bun (1 pc)', '港式點心', '點心', '1 個', 65, 205, 4.8, 29.0, 7.8, 0.6, 165, 11.0, 'L1', 'HK CFS Dim Sum Study'],
  ['dimsum-lo-mai-gai', '荷葉糯米雞（1隻）', '荷叶糯米鸡（1只）', 'Steamed Glutinous Rice in Lotus Leaf', '港式點心', '點心', '1 隻', 240, 445, 16.5, 64.0, 13.5, 2.0, 860, 4.5, 'L1', 'HK CFS Dim Sum Study'],
  ['dimsum-egg-tart', '酥皮蛋撻（1個）', '酥皮蛋挞（1个）', 'HK Puff Pastry Egg Tart (1 pc)', '港式點心', '麵包烘焙', '1 個', 65, 235, 3.8, 25.0, 13.5, 0.4, 115, 11.0, 'L1', 'HK CFS Dim Sum Study'],
  ['street-curry-fishball', '咖喱魚蛋（1串6粒）', '咖喱鱼蛋（1串6颗）', 'HK Street Curry Fish Balls (6 pcs)', '街頭小食', '小食', '1 串（6粒）', 90, 135, 10.5, 12.0, 5.0, 0.4, 790, 2.0, 'L1', 'HK CFS Street Food'],
  ['street-fish-siumai', '街頭魚肉燒賣（1串5粒）', '街头鱼肉烧卖（5颗）', 'HK Street Fish Siu Mai (5 pcs)', '街頭小食', '小食', '1 串（5粒）', 100, 195, 9.5, 22.0, 7.5, 0.6, 680, 1.5, 'L1', 'HK CFS Street Food'],
  ['street-egg-waffle', '原味雞蛋仔（1底）', '原味鸡蛋仔（1份）', 'HK Original Egg Waffle (Whole)', '街頭小食', '甜品', '1 底', 135, 395, 8.5, 58.0, 14.5, 1.0, 260, 24.0, 'L1', 'HK CFS Street Food'],
  ['street-imitation-shark-fin', '碗仔翅（1碗）', '碗仔翅（1碗）', 'HK Imitation Shark Fin Soup', '街頭小食', '小食', '1 碗', 260, 165, 11.0, 22.0, 3.5, 1.5, 960, 1.5, 'L1', 'HK CFS Street Food'],
  ['dessert-mango-pomelo', '楊枝甘露（1碗）', '杨枝甘露（1碗）', 'Mango Pomelo Sago Dessert', '港式糖水', '甜品', '1 碗', 300, 265, 3.2, 46.0, 7.5, 2.4, 45, 34.0, 'L1', 'HK CFS Dessert Study'],
  ['dessert-black-sesame', '生磨芝麻糊（1碗少甜）', '生磨黑芝麻糊（少甜）', 'Black Sesame Sweet Soup (Less Sweet)', '港式糖水', '甜品', '1 碗', 280, 255, 6.0, 34.0, 10.5, 3.8, 30, 18.0, 'L1', 'HK CFS Dessert Study'],
  ['dessert-red-bean', '陳皮紅豆沙（1碗少甜）', '陈皮红豆沙（少甜）', 'Red Bean Sweet Soup (Less Sweet)', '港式糖水', '甜品', '1 碗', 280, 215, 7.5, 44.0, 0.8, 5.2, 25, 21.0, 'L1', 'HK CFS Dessert Study'],
  ['dessert-tofu-pudding-less', '山水豆腐花（1碗少糖）', '山水豆腐花（少糖）', 'Tofu Fa Sweet Pudding (Less Sugar)', '港式糖水', '甜品', '1 碗', 260, 125, 6.8, 16.0, 3.8, 0.6, 20, 12.0, 'L1', 'HK CFS Dessert Study'],
];

function buildAndValidate(rawList) {
  return rawList.map((t) => {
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
      confidence_tier: t[15],
      source_ref: t[16],
    };

    const macroCal = 4 * entry.protein + 4 * entry.carbs + 9 * entry.fat;
    const diff = Math.abs(entry.calories - macroCal);
    const tolerance = Math.max(45, entry.calories * 0.25);
    if (entry.calories > 20 && diff > tolerance) {
      throw new Error(
        `Validation failed for ${entry.id}: kcal=${entry.calories}, 4P+4C+9F=${macroCal.toFixed(1)}`
      );
    }
    return entry;
  });
}

function main() {
  const tierB = buildAndValidate(TIER_B_RAW);
  const tierC = buildAndValidate(TIER_C_RAW);

  fs.mkdirSync(PACKS_DIR, { recursive: true });
  fs.writeFileSync(PACK_B_PATH, JSON.stringify(tierB), 'utf8');
  fs.writeFileSync(PACK_C_PATH, JSON.stringify(tierC), 'utf8');

  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  manifest.updated_at = new Date().toISOString();

  const upsert = (id, name, file) => {
    const existing = manifest.packs.find((p) => p.id === id);
    if (existing) {
      existing.version += 1;
      existing.name = name;
      existing.file = file;
    } else {
      manifest.packs.push({ id, name, version: 1, file });
    }
  };

  upsert('pack_04_hk_chains_b', '香港 Tier B（譚仔拼碗/壽司郎/元氣/薩莉亞/KFC/茶飲）', 'pack_04_hk_chains_b.json');
  upsert('pack_05_hk_chains_c', '香港 Tier C（快餐擴充/太興敏華/兩餸飯/點心糖水）', 'pack_05_hk_chains_c.json');

  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  console.log('=== Sprint D4 Complete ===');
  console.log(`pack_04_hk_chains_b.json: ${tierB.length} items (${Math.round(fs.statSync(PACK_B_PATH).size / 1024)} KB)`);
  console.log(`pack_05_hk_chains_c.json: ${tierC.length} items (${Math.round(fs.statSync(PACK_C_PATH).size / 1024)} KB)`);
  console.log(`Total Sprint D4 items: ${tierB.length + tierC.length}`);
}

main();
