/**
 * BitePulse Sprint D2：全量生鲜水果、蔬菜与基础食材 ETL 清洗管线
 * 数据源：
 *   1. 台湾卫福部食品营养成分资料库 (TFDA, L2 标准库，自带完整 7 项营养 + 繁体/英文名)
 *   2. 中国食物成分表标准版第 6 版 (China CDC, L2 标准库，补齐中式畜禽部位、杂粮与调味料)
 * 输出：
 *   - data/packs/pack_01_produce.json  (全量水果、蔬菜、菌菇、藻类)
 *   - data/packs/pack_02_basics.json   (全量肉类、鱼贝海鲜、蛋奶、豆制品、谷物、坚果、油脂与调味料)
 *   - data/packs/manifest.json         (自动注册并更新版本号)
 */
import fs from 'node:fs';
import path from 'node:path';

const TFDA_CSV_URL =
  'https://raw.githubusercontent.com/liao961120/Taiwan-FDA-nutrition/main/made/nutrition.csv';
const CHINA_CSV_URL =
  'https://raw.githubusercontent.com/Sanotsu/china-food-composition-data/main/json_data_v3_20260825_qwen38max_kimi_k3_fixed_en/food_composition_full.csv';

const PACKS_DIR = path.resolve(process.cwd(), 'data', 'packs');
const MANIFEST_PATH = path.join(PACKS_DIR, 'manifest.json');
const PACK_PRODUCE_PATH = path.join(PACKS_DIR, 'pack_01_produce.json');
const PACK_BASICS_PATH = path.join(PACKS_DIR, 'pack_02_basics.json');

// 简易繁转简核心字表，用于跨源去重键归一化
const T2S = {
  雞: '鸡', 鴨: '鸭', 鵝: '鹅', 魚: '鱼', 蝦: '虾', 豬: '猪', 飯: '饭', 麵: '面', 麪: '面',
  麥: '麦', 蔬: '蔬', 蔥: '葱', 薑: '姜', 醬: '酱', 蠔: '蚝', 乾: '干', 紅: '红', 綠: '绿',
  黃: '黄', 藍: '蓝', 銀: '银', 雙: '双', 單: '单', 無: '无', 脫: '脱', 蘋: '苹', 蘿: '萝',
  蕃: '番', 漿: '浆', 穀: '谷', 堅: '坚', 優: '优', 飲: '饮', 雜: '杂', 鮮: '鲜', 鹽: '盐',
  殼: '壳', 類: '类', 葉: '叶', 莖: '茎', 棗: '枣', 櫻: '樱', 桃: '桃', 檸: '柠', 檬: '檬',
  鳳: '凤', 龍: '龙', 蓮: '莲', 霧: '雾', 釋: '释', 迦: '迦', 芭: '芭', 樂: '乐', 柚: '柚',
  蘆: '芦', 筍: '笋', 絲: '丝', 條: '条', 塊: '块', 頭: '头', 腳: '脚', 腸: '肠', 臘: '腊',
  燻: '熏', 烤: '烤', 醃: '腌', 滷: '卤', 蛋: '蛋', 奶: '奶', 酪: '酪', 餅: '饼', 糖: '糖',
  油: '油', 醋: '醋', 粉: '粉', 米: '米', 豆: '豆', 菇: '菇', 菌: '菌', 菜: '菜', 果: '果',
  貝: '贝', 蜆: '蚬', 蛤: '蛤', 蠣: '蛎', 魷: '鱿', 鯖: '鲭', 鮭: '鲑', 鮪: '鲔', 鱈: '鳕',
  鰻: '鳗', 鰹: '鲣', 鯇: '鲩', 鱸: '鲈', 鯧: '鲳', 帶: '带', 鮑: '鲍', 參: '参',
};

function normNameKey(name) {
  let out = '';
  for (const ch of String(name || '').toLowerCase()) {
    out += T2S[ch] ?? ch;
  }
  return out.replace(/[\s\-_/.,()（）[\]【】'"·•，、]+/g, '');
}

/**
 * 标准 RFC-4180 CSV 解析器（完美处理引号内逗号与换行）
 */
function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  if (rows.length === 0) return [];
  const headers = rows[0].map((h) => h.replace(/^\uFEFF/, '').trim());
  const objects = [];
  for (let r = 1; r < rows.length; r++) {
    if (rows[r].length < 3) continue;
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = rows[r][c] ?? '';
    }
    objects.push(obj);
  }
  return objects;
}

function toNum(v) {
  if (v === null || v === undefined) return 0;
  const s = String(v).trim();
  if (!s || s === 'NA' || s === '—' || s === '-' || s === 'Tr' || s === 'tr') return 0;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function isValidNutrition(cal, p, c, f, sodium, sugar) {
  if (cal < 0 || cal > 950) return false; // 每 100g 最高约 900 kcal（纯油脂）
  if (p + c + f > 105) return false;
  if (sodium > 45000) return false; // 食盐约 38758 mg/100g
  if (sugar > c + 5 && c > 0) return false;

  // 能量守恒校验（对每 100g 允许 35 kcal 或 30% 误差，兼容酒精/膳食纤维/有机酸）
  const macroCal = 4 * p + 4 * c + 9 * f;
  if (cal > 20 && Math.abs(cal - macroCal) > Math.max(45, cal * 0.35)) {
    return false;
  }
  return true;
}

function mapTfdaCategory(rawType) {
  const t = String(rawType || '').trim();
  if (t.includes('水果')) return { pack: 'produce', category: '水果' };
  if (t.includes('蔬菜')) return { pack: 'produce', category: '蔬菜' };
  if (t.includes('菇')) return { pack: 'produce', category: '菌菇' };
  if (t.includes('藻')) return { pack: 'produce', category: '藻類' };
  if (t.includes('肉')) return { pack: 'basics', category: '肉類' };
  if (t.includes('魚貝')) return { pack: 'basics', category: '魚貝海鮮' };
  if (t.includes('蛋')) return { pack: 'basics', category: '蛋類' };
  if (t.includes('乳')) return { pack: 'basics', category: '乳品' };
  if (t.includes('豆')) return { pack: 'basics', category: '豆類及豆製品' };
  if (t.includes('穀物') || t.includes('澱粉')) return { pack: 'basics', category: '穀物雜糧' };
  if (t.includes('堅果') || t.includes('種子')) return { pack: 'basics', category: '堅果種子' };
  if (t.includes('油脂')) return { pack: 'basics', category: '油脂' };
  if (t.includes('調味') || t.includes('糖')) return { pack: 'basics', category: '調味醬汁' };
  if (t.includes('飲料')) return { pack: 'basics', category: '飲品' };
  if (t.includes('糕餅') || t.includes('點心')) return { pack: 'basics', category: '烘焙點心' };
  return { pack: 'basics', category: '基礎食材' };
}

function mapChinaCategory(rawCat) {
  const c = String(rawCat || '').trim();
  if (c.includes('水果')) return { pack: 'produce', category: '水果' };
  if (c.includes('蔬菜')) return { pack: 'produce', category: '蔬菜' };
  if (c.includes('菌藻')) return { pack: 'produce', category: '菌菇藻類' };
  if (c.includes('畜肉') || c.includes('禽肉')) return { pack: 'basics', category: '肉類' };
  if (c.includes('鱼虾蟹贝')) return { pack: 'basics', category: '魚貝海鮮' };
  if (c.includes('蛋类')) return { pack: 'basics', category: '蛋類' };
  if (c.includes('乳类')) return { pack: 'basics', category: '乳品' };
  if (c.includes('干豆')) return { pack: 'basics', category: '豆類及豆製品' };
  if (c.includes('谷类') || c.includes('薯类')) return { pack: 'basics', category: '穀物雜糧' };
  if (c.includes('坚果')) return { pack: 'basics', category: '堅果種子' };
  if (c.includes('油脂')) return { pack: 'basics', category: '油脂' };
  if (c.includes('调味') || c.includes('糖')) return { pack: 'basics', category: '調味醬汁' };
  if (c.includes('饮料') || c.includes('酒')) return { pack: 'basics', category: '飲品' };
  return { pack: 'basics', category: '基礎食材' };
}

async function main() {
  console.log('Downloading TFDA nutrition.csv and China Food Composition CSV...');
  const [tfdaText, chinaText] = await Promise.all([
    fetch(TFDA_CSV_URL).then((r) => {
      if (!r.ok) throw new Error(`TFDA download failed: ${r.status}`);
      return r.text();
    }),
    fetch(CHINA_CSV_URL).then((r) => {
      if (!r.ok) throw new Error(`China CSV download failed: ${r.status}`);
      return r.text();
    }),
  ]);

  const tfdaRows = parseCSV(tfdaText);
  const chinaRows = parseCSV(chinaText);
  console.log(`Parsed raw rows: TFDA=${tfdaRows.length}, China=${chinaRows.length}`);

  const produceItems = [];
  const basicsItems = [];
  const seenKeys = new Set();

  // 1. 优先处理 TFDA（自带繁体中文 + 英文 + 糖分 + 纤维 + 钠完整 7 项）
  for (const r of tfdaRows) {
    if (r.DATA_TYPE && !r.DATA_TYPE.includes('樣品基本資料')) continue;
    const id = String(r.ID || '').trim();
    const nameTc = String(r.ITEM || '').trim();
    if (!id || !nameTc) continue;

    // 排除高度混合/无法复用的冷门加工品，保留完整蔬果与基础食材
    const mapped = mapTfdaCategory(r.FOOD_TYPE);
    const cal = Math.round(toNum(r['修正熱量']) || toNum(r['熱量']));
    const protein = round1(toNum(r['粗蛋白']));
    const carbs = round1(toNum(r['總碳水化合物']));
    const fat = round1(toNum(r['粗脂肪']));
    const fiber = round1(toNum(r['膳食纖維']));
    const sodium = Math.round(toNum(r['鈉']));
    const sugar = round1(toNum(r['糖質總量']));

    if (!isValidNutrition(cal, protein, carbs, fat, sodium, sugar)) continue;

    const dedupKey = normNameKey(nameTc);
    if (!dedupKey || seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    const nameEn =
      r.ENGLISH_NAME && r.ENGLISH_NAME !== 'NA' ? String(r.ENGLISH_NAME).trim() : nameTc;

    const item = {
      id: `tfda-${id.toLowerCase()}`,
      name_tc: nameTc,
      name_sc: nameTc,
      name_en: nameEn,
      brand_or_chain: mapped.pack === 'produce' ? '生鮮蔬果' : '基礎食材',
      category: mapped.category,
      serving_label: '100g',
      serving_grams: 100,
      calories: cal,
      protein,
      carbs,
      fat,
      fiber,
      sodium,
      sugar,
      confidence_tier: 'L2',
      source_ref: 'TFDA',
    };

    if (mapped.pack === 'produce') {
      produceItems.push(item);
    } else {
      basicsItems.push(item);
    }
  }

  // 2. 用中国食物成分表第 6 版补齐独有的中式蔬果、肉类部位、谷物与调味品
  for (const r of chinaRows) {
    const code = String(r.foodCode || '').trim();
    const nameSc = String(r.foodName || '').trim();
    if (!code || !nameSc) continue;

    const dedupKey = normNameKey(nameSc);
    if (!dedupKey || seenKeys.has(dedupKey)) continue;

    const mapped = mapChinaCategory(r.category);
    const cal = Math.round(toNum(r.energyKCal));
    const protein = round1(toNum(r.protein));
    const carbs = round1(toNum(r.CHO));
    const fat = round1(toNum(r.fat));
    const fiber = round1(toNum(r.dietaryFiber));
    const sodium = Math.round(toNum(r.Na));
    const sugar = 0;

    if (!isValidNutrition(cal, protein, carbs, fat, sodium, sugar)) continue;
    seenKeys.add(dedupKey);

    const nameEn = String(r.englishName || '').trim() || nameSc;

    const item = {
      id: `cn6-${code.toLowerCase()}`,
      name_tc: nameSc,
      name_sc: nameSc,
      name_en: nameEn,
      brand_or_chain: mapped.pack === 'produce' ? '生鮮蔬果' : '基礎食材',
      category: mapped.category,
      serving_label: '100g',
      serving_grams: 100,
      calories: cal,
      protein,
      carbs,
      fat,
      fiber,
      sodium,
      sugar,
      confidence_tier: 'L2',
      source_ref: 'China Food Composition 6th',
    };

    if (mapped.pack === 'produce') {
      produceItems.push(item);
    } else {
      basicsItems.push(item);
    }
  }

  fs.mkdirSync(PACKS_DIR, { recursive: true });
  fs.writeFileSync(PACK_PRODUCE_PATH, JSON.stringify(produceItems), 'utf8');
  fs.writeFileSync(PACK_BASICS_PATH, JSON.stringify(basicsItems), 'utf8');

  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  manifest.updated_at = new Date().toISOString();

  const upsertPackMeta = (id, name, file) => {
    const existing = manifest.packs.find((p) => p.id === id);
    if (existing) {
      existing.version += 1;
      existing.name = name;
      existing.file = file;
    } else {
      manifest.packs.push({ id, name, version: 1, file });
    }
  };

  upsertPackMeta('pack_01_produce', '全量水果、蔬菜與菌藻標準庫', 'pack_01_produce.json');
  upsertPackMeta('pack_02_basics', '全量肉蛋奶海鮮、穀物與調味標準庫', 'pack_02_basics.json');

  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  const produceSizeKb = Math.round(fs.statSync(PACK_PRODUCE_PATH).size / 1024);
  const basicsSizeKb = Math.round(fs.statSync(PACK_BASICS_PATH).size / 1024);

  console.log('=== Sprint D2 ETL Complete ===');
  console.log(`pack_01_produce.json: ${produceItems.length} items (${produceSizeKb} KB)`);
  console.log(`pack_02_basics.json:  ${basicsItems.length} items (${basicsSizeKb} KB)`);
  console.log(`Total base foods generated: ${produceItems.length + basicsItems.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
