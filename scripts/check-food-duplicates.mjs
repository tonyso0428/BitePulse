import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const PACKS_DIR = path.join(ROOT, 'data', 'packs');

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[\s()（）【】[\]·\-_/]/g, '');
}

export function loadExistingFoodNames() {
  const names = new Set();
  const ids = new Set();
  for (const file of fs.readdirSync(PACKS_DIR)) {
    if (!file.endsWith('.json') || file === 'manifest.json') continue;
    const arr = JSON.parse(fs.readFileSync(path.join(PACKS_DIR, file), 'utf8'));
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      if (item.id) ids.add(item.id);
      if (item.name_tc) names.add(`${norm(item.brand_or_chain)}::${norm(item.name_tc)}`);
      if (item.name_sc) names.add(`${norm(item.brand_or_chain)}::${norm(item.name_sc)}`);
    }
  }
  return { names, ids };
}

if (process.argv[2]) {
  const candidatePath = path.resolve(process.argv[2]);
  const candidates = JSON.parse(fs.readFileSync(candidatePath, 'utf8'));
  const { names, ids } = loadExistingFoodNames();
  const fresh = [];
  const dupes = [];
  for (const item of candidates) {
    const keyTc = `${norm(item.brand_or_chain)}::${norm(item.name_tc)}`;
    const keySc = `${norm(item.brand_or_chain)}::${norm(item.name_sc)}`;
    if (ids.has(item.id) || names.has(keyTc) || names.has(keySc)) {
      dupes.push(`${item.brand_or_chain} | ${item.name_tc}`);
    } else {
      fresh.push(item);
    }
  }
  console.log(`Fresh (${fresh.length}):`, fresh.map((x) => `${x.brand_or_chain} | ${x.name_tc}`).join('\n'));
  console.log(`Duplicates skipped (${dupes.length}):`, dupes.join('\n'));
}
