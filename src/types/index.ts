export type AppTab = 'game' | 'classes' | 'questions' | 'stats' | 'settings';

export type SpinMode =
  | 'random_single'      // Chế độ 1: Gọi tên ngẫu nhiên
  | 'no_repeat'          // Chế độ 2: Gọi tên không lặp lại
  | 'allow_repeat'       // Chế độ 3: Gọi tên có thể lặp lại
  | 'multi_select'       // Chế độ 4: Quay chọn nhiều học sinh
  | 'unparticipated';    // Chế độ 5: Chọn học sinh chưa tham gia

export type QuestionType =
  | 'multiple_choice_4'  // Trắc nghiệm 4 lựa chọn A, B, C, D
  | 'multiple_choice_2'  // Trắc nghiệm 2 lựa chọn
  | 'true_false'         // Đúng / Sai
  | 'fill_blank'         // Điền từ hoặc cụm từ còn thiếu
  | 'short_answer'       // Trả lời ngắn
  | 'essay';             // Câu hỏi tự luận

export type CognitiveLevel =
  | 'nhan_biet'          // Nhận biết
  | 'thong_hieu'         // Thông hiểu
  | 'van_dung'           // Vận dụng
  | 'van_dung_cao';      // Vận dụng cao

export type QuestionDistribution =
  | 'random'             // Ngẫu nhiên
  | 'sequential'         // Theo thứ tự
  | 'by_topic'           // Theo chủ đề
  | 'by_level'           // Theo mức độ
  | 'no_repeat';         // Không lặp lại đến khi hết ngân hàng

export type AnswerOutcome =
  | 'correct'            // ĐÚNG
  | 'wrong'              // CHƯA ĐÚNG
  | 'needs_improvement'  // CẦN BỔ SUNG
  | 'no_answer';         // KHÔNG TRẢ LỜI ĐƯỢC

export type MediaType = 'none' | 'image' | 'audio' | 'video';

export interface Student {
  id: string;
  name: string;
  callCount: number;
  answeredCount: number;
  correctCount: number;
  wrongCount: number;
  incompleteCount: number;
  totalScore: number;
}

export interface Classroom {
  id: string;
  name: string;
  students: Student[];
  createdAt: number;
  updatedAt: number;
}

export interface Question {
  id: string;
  type: QuestionType;
  prompt: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  points: number;
  topic: string;
  lesson: string;
  level: CognitiveLevel;
  mediaType: MediaType;
  mediaDataUrl?: string;
  createdAt: number;
  updatedAt: number;
}

export interface TurnRecord {
  id: string;
  timestamp: number;
  classId: string;
  className: string;
  studentId: string;
  studentName: string;
  questionId: string;
  questionPrompt: string;
  questionLevel: CognitiveLevel;
  outcome: AnswerOutcome;
  pointsAwarded: number;
  bonusPoints: number;
  responseTimeSeconds: number;
  studentAnswerText?: string;
}

export interface ScoringRules {
  maxPointsPerQuestion: number;
  correctBonus: number;
  fastAnswerBonus: number;
  fastAnswerThresholdSeconds: number;
  advancedLevelBonus: number;
  deductOnWrong: boolean;
  deductPoints: number;
}

export type WheelPaletteId =
  | 'festive_rainbow'
  | 'classroom_bright'
  | 'ocean_breeze'
  | 'botanical_fresh'
  | 'warm_sunset'
  | 'classic_royal';

export type AiVoiceName = 'Kore' | 'Puck' | 'Zephyr' | 'Charon' | 'Fenrir';

export const AI_VOICE_LABELS: Record<AiVoiceName, { name: string; desc: string }> = {
  Kore: { name: 'Cô giáo Mai (Kore)', desc: 'Giọng nữ ấm áp, truyền cảm, rõ ràng' },
  Zephyr: { name: 'Cô giáo Lan (Zephyr)', desc: 'Giọng nữ nhẹ nhàng, thân thiện' },
  Puck: { name: 'Thầy giáo Minh (Puck)', desc: 'Giọng nam trẻ trung, sôi nổi' },
  Fenrir: { name: 'MC Hùng (Fenrir)', desc: 'Giọng nam hào hứng, năng lượng cao' },
  Charon: { name: 'Thầy giáo Nam (Charon)', desc: 'Giọng nam trầm ấm, đĩnh đạc' },
};

export type BgmStyle = 'upbeat' | 'rumba' | 'chachacha';

export const BGM_STYLE_LABELS: Record<BgmStyle, string> = {
  upbeat: 'Trò chơi sôi động (Mặc định)',
  rumba: 'Rumba sôi động',
  chachacha: 'Cha-cha-cha sôi động',
};

export type BackgroundThemeId =
  | 'clean_studio'
  | 'chalkboard_green'
  | 'sky_horizon'
  | 'warm_paper'
  | 'midnight_projector'
  | 'custom';

export interface AppSettings {
  soundEnabled: boolean;
  soundVolume: number; // 0 to 100
  bgmEnabled: boolean;
  bgmVolume: number; // 0 to 100
  bgmStyle: BgmStyle;
  aiVoiceEnabled: boolean;
  aiVoiceName: AiVoiceName;
  aiVoiceReadOptions: boolean;
  defaultTimerSeconds: number;
  wheelPalette: WheelPaletteId;
  backgroundTheme: BackgroundThemeId;
  customBackgroundUrl?: string;
  scoring: ScoringRules;
}

export interface BackupPayload {
  version: number;
  exportedAt: number;
  classes: Classroom[];
  questions: Question[];
  history: TurnRecord[];
  settings: AppSettings;
}

export const DEFAULT_SETTINGS: AppSettings = {
  soundEnabled: true,
  soundVolume: 80,
  bgmEnabled: true,
  bgmVolume: 35,
  bgmStyle: 'chachacha',
  aiVoiceEnabled: true,
  aiVoiceName: 'Kore',
  aiVoiceReadOptions: true,
  defaultTimerSeconds: 30,
  wheelPalette: 'festive_rainbow',
  backgroundTheme: 'clean_studio',
  scoring: {
    maxPointsPerQuestion: 10,
    correctBonus: 2,
    fastAnswerBonus: 2,
    fastAnswerThresholdSeconds: 10,
    advancedLevelBonus: 3,
    deductOnWrong: false,
    deductPoints: 1,
  },
};

export const WHEEL_PALETTES: Record<
  WheelPaletteId,
  { name: string; colors: string[]; textColor: string }
> = {
  festive_rainbow: {
    name: 'Lễ hội rực rỡ (Mặc định)',
    colors: [
      '#FF3B5C', // Coral Red
      '#FF9F1C', // Sunny Amber
      '#10B981', // Vivid Emerald
      '#0EA5E9', // Bright Sky
      '#6366F1', // Electric Indigo
      '#EC4899', // Vibrant Pink
      '#14B8A6', // Radiant Teal
      '#F59E0B', // Marigold Gold
      '#2563EB', // Cobalt Blue
      '#8B5CF6', // Festive Violet
    ],
    textColor: '#FFFFFF',
  },
  classroom_bright: {
    name: 'Sắc màu học đường',
    colors: ['#2563EB', '#059669', '#D97706', '#DC2626', '#0891B2', '#4F46E5', '#EA580C', '#0D9488'],
    textColor: '#FFFFFF',
  },
  ocean_breeze: {
    name: 'Đại dương xanh',
    colors: ['#0284C7', '#0EA5E9', '#0369A1', '#0D9488', '#14B8A6', '#2563EB', '#38BDF8', '#1D4ED8'],
    textColor: '#FFFFFF',
  },
  botanical_fresh: {
    name: 'Thiên nhiên tươi mát',
    colors: ['#15803D', '#059669', '#65A30D', '#0D9488', '#16A34A', '#CA8A04', '#047857', '#4D7C0F'],
    textColor: '#FFFFFF',
  },
  warm_sunset: {
    name: 'Nắng ấm rực rỡ',
    colors: ['#EA580C', '#D97706', '#DC2626', '#E11D48', '#F59E0B', '#B45309', '#C2410C', '#BE123C'],
    textColor: '#FFFFFF',
  },
  classic_royal: {
    name: 'Cổ điển trang nhã',
    colors: ['#1E3A8A', '#0F766E', '#B45309', '#991B1B', '#3730A3', '#115E59', '#92400E', '#1E40AF'],
    textColor: '#FFFFFF',
  },
};

export const BACKGROUND_THEMES: Record<
  Exclude<BackgroundThemeId, 'custom'>,
  { name: string; containerClass: string; isDark: boolean }
> = {
  clean_studio: {
    name: 'Sáng hiện đại (Mặc định)',
    containerClass: 'bg-slate-50 text-slate-900',
    isDark: false,
  },
  chalkboard_green: {
    name: 'Bảng xanh lớp học',
    containerClass: 'bg-[#0F2E24] text-slate-50',
    isDark: true,
  },
  sky_horizon: {
    name: 'Bầu trời tri thức',
    containerClass: 'bg-gradient-to-br from-sky-50 via-blue-50 to-indigo-50 text-slate-900',
    isDark: false,
  },
  warm_paper: {
    name: 'Giấy phấn ấm áp',
    containerClass: 'bg-[#FBF9F5] text-slate-900',
    isDark: false,
  },
  midnight_projector: {
    name: 'Trình chiếu tối dịu mắt',
    containerClass: 'bg-slate-950 text-slate-50',
    isDark: true,
  },
};

export const SPIN_MODE_LABELS: Record<SpinMode, { title: string; desc: string }> = {
  random_single: {
    title: 'Gọi tên ngẫu nhiên',
    desc: 'Chọn ngẫu nhiên 1 học sinh trong danh sách mỗi lượt.',
  },
  no_repeat: {
    title: 'Gọi tên không lặp lại',
    desc: 'Học sinh đã được gọi tạm thời rời khỏi vòng quay đến hết lượt.',
  },
  allow_repeat: {
    title: 'Gọi tên có thể lặp lại',
    desc: 'Mọi học sinh đều có thể được gọi nhiều lần.',
  },
  multi_select: {
    title: 'Quay chọn nhiều học sinh',
    desc: 'Chọn số lượng học sinh cần gọi lần lượt trong một lượt chơi.',
  },
  unparticipated: {
    title: 'Chọn học sinh chưa tham gia',
    desc: 'Chỉ đưa những học sinh chưa trả lời câu hỏi vào vòng quay.',
  },
};

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  multiple_choice_4: 'Trắc nghiệm 4 lựa chọn (A, B, C, D)',
  multiple_choice_2: 'Trắc nghiệm 2 lựa chọn',
  true_false: 'Đúng / Sai',
  fill_blank: 'Điền từ / cụm từ còn thiếu',
  short_answer: 'Trả lời ngắn',
  essay: 'Câu hỏi tự luận',
};

export const COGNITIVE_LEVEL_LABELS: Record<CognitiveLevel, string> = {
  nhan_biet: 'Nhận biết',
  thong_hieu: 'Thông hiểu',
  van_dung: 'Vận dụng',
  van_dung_cao: 'Vận dụng cao',
};

export const OUTCOME_LABELS: Record<AnswerOutcome, string> = {
  correct: 'ĐÚNG',
  wrong: 'CHƯA ĐÚNG',
  needs_improvement: 'CẦN BỔ SUNG',
  no_answer: 'KHÔNG TRẢ LỜI ĐƯỢC',
};
