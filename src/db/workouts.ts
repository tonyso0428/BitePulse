export type WorkoutCategory = 'cardio' | 'strength' | 'sports';

export interface WorkoutPreset {
  id: string;
  name_tc: string;
  name_sc: string;
  name_en: string;
  emoji: string;
  met: number;
  category: WorkoutCategory;
  popular?: boolean;
}

export const WORKOUT_CATEGORY_LABELS: Record<WorkoutCategory, string> = {
  cardio: '帶氧運動',
  strength: '力量與伸展',
  sports: '球類與競技',
};

/**
 * 基于 Compendium of Physical Activities 标准 MET 值的科学运动数据库（27 项）
 * 热量计算公式：kcal = MET × 体重(kg) × (时长分钟 / 60)
 */
export const WORKOUT_PRESETS: WorkoutPreset[] = [
  // === 帶氧運動 ===
  { id: 'run', name_tc: '跑步', name_sc: '跑步', name_en: 'Running', emoji: '🏃', met: 9.8, category: 'cardio', popular: true },
  { id: 'brisk-walk', name_tc: '急步行', name_sc: '快走', name_en: 'Brisk Walking', emoji: '🚶', met: 4.3, category: 'cardio', popular: true },
  { id: 'walk', name_tc: '散步 / 行路', name_sc: '散步', name_en: 'Walking', emoji: '👟', met: 2.8, category: 'cardio' },
  { id: 'cycling', name_tc: '踩單車', name_sc: '骑行', name_en: 'Cycling', emoji: '🚴', met: 6.8, category: 'cardio', popular: true },
  { id: 'hiking', name_tc: '行山', name_sc: '爬山', name_en: 'Hiking', emoji: '⛰️', met: 6.0, category: 'cardio', popular: true },
  { id: 'jump-rope', name_tc: '跳繩', name_sc: '跳绳', name_en: 'Jump Rope', emoji: '🪢', met: 11.0, category: 'cardio' },
  { id: 'sprint', name_tc: '快跑', name_sc: '冲刺跑', name_en: 'Fast Running', emoji: '💨', met: 11.8, category: 'cardio' },
  { id: 'rowing', name_tc: '划船機', name_sc: '划船机', name_en: 'Rowing Machine', emoji: '🚣', met: 7.0, category: 'cardio' },
  { id: 'elliptical', name_tc: '太空漫步機', name_sc: '椭圆机', name_en: 'Elliptical', emoji: '🦿', met: 5.0, category: 'cardio' },
  { id: 'stair-climber', name_tc: '樓梯機', name_sc: '爬楼机', name_en: 'Stair Climber', emoji: '🪜', met: 8.8, category: 'cardio' },
  { id: 'dance', name_tc: '跳舞 / Zumba', name_sc: '跳舞', name_en: 'Dancing', emoji: '💃', met: 5.5, category: 'cardio' },

  // === 力量與伸展 ===
  { id: 'weight-lifting', name_tc: '重訓 / 健身', name_sc: '力量训练', name_en: 'Weight Training', emoji: '🏋️', met: 6.0, category: 'strength', popular: true },
  { id: 'hiit', name_tc: 'HIIT 高強度間歇', name_sc: 'HIIT 训练', name_en: 'HIIT', emoji: '⚡', met: 10.0, category: 'strength' },
  { id: 'bodyweight', name_tc: '徒手訓練 / 核心', name_sc: '徒手训练', name_en: 'Calisthenics', emoji: '🤸', met: 5.5, category: 'strength' },
  { id: 'yoga', name_tc: '瑜伽', name_sc: '瑜伽', name_en: 'Yoga', emoji: '🧘', met: 2.5, category: 'strength' },
  { id: 'pilates', name_tc: '普拉提', name_sc: '普拉提', name_en: 'Pilates', emoji: '🩰', met: 3.0, category: 'strength' },
  { id: 'stretching', name_tc: '拉筋伸展', name_sc: '拉伸放松', name_en: 'Stretching', emoji: '🙆', met: 2.3, category: 'strength' },

  // === 球類與競技 ===
  { id: 'swimming', name_tc: '游水', name_sc: '游泳', name_en: 'Swimming', emoji: '🏊', met: 5.8, category: 'sports', popular: true },
  { id: 'badminton', name_tc: '打羽毛球', name_sc: '打羽毛球', name_en: 'Badminton', emoji: '🏸', met: 5.5, category: 'sports', popular: true },
  { id: 'football', name_tc: '踢波', name_sc: '踢足球', name_en: 'Football', emoji: '⚽', met: 7.0, category: 'sports' },
  { id: 'basketball', name_tc: '打籃球', name_sc: '打篮球', name_en: 'Basketball', emoji: '🏀', met: 6.5, category: 'sports' },
  { id: 'table-tennis', name_tc: '打乒乓球', name_sc: '打乒乓球', name_en: 'Table Tennis', emoji: '🏓', met: 4.0, category: 'sports' },
  { id: 'tennis', name_tc: '打網球', name_sc: '打网球', name_en: 'Tennis', emoji: '🎾', met: 7.3, category: 'sports' },
  { id: 'volleyball', name_tc: '打排球', name_sc: '打排球', name_en: 'Volleyball', emoji: '🏐', met: 4.0, category: 'sports' },
  { id: 'boxing', name_tc: '拳擊 / 泰拳', name_sc: '拳击', name_en: 'Boxing', emoji: '🥊', met: 7.8, category: 'sports' },
  { id: 'climbing', name_tc: '抱石 / 攀石', name_sc: '攀岩抱石', name_en: 'Bouldering', emoji: '🧗', met: 7.5, category: 'sports' },
];

export function estimateWorkoutCalories(met: number, weightKg: number, durationMin: number): number {
  if (met <= 0 || weightKg <= 0 || durationMin <= 0) return 0;
  return Math.round(met * weightKg * (durationMin / 60));
}
