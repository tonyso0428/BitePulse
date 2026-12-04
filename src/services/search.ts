/**
 * 轻量级简繁互通归一化搜索引擎
 * - 零外部重型依赖，React Native / Android / iOS / Web 原生秒级响应
 * - 覆盖日常餐饮、香港连锁餐厅、食材、饮品高频繁简字及异体词映射
 * - 写入数据库与用户输入搜索时均通过 normalizeSearchKey 生成统一检索键
 */

const TRAD_TO_SIMP_CHAR_MAP: Record<string, string> = {
  // 高频餐饮与香港连锁品牌用字
  樂: '乐',
  雞: '鸡',
  鴨: '鸭',
  鵝: '鹅',
  魚: '鱼',
  蝦: '虾',
  蟹: '蟹',
  豬: '猪',
  飯: '饭',
  麵: '面',
  麪: '面',
  麥: '麦',
  當: '当',
  勞: '劳',
  薩: '萨',
  亞: '亚',
  譚: '谭',
  雲: '云',
  線: '线',
  燒: '烧',
  臘: '腊',
  腸: '肠',
  蛋: '蛋',
  餅: '饼',
  包: '包',
  餃: '饺',
  餛: '馄',
  湯: '汤',
  粥: '粥',
  粉: '粉',
  凍: '冻',
  熱: '热',
  檸: '柠',
  茶: '茶',
  奶: '奶',
  啡: '啡',
  糖: '糖',
  鹽: '盐',
  鈉: '钠',
  纖: '纤',
  維: '维',
  質: '质',
  飽: '饱',
  餐: '餐',
  廳: '厅',
  館: '馆',
  店: '店',
  點: '点',
  鮮: '鲜',
  蔬: '蔬',
  菜: '菜',
  蔥: '葱',
  蒜: '蒜',
  薑: '姜',
  醬: '酱',
  醋: '醋',
  蠔: '蚝',
  乾: '干',
  濕: '湿',
  炒: '炒',
  煎: '煎',
  炸: '炸',
  焗: '焗',
  蒸: '蒸',
  滷: '卤',
  燉: '炖',
  燜: '焖',
  滑: '滑',
  脆: '脆',
  香: '香',
  辣: '辣',
  酸: '酸',
  甜: '甜',
  鹹: '咸',
  紅: '红',
  綠: '绿',
  黃: '黄',
  藍: '蓝',
  黑: '黑',
  白: '白',
  銀: '银',
  金: '金',
  雙: '双',
  單: '单',
  無: '无',
  減: '减',
  低: '低',
  高: '高',
  全: '全',
  脫: '脱',
  脂: '脂',
  原: '原',
  味: '味',
  芝: '芝',
  士: '士',
  漢: '汉',
  堡: '堡',
  薯: '薯',
  條: '条',
  塊: '块',
  翼: '翼',
  腿: '腿',
  胸: '胸',
  排: '排',
  扒: '扒',
  絲: '丝',
  片: '片',
  粒: '粒',
  丸: '丸',
  卷: '卷',
  捲: '卷',
  糰: '团',
  飯糰: '饭团',
  壽: '寿',
  司: '司',
  烏: '乌',
  冬: '冬',
  拉: '拉',
  意: '意',
  通: '通',
  沙: '沙',
  律: '律',
  果: '果',
  蘋: '苹',
  蕉: '蕉',
  莓: '莓',
  芒: '芒',
  檸茶: '柠茶',
  鴛: '鸳',
  鴦: '鸯',
  菠: '菠',
  蘿: '萝',
  西: '西',
  多: '多',
  治: '治',
  吐: '吐',
  司機: '司机',
  咖: '咖',
  喱: '喱',
  哩: '哩',
  蕃: '番',
  茄: '茄',
  菇: '菇',
  筍: '笋',
  豆: '豆',
  腐: '腐',
  漿: '浆',
  燕: '燕',
  穀: '谷',
  堅: '坚',
  核: '核',
  杏: '杏',
  腰: '腰',
  優: '优',
  格: '格',
  乳: '乳',
  酪: '酪',
  飲: '饮',
  品: '品',
  礦: '矿',
  泉: '泉',
  氣: '气',
  泡: '泡',
  蘇: '苏',
  打: '打',
  運: '运',
  動: '动',
  體: '体',
  重: '重',
  組: '组',
  合: '合',
  套: '套',
  標: '标',
  準: '准',
  份: '份',
  個: '个',
  隻: '只',
  碗: '碗',
  碟: '碟',
  杯: '杯',
  瓶: '瓶',
  罐: '罐',
  盒: '盒',
  支: '支',
  廣: '广',
  東: '东',
  港: '港',
  台: '台',
  臺: '台',
  灣: '湾',
  國: '国',
  際: '际',
  進: '进',
  口: '口',
  便: '便',
  利: '利',
  超: '超',
  市: '市',
  雜: '杂',
  錦: '锦',
  揚: '扬',
  州: '州',
  干炒: '干炒',
  乾炒: '干炒',
  河: '河',
  瀨: '濑',
  貴: '贵',
  妃: '妃',
  叉: '叉',
  油: '油',
  切: '切',
  斬: '斩',
  料: '料',
  雙拼: '双拼',
  單拼: '单拼',
  三寶: '三宝',
  寶: '宝',
  鐵: '铁',
  板: '板',
  焗飯: '焗饭',
  意粉: '意粉',
  龍: '龙',
  蝦仁: '虾仁',
  帶: '带',
  子: '子',
  魷: '鱿',
  墨: '墨',
  鰻: '鳗',
  鮭: '鲑',
  三文: '三文',
  吞拿: '吞拿',
  鮪: '鲔',
  蜆: '蚬',
  蟶: '蛏',
  螺: '螺',
  鮑: '鲍',
  參: '参',
  翅: '翅',
  肚: '肚',
  筋: '筋',
  腩: '腩',
  腱: '腱',
  柳: '柳',
  肉: '肉',
  鬆: '松',
  脯: '脯',
  乾果: '干果',
};

const PHRASE_ALIASES: Array<[RegExp, string]> = [
  [/7-11|7eleven|7 eleven|七仔/gi, '7-eleven'],
  [/circle\s*k|ok便利店|ok便利/gi, 'ok便利店'],
  [/mcdonald'?s|m記|m记|麥記|麦记/gi, '麦当劳'],
  [/saizeriya/gi, '萨莉亚'],
  [/yoshinoya/gi, '吉野家'],
  [/fairwood/gi, '大快活'],
  [/cafe\s*de\s*coral/gi, '大家乐'],
  [/maxim'?s\s*mx|美心mx/gi, '美心mx'],
  [/tamjai\s*samgor|三哥/gi, '谭仔三哥'],
  [/tamjai/gi, '谭仔'],
];

/**
 * 将任意繁/简/英混合文本归一化为统一小写简体检索键
 */
export function normalizeSearchKey(input: string): string {
  if (!input) return '';

  let normalized = input.trim().toLowerCase();

  // 单字繁转简
  let converted = '';
  for (const ch of normalized) {
    converted += TRAD_TO_SIMP_CHAR_MAP[ch] ?? ch;
  }
  normalized = converted;

  // 去除标点与多余空白，保留中英文与数字
  normalized = normalized.replace(/[\s\-_/.,()（）[\]【】'"·•]+/g, '');
  return normalized;
}

/**
 * 为食物条目生成包含别名与繁简归一化的完整 search_key
 */
export function buildFoodSearchKey(parts: Array<string | null | undefined>): string {
  const rawJoined = parts.filter(Boolean).join(' ');
  const baseKey = normalizeSearchKey(rawJoined);

  const extraAliases: string[] = [];
  for (const [pattern, canonical] of PHRASE_ALIASES) {
    if (pattern.test(rawJoined)) {
      extraAliases.push(normalizeSearchKey(canonical));
    }
  }

  return Array.from(new Set([baseKey, ...extraAliases].filter(Boolean))).join(' ');
}

/**
 * 判断食物的 search_key 是否命中用户输入的关键词（支持多词空格分词 & 简繁互通）
 */
export function matchesSearchQuery(searchKey: string, query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;

  const tokens = trimmed
    .split(/\s+/)
    .map((token) => {
      let expanded = token;
      for (const [pattern, canonical] of PHRASE_ALIASES) {
        if (pattern.test(expanded)) {
          expanded = canonical;
          break;
        }
      }
      return normalizeSearchKey(expanded);
    })
    .filter(Boolean);

  return tokens.every((token) => searchKey.includes(token));
}
