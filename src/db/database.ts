export {
  type DbMutationEvent,
  type DbMutationOptions,
  type DbMutationScope,
  emitDbMutation,
  getDatabase,
  isFtsAvailable,
  onDbMutation,
} from './client.ts';

export {
  getUserProfile,
  updateUserProfile,
} from './repos/profileRepo.ts';

export {
  addWeightLog,
  deleteWeightLog,
  getWeightLogs,
  syncProfileFromWeightLogs,
  upsertWeightLog,
} from './repos/weightRepo.ts';

export {
  type DataPackFoodInput,
  deleteFood,
  findFoodByBarcode,
  getDistinctBrands,
  getFoodById,
  getFoodNamesByBrand,
  getInstalledPackVersions,
  getRecommendationPoolFoods,
  getTotalFoodCount,
  importDiscoveredMenuItems,
  importFoodPack,
  rebuildFoodsFts,
  saveCustomFood,
  searchFoods,
  toggleFoodPinned,
} from './repos/foodRepo.ts';

export {
  type UpsertHealthWorkoutResult,
  addFoodLog,
  addWaterLog,
  addWorkoutLog,
  applyMealPresetToDate,
  copyMealLogsFromDate,
  createMealPreset,
  deleteFoodLog,
  deleteMealPreset,
  deleteWorkoutLog,
  getFoodLogsByDate,
  getMealPresets,
  getWaterTotalByDate,
  getWorkoutLogsByDate,
  updateFoodLogDetails,
  updateFoodLogMealType,
  updateFoodLogQuantity,
  upsertHealthConnectWorkoutLog,
} from './repos/logRepo.ts';

export {
  type DailyAggregate,
  type DateRangeStats,
  getCheckedInDatesInRange,
  getCheckInStats,
  getDateRangeStats,
} from './repos/statsRepo.ts';

export {
  type BackupPayload,
  type ExcelImportInput,
  type ExcelImportSummary,
  type ExportDataset,
  exportAllDataAsJson,
  getExportDataset,
  importAllDataFromJson,
  importExcelRecords,
} from './repos/backupRepo.ts';
