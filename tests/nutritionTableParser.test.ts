import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeAiExtractedTableItems,
  parseAiTableJsonText,
  parseNutritionTableRows,
  parseNutritionTableText,
} from '../src/domain/nutritionTableParser.ts';

test('parses horizontal multi-row Excel matrix with preamble title row and drops trailing Total row', () => {
  const matrix = [
    ['香港茶餐廳午餐 AI 營養估算表'],
    [],
    ['食物名稱', '品牌', '份量(g)', '熱量 (kcal)', '蛋白質', '碳水', '脂肪', '膳食纖維', '鈉', '糖'],
    ['手撕雞飯（少飯）', '大快活', '480g', '620 kcal', '42.5g', '68g', '18.2g', '2.5g', '1150mg', '3.5g'],
    ['鐵觀音芝士肉鬆雞蛋仔', '天仁茗茶 HK', 195, '600-750 kcal', '20.1 g', '72.4 g', '22.8 g', '<0.5g', '0.74g', '27.5g'],
    ['合計 / Total', '', '675g', '1348 kcal', '62.6g', '140.4g', '41.0g', '3.0g', '1890mg', '31.0g'],
  ];

  const items = parseNutritionTableRows(matrix);
  assert.equal(items.length, 2);
  assert.equal(items[0].name, '手撕雞飯（少飯）');
  assert.equal(items[0].brand, '大快活');
  assert.equal(items[0].serving_grams, 480);
  assert.equal(items[0].calories, 620);
  assert.equal(items[0].sodium, 1150);

  // Range 600-750 -> conservative 85th pct = 728; sodium '0.74g' -> 740mg; '<0.5g' -> 0.5
  assert.equal(items[1].name, '鐵觀音芝士肉鬆雞蛋仔');
  assert.equal(items[1].calories, 728);
  assert.equal(items[1].fiber, 0.5);
  assert.equal(items[1].sodium, 740);
});

test('keeps sole Total row when table has no individual item rows', () => {
  const matrix = [
    ['品項', '卡路里', '蛋白質(g)', '碳水(g)', '脂肪(g)'],
    ['總計', '580', '20.1', '72.4', '22.8'],
  ];
  const items = parseNutritionTableRows(matrix, { fallbackName: '自製減脂餐' });
  assert.equal(items.length, 1);
  assert.equal(items[0].name, '自製減脂餐');
  assert.equal(items[0].calories, 580);
});

test('parses vertical 2-column Key-Value table including kJ and salt-in-grams conversion', () => {
  const matrix = [
    ['營養項目', '每份數值'],
    ['食物名稱', '日式無糖茶點'],
    ['淨重', '120g'],
    ['能量', '2426 kJ'],
    ['蛋白質 (Protein)', '15.2 g'],
    ['碳水化合物', '60.0 g'],
    ['脂肪 (Fat)', '21.0 g'],
    ['膳食纖維', '3.1 g'],
    ['食塩相当量', '1.9 g'],
    ['糖分', '18.5 g'],
  ];

  const items = parseNutritionTableRows(matrix, { fallbackName: '匯入食物' });
  assert.equal(items.length, 1);
  assert.equal(items[0].name, '日式無糖茶點');
  assert.equal(items[0].serving_grams, 120);
  assert.equal(items[0].calories, 580); // round(2426 / 4.184)
  assert.equal(items[0].sodium, 747); // round(1.9 * 393.4)
  assert.equal(items[0].sugar, 18.5);
});

test('parses pasted Markdown pipe table and ignores alignment separator rows', () => {
  const md = `
以下是幫你推算的營養成分表：

| 菜品 | 熱量 | 蛋白 | 碳水 | 脂肪 | 纖維 | 鈉(mg) | 糖(g) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 烤雞胸沙律 | 320 kcal | 38g | 14g | 11g | 4.5g | 560 | 4g |
| 無糖豆漿 | 105 kcal | 10.2g | 5.1g | 4.8g | 1.2g | 85 | 1.2g |
| **總計** | **425 kcal** | **48.2g** | **19.1g** | **15.8g** | **5.7g** | **645** | **5.2g** |
  `;

  const items = parseNutritionTableText(md);
  assert.equal(items.length, 2);
  assert.equal(items[0].name, '烤雞胸沙律');
  assert.equal(items[0].calories, 320);
  assert.equal(items[1].name, '無糖豆漿');
  assert.equal(items[1].protein, 10.2);
});

test('normalizes AI screenshot JSON items and drops summary row when individual items exist', () => {
  const normalized = normalizeAiExtractedTableItems([
    { name: '叉燒飯', calories: '680 kcal', protein: '28g', carbs: 85, fat: 22, sodium: '1280mg' },
    { name: '合計', calories: 680, protein: 28, carbs: 85, fat: 22, sodium: 1280 },
  ]);
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].name, '叉燒飯');
  assert.equal(normalized[0].calories, 680);
  assert.equal(normalized[0].sodium, 1280);
});

test('parseAiTableJsonText extracts fenced JSON arrays, wrapped { items } objects, and single objects', () => {
  const fencedArray = '好的，以下是提取結果：\n```json\n[{"name":"鮮蝦雲吞麵","calories":"460 kcal","protein":24,"carbs":58,"fat":12,"sodium":"1520mg"},{"name":"總計","calories":460,"protein":24,"carbs":58,"fat":12,"sodium":1520}]\n```';
  const res1 = parseAiTableJsonText(fencedArray);
  assert.equal(res1.length, 1);
  assert.equal(res1[0].name, '鮮蝦雲吞麵');
  assert.equal(res1[0].calories, 460);
  assert.equal(res1[0].sodium, 1520);

  const wrappedObj = '{"items":[{"name":"凍檸茶（少甜）","serving_label":"1 杯 (350ml)","calories":95,"carbs":23,"sugar":21}]}';
  const res2 = parseAiTableJsonText(wrappedObj);
  assert.equal(res2.length, 1);
  assert.equal(res2[0].name, '凍檸茶（少甜）');
  assert.equal(res2[0].serving_grams, 350);
  assert.equal(res2[0].sugar, 21);
});

test('parseNutritionTableText handles RFC-4180 quoted CSV cells containing commas', () => {
  const csv = [
    '食物名稱,熱量(kcal),蛋白質(g),碳水(g),脂肪(g)',
    '"香煎雞扒飯, 少飯走汁",590,41.5,62.0,18.0',
  ].join('\n');
  const items = parseNutritionTableText(csv);
  assert.equal(items.length, 1);
  assert.equal(items[0].name, '香煎雞扒飯, 少飯走汁');
  assert.equal(items[0].calories, 590);
  assert.equal(items[0].protein, 41.5);
});

test('HK 1+7 table preserves Total Fat and Total Sugar without being overwritten by Saturated/Trans Fat or Added Sugars, and drops merged/indexed summary row', () => {
  const matrix = [
    ['整餐熱量: 1348 kcal', '總蛋白質: 62.6g'],
    [
      '#',
      '食物名稱',
      '克重',
      '熱量 (kcal)',
      '蛋白質 (g)',
      '碳水化合物 (g)',
      '總脂肪 (g)',
      '飽和脂肪 (g)',
      '反式脂肪 (g)',
      '膳食纖維 (g)',
      '糖 g',
      '添加糖 (g)',
      '鈉 (mg)',
      '%NRV',
    ],
    ['1', '鐵觀音芝士肉鬆雞蛋仔', '195g', '2426 kJ / 580 kcal', '20.1', '72.4', '22.8', '8.4', '0', '2.2', '27.5', '0', '食鹽 1.9g', '29%'],
    ['2', '無糖鐵觀音冷泡茶', '500ml', '0', '0', '0', '0', '0', '0', '0', '0', '0', '15', '1%'],
    ['全餐合計：', '', '695g', '580', '20.1', '72.4', '22.8', '8.4', '0', '2.2', '27.5', '0', '762', '30%'],
  ];

  const items = parseNutritionTableRows(matrix);
  assert.equal(items.length, 2);
  assert.equal(items[0].name, '鐵觀音芝士肉鬆雞蛋仔');
  assert.equal(items[0].serving_grams, 195);
  assert.equal(items[0].calories, 580);
  assert.equal(items[0].fat, 22.8);
  assert.equal(items[0].sugar, 27.5);
  assert.equal(items[0].sodium, 747); // 1.9g salt * 393.4
});

test('parses Markdown bulleted Key-Value nutrition list including fat, sodium, sugar, and single-hyphen GFM dividers', () => {
  const bulleted = `
- 食物名稱: 港式叉燒滑蛋飯（少飯）
- 份量: 420g
- 熱量: 685 kcal
- 蛋白質: 31.5g
- 碳水: 74g
- 脂肪: 28.2g
  - 飽和脂肪: 9.1g
  - 反式脂肪: 0g
- 膳食纖維: 1.8g
- 鈉: 1380mg
- 糖: 12.4g
  - 添加糖: 0g
  `;
  const kvItems = parseNutritionTableText(bulleted);
  assert.equal(kvItems.length, 1);
  assert.equal(kvItems[0].name, '港式叉燒滑蛋飯（少飯）');
  assert.equal(kvItems[0].fat, 28.2);
  assert.equal(kvItems[0].sodium, 1380);
  assert.equal(kvItems[0].sugar, 12.4);

  const gfm1Hyphen = [
    '| 品名 | 熱量 | 蛋白 | 碳水 | 脂肪 |',
    '| - | :- | -: | :-: | - |',
    '| 水煮蛋 | 72 | 6.3 | 0.4 | 4.8 |',
  ].join('\n');
  const mdItems = parseNutritionTableText(gfm1Hyphen);
  assert.equal(mdItems.length, 1);
  assert.equal(mdItems[0].name, '水煮蛋');
  assert.equal(mdItems[0].calories, 72);
});

test('parseNutritionTableText prefers CSV table over colon preamble lines, and parseAiTableJsonText handles non-JSON or bracketed prose safely', () => {
  const csvWithPreamble = [
    '以下是估算結果：',
    '總熱量：425 kcal',
    '食物名稱,熱量(kcal),蛋白質(g),碳水(g),脂肪(g)',
    '烤雞胸沙律,320,38,14,11',
    '無糖豆漿,105,10.2,5.1,4.8',
  ].join('\n');
  const csvItems = parseNutritionTableText(csvWithPreamble);
  assert.equal(csvItems.length, 2);
  assert.equal(csvItems[0].name, '烤雞胸沙律');
  assert.equal(csvItems[1].name, '無糖豆漿');

  assert.deepEqual(parseAiTableJsonText('抱歉，圖片中未見營養表格。'), []);

  const bracketedProse = '[提取結果] [{"name":"茶葉蛋","brand":"null","calories":75,"protein":6.5,"carbs":1.2,"fat":5.0}]';
  const parsed = parseAiTableJsonText(bracketedProse);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, '茶葉蛋');
  assert.equal(parsed[0].brand, null);
});

test('handles thousands commas and name commas in Key:Value lists, unspaced 2426kJ, Chinese 克/毫升 serving weights, and trailing colons in 2-col tables', () => {
  const kvThousands = [
    '品項: 叉燒飯, 少飯',
    '份量: 1碗 (380克)',
    '熱量: 1,150 kcal',
    '蛋白質: 32g',
    '碳水: 125g',
    '脂肪: 56g',
    '鈉: 1,450 mg',
  ].join('\n');
  const kvRes = parseNutritionTableText(kvThousands);
  assert.equal(kvRes.length, 1);
  assert.equal(kvRes[0].name, '叉燒飯, 少飯');
  assert.equal(kvRes[0].serving_grams, 380);
  assert.equal(kvRes[0].calories, 1150);
  assert.equal(kvRes[0].protein, 32);
  assert.equal(kvRes[0].sodium, 1450);

  const verticalUnspacedKj = [
    ['Name:', '特濃茶飲'],
    ['容量：', '1杯 (350毫升)'],
    ['能量：', '2426kJ'],
    ['蛋白質：', '4.2g'],
    ['碳水：', '45g'],
    ['脂肪：', '9.5g'],
    ['糖：', '18.5g'],
  ];
  const vRes = parseNutritionTableRows(verticalUnspacedKj);
  assert.equal(vRes.length, 1);
  assert.equal(vRes[0].name, '特濃茶飲');
  assert.equal(vRes[0].serving_grams, 350);
  assert.equal(vRes[0].calories, 580);
  assert.equal(vRes[0].sugar, 18.5);

  const dualUnspaced = parseNutritionTableRows([
    ['食物', '份量', '熱量', '蛋白', '碳水', '脂肪'],
    ['飯糰', '120克', '2426kJ/580kcal', '8g', '40g', '5g'],
    ['家庭裝無糖茶', '1,250ml', '0kcal', '0g', '0g', '0g'],
  ]);
  assert.equal(dualUnspaced.length, 2);
  assert.equal(dualUnspaced[0].serving_grams, 120);
  assert.equal(dualUnspaced[0].calories, 580);
  assert.equal(dualUnspaced[1].serving_grams, 1250);
});
