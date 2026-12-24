import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function countLines(relPath: string): number {
  const full = path.join(ROOT, relPath);
  const content = fs.readFileSync(full, 'utf8');
  return content.split(/\r?\n/).length;
}

function listDirFiles(relDir: string, ext: string): string[] {
  const fullDir = path.join(ROOT, relDir);
  return fs
    .readdirSync(fullDir)
    .filter((f) => f.endsWith(ext))
    .map((f) => path.posix.join(relDir, f));
}

test('Core 2.0 modular UI and repository files stay strictly under 500 lines', () => {
  const checkedFiles = [
    'app/(tabs)/index.tsx',
    'app/profile-setting.tsx',
    'src/db/database.ts',
    'src/components/AiEstimateRefinerBox.tsx',
    'src/components/AiModelSelector.tsx',
    'src/components/AiTableDraftItemCard.tsx',
    'src/components/AiTableImportPanel.tsx',
    'src/components/EnergyBalanceSummaryGrid.tsx',
    'src/components/StatsAiMiniChat.tsx',
    'src/domain/aiModelCatalog.ts',
    'src/domain/mealInference.ts',
    'src/domain/nutrition.ts',
    'src/domain/nutritionTableCells.ts',
    'src/domain/nutritionTableParser.ts',
    'src/domain/rangeStatsMetrics.ts',
    ...listDirFiles('src/db/repos', '.ts'),
    ...listDirFiles('src/components/today', '.tsx'),
    ...listDirFiles('src/components/settings', '.tsx'),
  ];

  const violations: string[] = [];
  for (const rel of checkedFiles) {
    const lines = countLines(rel);
    if (lines >= 500) {
      violations.push(`${rel} (${lines} lines >= 500)`);
    }
  }

  assert.deepEqual(violations, []);
});
