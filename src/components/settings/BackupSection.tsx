import React, { useMemo, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/src/components/Card';
import { exportAllDataAsJson, importAllDataFromJson } from '@/src/db/database';
import { exportRecordsToExcel, pickAndImportExcelRecords } from '@/src/services/excelExport';
import { Radius, Spacing, ThemeColors } from '@/src/theme/tokens';
import { useTheme } from '@/src/theme/useTheme';
import { formatDateISO, shiftDateISO } from '@/src/utils/date';

interface BackupSectionProps {
  bootstrap: () => Promise<void>;
  onNotice: (msg: string) => void;
}

export function BackupSection({ bootstrap, onNotice }: BackupSectionProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [showImportBox, setShowImportBox] = useState(false);
  const [importJson, setImportJson] = useState('');

  const handleExportExcelPreset = async (mode: 'today' | '30d' | 'all') => {
    try {
      const today = formatDateISO();
      if (mode === 'today') {
        const res = await exportRecordsToExcel({
          startDate: today,
          endDate: today,
          label: today,
        });
        onNotice(`✓ 已匯出今日 Excel：${res.fileName}`);
      } else if (mode === '30d') {
        const start = shiftDateISO(today, -29);
        const res = await exportRecordsToExcel({
          startDate: start,
          endDate: today,
          label: `${start}_to_${today}`,
        });
        onNotice(`✓ 已匯出近 30 天 Excel：${res.fileName}`);
      } else {
        const res = await exportRecordsToExcel({ label: `ALL_${today}` });
        onNotice(`✓ 已匯出全部紀錄 Excel：${res.fileName}`);
      }
    } catch (err) {
      Alert.alert(
        '匯出 Excel 失敗',
        err instanceof Error ? err.message : '無法產生 .xlsx 檔案，請重試。'
      );
    }
  };

  const handleImportExcel = async () => {
    try {
      const result = await pickAndImportExcelRecords();
      if (result.canceled || !result.summary) return;
      await bootstrap();
      const s = result.summary;
      const parts = [`飲食 ${s.importedFoods} 筆`, `運動 ${s.importedWorkouts} 筆`];
      if (s.importedWeights > 0) parts.push(`體重 ${s.importedWeights} 筆`);
      if (s.importedWaterDays > 0) parts.push(`飲水 ${s.importedWaterDays} 天`);
      const dupHint = s.skippedDuplicates > 0 ? `（自動跳過 ${s.skippedDuplicates} 筆重複）` : '';
      onNotice(`✓ 已從 Excel 匯入：${parts.join('、')}${dupHint}`);
    } catch (err) {
      Alert.alert(
        '匯入 Excel 失敗',
        err instanceof Error ? err.message : '無法解析此 .xlsx 檔案，請確認格式正確。'
      );
    }
  };

  const handleExportBackup = async () => {
    try {
      const json = await exportAllDataAsJson();
      await Share.share({
        title: 'BitePulse JSON 備份',
        message: json,
      });
      onNotice('已匯出 JSON 備份（API Key 已自動脫敏）');
    } catch {
      onNotice('匯出失敗，請重試');
    }
  };

  const handleImportBackup = async () => {
    if (!importJson.trim()) return;
    try {
      const stats = await importAllDataFromJson(importJson.trim());
      await bootstrap();
      setImportJson('');
      setShowImportBox(false);
      onNotice(
        `還原成功：食物 ${stats.foods}、飲食 ${stats.foodLogs}、運動 ${stats.workoutLogs}、體重 ${stats.weightLogs}`
      );
    } catch (err) {
      Alert.alert(
        '還原失敗',
        err instanceof Error ? err.message : '請確認貼上的 JSON 格式完整無誤。'
      );
    }
  };

  return (
    <>
      <Card style={styles.card}>
        <Text style={styles.aboutSubheading}>Excel 試算表雙向匯出與匯入 (.xlsx)</Text>
        <Text style={styles.aboutText}>
          統一固定格式（含「飲食明細 / 運動明細 / 體重記錄 / 每日彙總」工作表）。你可匯出備份，換新版 APK 或新手機時直接選取同一份 .xlsx 檔案自動按日期與餐次匯入，並自動跳過重複記錄！
        </Text>
        <View style={[styles.chipRow, { marginTop: Spacing.md }]}>
          <Pressable
            style={styles.secondaryBtn}
            onPress={() => handleExportExcelPreset('today')}
          >
            <Text style={styles.secondaryBtnText}>匯出今日 (.xlsx)</Text>
          </Pressable>
          <Pressable
            style={styles.secondaryBtn}
            onPress={() => handleExportExcelPreset('30d')}
          >
            <Text style={styles.secondaryBtnText}>匯出近 30 天 (.xlsx)</Text>
          </Pressable>
          <Pressable style={styles.secondaryBtn} onPress={() => handleExportExcelPreset('all')}>
            <Text style={styles.secondaryBtnText}>匯出全部 (.xlsx)</Text>
          </Pressable>
        </View>

        <Pressable
          style={[styles.primaryBtn, { marginTop: Spacing.md, flexDirection: 'row', gap: 6 }]}
          onPress={handleImportExcel}
        >
          <Ionicons name="document-attach-outline" size={17} color={colors.textInverse} />
          <Text style={styles.primaryBtnText}>從 Excel (.xlsx) 匯入飲食與運動記錄</Text>
        </Pressable>
      </Card>

      <Card style={styles.card}>
        <Text style={styles.aboutSubheading}>完整 JSON 備份與還原</Text>
        <Text style={styles.aboutText}>
          BitePulse 採用本地優先（Local-First）SQLite 架構，所有身體資料、飲食、運動、體重、飲水與自訂套餐均保存在你的手機本機。建議定期匯出 JSON 備份。
        </Text>
        <View style={styles.backupBtnRow}>
          <Pressable style={styles.exportBtn} onPress={handleExportBackup}>
            <Ionicons name="share-outline" size={16} color={colors.textInverse} />
            <Text style={styles.exportBtnText}>匯出 JSON 備份</Text>
          </Pressable>
          <Pressable
            style={styles.importToggleBtn}
            onPress={() => setShowImportBox((v) => !v)}
          >
            <Ionicons name="download-outline" size={16} color={colors.primaryDark} />
            <Text style={styles.importToggleText}>從 JSON 還原</Text>
          </Pressable>
        </View>

        {showImportBox && (
          <View style={{ marginTop: Spacing.md }}>
            <TextInput
              style={styles.jsonTextarea}
              multiline
              numberOfLines={6}
              value={importJson}
              onChangeText={setImportJson}
              placeholder="在此貼上先前匯出的 BitePulse JSON 備份內容..."
              placeholderTextColor={colors.textMuted}
              textAlignVertical="top"
            />
            <Pressable style={styles.primaryBtn} onPress={handleImportBackup}>
              <Text style={styles.primaryBtnText}>確認覆蓋並還原資料</Text>
            </Pressable>
          </View>
        )}
      </Card>
    </>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: { marginBottom: Spacing.lg },
    aboutSubheading: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: 6,
    },
    aboutText: { fontSize: 13, color: colors.textSecondary, lineHeight: 21 },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    secondaryBtn: {
      height: 42,
      paddingHorizontal: 14,
      borderRadius: Radius.md,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryBtnText: { fontSize: 13, fontWeight: '700', color: colors.primaryDark },
    primaryBtn: {
      marginTop: Spacing.md,
      backgroundColor: colors.primary,
      borderRadius: Radius.md,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryBtnText: { fontSize: 14, fontWeight: '700', color: colors.textInverse },
    backupBtnRow: { flexDirection: 'row', gap: 10, marginTop: Spacing.md },
    exportBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.primary,
      height: 44,
      borderRadius: Radius.md,
    },
    exportBtnText: { fontSize: 13, fontWeight: '700', color: colors.textInverse },
    importToggleBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.primaryLight,
      height: 44,
      borderRadius: Radius.md,
    },
    importToggleText: { fontSize: 13, fontWeight: '700', color: colors.primaryDark },
    jsonTextarea: {
      minHeight: 120,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: Radius.md,
      padding: 10,
      fontSize: 12,
      color: colors.textPrimary,
    },
  });
