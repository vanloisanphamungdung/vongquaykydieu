import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  AlertCircle,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  Flag,
  HelpCircle,
  Minus,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Speech,
  Users,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import {
  AnswerOutcome,
  AppSettings,
  AppTab,
  BGM_STYLE_LABELS,
  BgmStyle,
  COGNITIVE_LEVEL_LABELS,
  Classroom,
  CognitiveLevel,
  OUTCOME_LABELS,
  Question,
  QuestionDistribution,
  SPIN_MODE_LABELS,
  SpinMode,
  Student,
  TurnRecord,
} from '../types';
import { aiVoice } from '../utils/aiVoice';
import { createId } from '../utils/fileParsers';
import { useTransparentLotusUrls } from '../utils/lotusAssets';
import { soundFx } from '../utils/sound';
import {
  buildQuestionSpeechPlan,
  convertMathToVietnamese,
} from '../utils/vietnameseSpeechText';
import { ConfirmDialog } from './ConfirmDialog';
import { LotusPatternFill } from './LotusPatternFill';
import { SpinWheel } from './SpinWheel';

interface GameStageProps {
  classes: Classroom[];
  selectedClassId: string | null;
  onSelectClass: (id: string | null) => void;
  questions: Question[];
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onUpdateClass: (updated: Classroom) => Promise<void>;
  onRecordTurn: (record: TurnRecord) => Promise<void>;
  onNavigateTab: (tab: AppTab) => void;
  onResetClassStats: (classId: string) => Promise<void>;
  isDarkBg?: boolean;
}

type FlowPhase = 'SETUP' | 'WHEEL' | 'REVEAL' | 'QUESTION' | 'EVALUATED';

export const GameStage: React.FC<GameStageProps> = ({
  classes,
  selectedClassId,
  onSelectClass,
  questions,
  settings,
  onUpdateSettings,
  onUpdateClass,
  onRecordTurn,
  onNavigateTab,
  onResetClassStats,
  isDarkBg = false,
}) => {
  const [phase, setPhase] = useState<FlowPhase>('SETUP');
  const [spinMode, setSpinMode] = useState<SpinMode>('no_repeat');
  const [multiCount, setMultiCount] = useState(2);
  const [multiNoRepeat, setMultiNoRepeat] = useState(true);

  const [distribution, setDistribution] = useState<QuestionDistribution>('no_repeat');
  const [selectedTopic, setSelectedTopic] = useState<string>('');
  const [selectedLevel, setSelectedLevel] = useState<CognitiveLevel>('nhan_biet');
  const [timerSeconds, setTimerSeconds] = useState<number>(settings.defaultTimerSeconds);

  const [isPaused, setIsPaused] = useState(false);

  // Tracking pools for no-repeat modes
  const [calledStudentIds, setCalledStudentIds] = useState<string[]>([]);
  const [usedQuestionIds, setUsedQuestionIds] = useState<string[]>([]);
  const [seqQuestionCursor, setSeqQuestionCursor] = useState(0);

  // Active turn state
  const [selectedQueue, setSelectedQueue] = useState<Student[]>([]);
  const [activeQueueIndex, setActiveQueueIndex] = useState(0);
  const [currentQuestion, setCurrentQuestion] = useState<Question | null>(null);
  const [selectedOption, setSelectedOption] = useState<string>('');
  const [typedAnswer, setTypedAnswer] = useState<string>('');
  const [showCorrectAnswer, setShowCorrectAnswer] = useState(false);
  const [answerCheckStatus, setAnswerCheckStatus] = useState<'correct' | 'wrong' | null>(null);

  const [timeLeft, setTimeLeft] = useState<number>(settings.defaultTimerSeconds);
  const [questionStartTime, setQuestionStartTime] = useState<number>(Date.now());

  const [lastEvaluation, setLastEvaluation] = useState<{
    outcome: AnswerOutcome;
    pointsAwarded: number;
    bonusPoints: number;
    studentId: string;
    studentName: string;
    recordId: string;
  } | null>(null);

  const [setupWarning, setSetupWarning] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const { blueUrl, pinkUrl } = useTransparentLotusUrls();

  const spinTriggerRef = useRef<{
    spin: () => void;
    stop: () => void;
    isSpinning: () => boolean;
  } | null>(null);

  useEffect(() => {
    setTimerSeconds(settings.defaultTimerSeconds);
  }, [settings.defaultTimerSeconds]);

  useEffect(() => {
    return () => {
      aiVoice.stop();
    };
  }, []);

  const currentClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) ?? null,
    [classes, selectedClassId],
  );

  const topics = useMemo(() => {
    const s = new Set<string>();
    questions.forEach((q) => {
      if (q.topic.trim()) s.add(q.topic.trim());
    });
    return Array.from(s);
  }, [questions]);

  // Filtered question bank based on teacher's distribution choice
  const candidateQuestions = useMemo(() => {
    let list = [...questions];
    if (distribution === 'by_topic' && selectedTopic) {
      list = list.filter((q) => q.topic.trim() === selectedTopic);
    } else if (distribution === 'by_level') {
      list = list.filter((q) => q.level === selectedLevel);
    }
    return list;
  }, [questions, distribution, selectedTopic, selectedLevel]);

  const remainingQuestions = useMemo(() => {
    if (distribution === 'no_repeat') {
      return candidateQuestions.filter((q) => !usedQuestionIds.includes(q.id));
    }
    return candidateQuestions;
  }, [candidateQuestions, distribution, usedQuestionIds]);

  // Eligible students for the spin wheel depending on spinMode
  const wheelStudents = useMemo(() => {
    if (!currentClass) return [];
    const all = currentClass.students;
    if (spinMode === 'no_repeat') {
      return all.filter((s) => !calledStudentIds.includes(s.id));
    }
    if (spinMode === 'unparticipated') {
      return all.filter((s) => s.answeredCount === 0);
    }
    if (spinMode === 'multi_select' && multiNoRepeat) {
      const pickedIds = new Set(selectedQueue.map((s) => s.id));
      return all.filter((s) => !pickedIds.has(s.id));
    }
    return all;
  }, [currentClass, spinMode, calledStudentIds, multiNoRepeat, selectedQueue]);

  const activeStudent = selectedQueue[activeQueueIndex] ?? null;

  // Countdown timer effect during QUESTION phase
  useEffect(() => {
    if (phase !== 'QUESTION' || isPaused || timerSeconds <= 0) return;
    if (timeLeft <= 0) return;

    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        const next = Math.max(0, prev - 1);
        if (next > 0 && next <= 5) {
          soundFx.playTimerWarning();
        }
        return next;
      });
    }, 1000);

    return () => window.clearInterval(id);
  }, [phase, isPaused, timeLeft, timerSeconds]);

  const pickNextQuestion = useCallback((): Question | null => {
    if (candidateQuestions.length === 0) return null;

    if (distribution === 'sequential') {
      const idx = seqQuestionCursor % candidateQuestions.length;
      setSeqQuestionCursor((prev) => prev + 1);
      return candidateQuestions[idx];
    }

    if (distribution === 'no_repeat') {
      let pool = candidateQuestions.filter((q) => !usedQuestionIds.includes(q.id));
      if (pool.length === 0) {
        // Exhausted question bank, automatically notify or reset pool
        pool = candidateQuestions;
        setUsedQuestionIds([]);
      }
      const picked = pool[Math.floor(Math.random() * pool.length)];
      setUsedQuestionIds((prev) => [...prev, picked.id]);
      return picked;
    }

    return candidateQuestions[Math.floor(Math.random() * candidateQuestions.length)];
  }, [candidateQuestions, distribution, seqQuestionCursor, usedQuestionIds]);

  const speakWithAi = useCallback(
    (text: string, style?: string) => {
      if (!settings.aiVoiceEnabled || !text.trim()) return;
      void aiVoice.speak({
        text,
        voiceName: settings.aiVoiceName,
        style,
        volumePercent: settings.soundVolume,
        onError: (msg) => setAiError(msg),
        onStatusChange: (speaking) => setAiSpeaking(speaking),
      });
    },
    [settings.aiVoiceEnabled, settings.aiVoiceName, settings.soundVolume],
  );

  const speakQuestionWithAi = useCallback(
    (q: Question, studentName: string) => {
      if (!settings.aiVoiceEnabled) return;
      const plan = buildQuestionSpeechPlan(q, studentName, settings.aiVoiceReadOptions);
      void aiVoice.speakPlan(plan, {
        voiceName: settings.aiVoiceName,
        volumePercent: settings.soundVolume,
        onError: (msg) => setAiError(msg),
        onStatusChange: (speaking) => setAiSpeaking(speaking),
      });
    },
    [
      settings.aiVoiceEnabled,
      settings.aiVoiceName,
      settings.aiVoiceReadOptions,
      settings.soundVolume,
    ],
  );

  const handleStartGame = () => {
    if (!currentClass) {
      setSetupWarning('Vui lòng chọn hoặc tạo một lớp học trước khi bắt đầu trò chơi.');
      return;
    }
    if (currentClass.students.length === 0) {
      setSetupWarning(
        `Lớp "${currentClass.name}" hiện chưa có học sinh. Vui lòng nhập danh sách học sinh trước.`,
      );
      return;
    }
    if (questions.length === 0) {
      setSetupWarning(
        'Ngân hàng câu hỏi đang trống. Không thể bắt đầu phần hỏi đáp khi chưa có câu hỏi.',
      );
      return;
    }
    if (candidateQuestions.length === 0) {
      setSetupWarning(
        'Không có câu hỏi nào phù hợp với bộ lọc chủ đề / mức độ thầy cô vừa chọn.',
      );
      return;
    }
    if (spinMode === 'unparticipated' && wheelStudents.length === 0) {
      setSetupWarning(
        'Tất cả học sinh trong lớp đều đã tham gia trả lời. Thầy cô có thể chọn chế độ khác hoặc đặt lại lượt chơi.',
      );
      return;
    }

    setSetupWarning(null);
    setAiError(null);
    setSelectedQueue([]);
    setActiveQueueIndex(0);
    setIsPaused(false);
    soundFx.unlockAndStartBgmIfEnabled();
    setPhase('WHEEL');
  };

  const handleSpinComplete = useCallback(
    async (pickedStudent: Student) => {
      // Increment call count immediately in class data
      if (currentClass) {
        const updatedClass: Classroom = {
          ...currentClass,
          students: currentClass.students.map((s) =>
            s.id === pickedStudent.id ? { ...s, callCount: s.callCount + 1 } : s,
          ),
          updatedAt: Date.now(),
        };
        await onUpdateClass(updatedClass);
      }

      if (spinMode === 'no_repeat') {
        setCalledStudentIds((prev) => (prev.includes(pickedStudent.id) ? prev : [...prev, pickedStudent.id]));
      }

      if (spinMode === 'multi_select') {
        const nextQueue = [...selectedQueue, pickedStudent];
        setSelectedQueue(nextQueue);
        if (nextQueue.length >= Math.min(multiCount, currentClass?.students.length ?? multiCount)) {
          setActiveQueueIndex(0);
          setPhase('REVEAL');
          speakWithAi(
            `Xin chúc mừng các bạn ${nextQueue.map((s) => s.name).join(', ')} đã được vòng quay lựa chọn!`,
            'Đọc vui tươi, rõ ràng, chậm rãi bằng tiếng Việt.',
          );
        }
      } else {
        setSelectedQueue([pickedStudent]);
        setActiveQueueIndex(0);
        setPhase('REVEAL');
        speakWithAi(
          `Xin chúc mừng bạn ${pickedStudent.name} đã được vòng quay lựa chọn!`,
          'Đọc vui tươi, rõ ràng, chậm rãi bằng tiếng Việt.',
        );
      }
    },
    [currentClass, spinMode, selectedQueue, multiCount, onUpdateClass, speakWithAi],
  );

  const openQuestionForActiveStudent = useCallback(() => {
    const q = pickNextQuestion();
    if (!q) {
      setSetupWarning('Không có câu hỏi khả dụng để hiển thị.');
      setPhase('SETUP');
      return;
    }
    setCurrentQuestion(q);
    setSelectedOption('');
    setTypedAnswer('');
    setShowCorrectAnswer(false);
    setAnswerCheckStatus(null);
    setTimeLeft(timerSeconds);
    setQuestionStartTime(Date.now());
    setLastEvaluation(null);
    setPhase('QUESTION');
    speakQuestionWithAi(q, activeStudent?.name ?? '');
  }, [pickNextQuestion, timerSeconds, activeStudent, speakQuestionWithAi]);

  const fireCelebration = () => {
    try {
      confetti({
        particleCount: 90,
        spread: 75,
        origin: { y: 0.6 },
      });
    } catch {
      // Ignore if reduced motion / canvas unavailable
    }
  };

  const handleSelectOption = (opt: string, idx: number) => {
    if (!currentQuestion || !activeStudent) return;
    if (selectedOption === opt && answerCheckStatus !== null) return;

    setSelectedOption(opt);
    setShowCorrectAnswer(true);

    const normalizedPicked = opt.trim().toLocaleLowerCase('vi');
    const normalizedCorrect = currentQuestion.correctAnswer.trim().toLocaleLowerCase('vi');
    const isCorrect = Boolean(normalizedCorrect) && normalizedPicked === normalizedCorrect;

    setAnswerCheckStatus(isCorrect ? 'correct' : 'wrong');

    const letter = ['A', 'B', 'C', 'D'][idx] ?? String(idx + 1);
    const pickedSpoken = convertMathToVietnamese(opt);
    const correctSpoken = convertMathToVietnamese(currentQuestion.correctAnswer);

    if (isCorrect) {
      soundFx.playCorrect();
      fireCelebration();
      speakWithAi(
        `Chính xác! Chúc mừng bạn ${activeStudent.name} đã chọn đáp án ${letter}...... ${pickedSpoken}.`,
        'Đọc hào hứng, rõ ràng và chậm rãi bằng tiếng Việt, ngừng nhẹ sau chữ cái phương án.',
      );
    } else {
      soundFx.playEncourage();
      const correction = correctSpoken
        ? `Đáp án đúng phải là: ${correctSpoken}.`
        : 'Hãy cố gắng ở câu hỏi tiếp theo nhé!';
      speakWithAi(
        `Chưa đúng rồi! Bạn ${activeStudent.name} chọn phương án ${letter}...... ${pickedSpoken}. ${correction}`,
        'Đọc nhẹ nhàng, khích lệ, rõ ràng và chậm rãi bằng tiếng Việt.',
      );
    }
  };

  const handleCheckTypedAnswer = () => {
    if (!currentQuestion || !activeStudent || !typedAnswer.trim()) return;
    setShowCorrectAnswer(true);

    if (!currentQuestion.correctAnswer.trim()) {
      setAnswerCheckStatus(null);
      return;
    }

    const isCorrect =
      typedAnswer.trim().toLocaleLowerCase('vi') ===
      currentQuestion.correctAnswer.trim().toLocaleLowerCase('vi');

    setAnswerCheckStatus(isCorrect ? 'correct' : 'wrong');

    const typedSpoken = convertMathToVietnamese(typedAnswer);
    const correctSpoken = convertMathToVietnamese(currentQuestion.correctAnswer);

    if (isCorrect) {
      soundFx.playCorrect();
      fireCelebration();
      speakWithAi(
        `Chính xác! Bạn ${activeStudent.name} trả lời đúng là ${typedSpoken}.`,
        'Đọc vui tươi, rõ ràng và chậm rãi bằng tiếng Việt.',
      );
    } else {
      soundFx.playEncourage();
      speakWithAi(
        `Chưa chính xác! Đáp án đúng là ${correctSpoken}.`,
        'Đọc nhẹ nhàng, khích lệ, rõ ràng và chậm rãi bằng tiếng Việt.',
      );
    }
  };

  const handleEvaluate = useCallback(
    async (outcome: AnswerOutcome) => {
      if (!currentClass || !activeStudent || !currentQuestion) return;

      const elapsedSec = Math.max(
        1,
        Math.round((Date.now() - questionStartTime) / 1000),
      );
      const { scoring } = settings;

      let basePoints = 0;
      let bonusPoints = 0;

      if (outcome === 'correct') {
        basePoints = Math.min(currentQuestion.points, scoring.maxPointsPerQuestion);
        bonusPoints += scoring.correctBonus;
        if (elapsedSec <= scoring.fastAnswerThresholdSeconds) {
          bonusPoints += scoring.fastAnswerBonus;
        }
        if (currentQuestion.level === 'van_dung' || currentQuestion.level === 'van_dung_cao') {
          bonusPoints += scoring.advancedLevelBonus;
        }
        soundFx.playCorrect();
        fireCelebration();
      } else if (outcome === 'needs_improvement') {
        basePoints = Math.max(1, Math.floor(Math.min(currentQuestion.points, scoring.maxPointsPerQuestion) / 2));
        soundFx.playEncourage();
      } else if (outcome === 'wrong') {
        if (scoring.deductOnWrong) {
          basePoints = -Math.abs(scoring.deductPoints);
        }
        soundFx.playEncourage();
      } else {
        soundFx.playEncourage();
      }

      const deltaScore = basePoints + bonusPoints;

      const updatedClass: Classroom = {
        ...currentClass,
        students: currentClass.students.map((s) => {
          if (s.id !== activeStudent.id) return s;
          return {
            ...s,
            answeredCount: outcome === 'no_answer' ? s.answeredCount : s.answeredCount + 1,
            correctCount: outcome === 'correct' ? s.correctCount + 1 : s.correctCount,
            wrongCount: outcome === 'wrong' ? s.wrongCount + 1 : s.wrongCount,
            incompleteCount:
              outcome === 'needs_improvement' || outcome === 'no_answer'
                ? s.incompleteCount + 1
                : s.incompleteCount,
            totalScore: Math.max(0, s.totalScore + deltaScore),
          };
        }),
        updatedAt: Date.now(),
      };

      await onUpdateClass(updatedClass);

      const recordId = createId('turn');
      const record: TurnRecord = {
        id: recordId,
        timestamp: Date.now(),
        classId: currentClass.id,
        className: currentClass.name,
        studentId: activeStudent.id,
        studentName: activeStudent.name,
        questionId: currentQuestion.id,
        questionPrompt: currentQuestion.prompt,
        questionLevel: currentQuestion.level,
        outcome,
        pointsAwarded: basePoints,
        bonusPoints,
        responseTimeSeconds: elapsedSec,
        studentAnswerText: selectedOption || typedAnswer || undefined,
      };
      await onRecordTurn(record);

      setLastEvaluation({
        outcome,
        pointsAwarded: basePoints,
        bonusPoints,
        studentId: activeStudent.id,
        studentName: activeStudent.name,
        recordId,
      });
      setPhase('EVALUATED');

      // Speak evaluation result when teacher grades orally without prior option feedback
      if (answerCheckStatus === null) {
        if (outcome === 'correct') {
          speakWithAi(
            `Tuyệt vời! Bạn ${activeStudent.name} đã trả lời chính xác và nhận được ${basePoints + bonusPoints} điểm.`,
            'Đọc hào hứng, rõ ràng và chậm rãi bằng tiếng Việt.',
          );
        } else if (outcome === 'needs_improvement') {
          speakWithAi(
            `Bạn ${activeStudent.name} trả lời có ý đúng, cần bổ sung thêm một chút nhé.`,
            'Đọc nhẹ nhàng, khích lệ bằng tiếng Việt.',
          );
        } else if (outcome === 'wrong') {
          const correctSpoken = convertMathToVietnamese(currentQuestion.correctAnswer);
          speakWithAi(
            correctSpoken
              ? `Chưa đúng rồi! Đáp án chuẩn là ${correctSpoken}.`
              : `Chưa chính xác! Bạn ${activeStudent.name} cố gắng ở lượt sau nhé.`,
            'Đọc nhẹ nhàng, khích lệ, rõ ràng và chậm rãi bằng tiếng Việt.',
          );
        }
      }
    },
    [
      currentClass,
      activeStudent,
      currentQuestion,
      questionStartTime,
      settings,
      selectedOption,
      typedAnswer,
      answerCheckStatus,
      speakWithAi,
      onUpdateClass,
      onRecordTurn,
    ],
  );

  const handleManualScoreAdjust = async (delta: number) => {
    if (!currentClass || !lastEvaluation) return;
    const updatedClass: Classroom = {
      ...currentClass,
      students: currentClass.students.map((s) =>
        s.id === lastEvaluation.studentId
          ? { ...s, totalScore: Math.max(0, s.totalScore + delta) }
          : s,
      ),
      updatedAt: Date.now(),
    };
    await onUpdateClass(updatedClass);
    setLastEvaluation((prev) =>
      prev ? { ...prev, pointsAwarded: prev.pointsAwarded + delta } : null,
    );
  };

  const handleNextStep = useCallback(() => {
    aiVoice.stop();
    if (spinMode === 'multi_select' && activeQueueIndex + 1 < selectedQueue.length) {
      const nextIdx = activeQueueIndex + 1;
      setActiveQueueIndex(nextIdx);
      const q = pickNextQuestion();
      if (q) {
        setCurrentQuestion(q);
        setSelectedOption('');
        setTypedAnswer('');
        setShowCorrectAnswer(false);
        setAnswerCheckStatus(null);
        setTimeLeft(timerSeconds);
        setQuestionStartTime(Date.now());
        setLastEvaluation(null);
        setPhase('QUESTION');
        speakQuestionWithAi(q, selectedQueue[nextIdx].name);
      }
      return;
    }
    setSelectedQueue([]);
    setActiveQueueIndex(0);
    setPhase('WHEEL');
  }, [
    spinMode,
    activeQueueIndex,
    selectedQueue,
    pickNextQuestion,
    timerSeconds,
    speakQuestionWithAi,
  ]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (isTyping) return;

      if (e.code === 'Space') {
        if (phase === 'WHEEL') {
          e.preventDefault();
          if (spinTriggerRef.current?.isSpinning()) {
            spinTriggerRef.current.stop();
          } else {
            spinTriggerRef.current?.spin();
          }
        } else if (phase === 'QUESTION') {
          e.preventDefault();
          setIsPaused((prev) => !prev);
        }
      } else if (e.code === 'Enter') {
        if (phase === 'REVEAL') {
          e.preventDefault();
          openQuestionForActiveStudent();
        } else if (phase === 'EVALUATED') {
          e.preventDefault();
          handleNextStep();
        }
      } else if (phase === 'QUESTION') {
        if (e.key === '1') handleEvaluate('correct');
        if (e.key === '2') handleEvaluate('wrong');
        if (e.key === '3') handleEvaluate('needs_improvement');
        if (e.key === '4') handleEvaluate('no_answer');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, openQuestionForActiveStudent, handleEvaluate, handleNextStep]);

  const cardSurface = isDarkBg
    ? 'bg-slate-900/90 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const mutedText = isDarkBg ? 'text-slate-400' : 'text-slate-500';
  const inputClass = isDarkBg
    ? 'bg-slate-800 border-slate-700 text-slate-100'
    : 'bg-white border-slate-300 text-slate-900';

  const hasClassesAndStudents = Boolean(currentClass && currentClass.students.length > 0);
  const hasQuestions = questions.length > 0;
  const isFreshEmpty = classes.length === 0 && questions.length === 0;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6">
      {/* Empty Welcome Guidance (Strict Rule XIII) */}
      {isFreshEmpty && phase === 'SETUP' && (
        <div className={`mb-6 rounded-2xl border p-6 sm:p-8 ${cardSurface}`}>
          <div className="max-w-3xl">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">
              Vòng Quay Gọi Tên – Thử Tài Kiến Thức
            </h1>
            <p className={`mt-3 text-base leading-relaxed ${isDarkBg ? 'text-slate-200' : 'text-slate-700'}`}>
              Chào mừng thầy cô đến với Vòng quay gọi tên – Thử tài kiến thức! Hãy tạo lớp học, nhập danh sách học sinh và ngân hàng câu hỏi để bắt đầu trò chơi.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onNavigateTab('classes')}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer"
              >
                <Users className="h-4 w-4" />
                <span>1. Tạo lớp & Nhập học sinh</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('questions')}
                className={`inline-flex items-center gap-2 rounded-xl border px-5 py-3 text-sm font-semibold transition-colors cursor-pointer ${
                  isDarkBg
                    ? 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-white'
                    : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-800'
                }`}
              >
                <BookOpen className="h-4 w-4 text-emerald-600" />
                <span>2. Nhập ngân hàng câu hỏi</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SETUP PHASE */}
      {phase === 'SETUP' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Configuration Deck */}
          <div className={`lg:col-span-5 rounded-2xl border p-5 sm:p-6 space-y-5 ${cardSurface}`}>
            <div>
              <h2 className="text-lg font-bold">Thiết lập trò chơi</h2>
              <p className={`text-sm mt-0.5 ${mutedText}`}>
                Chọn lớp học, chế độ gọi tên và nguồn câu hỏi trước khi bắt đầu.
              </p>
            </div>

            {/* Step 1: Class */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-sm font-semibold">Bước 1: Chọn lớp học</label>
                <button
                  type="button"
                  onClick={() => onNavigateTab('classes')}
                  className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                >
                  Quản lý lớp
                </button>
              </div>
              {classes.length === 0 ? (
                <div className="rounded-xl border border-dashed border-amber-400 bg-amber-50/70 p-3 text-sm text-amber-900">
                  Chưa có lớp học nào.{' '}
                  <button
                    type="button"
                    onClick={() => onNavigateTab('classes')}
                    className="font-semibold underline cursor-pointer"
                  >
                    Tạo lớp ngay
                  </button>
                </div>
              ) : (
                <select
                  value={selectedClassId ?? ''}
                  onChange={(e) => {
                    onSelectClass(e.target.value || null);
                    setCalledStudentIds([]);
                  }}
                  className={`w-full rounded-xl border px-3.5 py-2.5 text-sm ${inputClass}`}
                >
                  <option value="">-- Chọn lớp học --</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.students.length} học sinh)
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Step 2: Spin Mode */}
            <div>
              <label className="block text-sm font-semibold mb-1.5">
                Bước 2: Chế độ vòng quay
              </label>
              <select
                value={spinMode}
                onChange={(e) => setSpinMode(e.target.value as SpinMode)}
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm ${inputClass}`}
              >
                {Object.entries(SPIN_MODE_LABELS).map(([k, info]) => (
                  <option key={k} value={k}>
                    {info.title}
                  </option>
                ))}
              </select>
              <p className={`mt-1.5 text-xs ${mutedText}`}>{SPIN_MODE_LABELS[spinMode].desc}</p>

              {spinMode === 'multi_select' && (
                <div className={`mt-3 rounded-xl border p-3 space-y-2.5 ${isDarkBg ? 'border-slate-700 bg-slate-800/50' : 'border-slate-200 bg-slate-50'}`}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium">Số lượng học sinh cần gọi:</span>
                    <input
                      type="number"
                      min={2}
                      max={Math.max(2, currentClass?.students.length ?? 20)}
                      value={multiCount}
                      onChange={(e) => setMultiCount(Math.max(2, Number(e.target.value)))}
                      className={`w-20 rounded-lg border px-2.5 py-1 text-sm text-center tabular-nums ${inputClass}`}
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={multiNoRepeat}
                      onChange={(e) => setMultiNoRepeat(e.target.checked)}
                      className="h-4 w-4 rounded text-blue-600"
                    />
                    <span>Không trùng tên trong cùng một lượt</span>
                  </label>
                </div>
              )}
            </div>

            {/* Step 3: Question Bank & Distribution */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-sm font-semibold">Bước 3: Ngân hàng câu hỏi</label>
                <button
                  type="button"
                  onClick={() => onNavigateTab('questions')}
                  className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                >
                  Soạn / Nhập câu hỏi ({questions.length})
                </button>
              </div>

              {!hasQuestions ? (
                <div className="rounded-xl border border-dashed border-amber-400 bg-amber-50/70 p-3 text-sm text-amber-900">
                  Chưa có câu hỏi nào.{' '}
                  <button
                    type="button"
                    onClick={() => onNavigateTab('questions')}
                    className="font-semibold underline cursor-pointer"
                  >
                    Thêm câu hỏi ngay
                  </button>
                </div>
              ) : (
                <>
                  <select
                    value={distribution}
                    onChange={(e) => setDistribution(e.target.value as QuestionDistribution)}
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-sm ${inputClass}`}
                  >
                    <option value="no_repeat">Không lặp lại đến khi hết ngân hàng</option>
                    <option value="random">Câu hỏi ngẫu nhiên</option>
                    <option value="sequential">Câu hỏi theo thứ tự</option>
                    <option value="by_topic">Câu hỏi theo chủ đề</option>
                    <option value="by_level">Câu hỏi theo mức độ nhận thức</option>
                  </select>

                  {distribution === 'by_topic' && (
                    <select
                      value={selectedTopic}
                      onChange={(e) => setSelectedTopic(e.target.value)}
                      className={`w-full rounded-xl border px-3.5 py-2 text-sm ${inputClass}`}
                    >
                      <option value="">-- Tất cả chủ đề --</option>
                      {topics.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  )}

                  {distribution === 'by_level' && (
                    <select
                      value={selectedLevel}
                      onChange={(e) => setSelectedLevel(e.target.value as CognitiveLevel)}
                      className={`w-full rounded-xl border px-3.5 py-2 text-sm ${inputClass}`}
                    >
                      {Object.entries(COGNITIVE_LEVEL_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  )}
                </>
              )}
            </div>

            {/* Timer setting */}
            <div className="flex items-center justify-between gap-4 pt-1">
              <label className="text-sm font-medium">Thời gian trả lời (giây):</label>
              <input
                type="number"
                min={5}
                max={300}
                value={timerSeconds}
                onChange={(e) => setTimerSeconds(Math.max(5, Number(e.target.value)))}
                className={`w-24 rounded-xl border px-3 py-2 text-sm text-center tabular-nums ${inputClass}`}
              />
            </div>

            {setupWarning && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800">
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{setupWarning}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleStartGame}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-blue-600 px-6 py-3.5 text-base font-bold text-white shadow-lg shadow-blue-600/20 hover:bg-blue-700 transition-colors cursor-pointer"
            >
              <Play className="h-5 w-5 fill-current" />
              <span>BẮT ĐẦU TRÒ CHƠI</span>
            </button>
          </div>

          {/* Right: Live Wheel Preview */}
          <div className={`lg:col-span-7 rounded-2xl border p-6 flex flex-col items-center justify-center min-h-[460px] ${cardSurface}`}>
            <SpinWheel
              students={wheelStudents}
              paletteId={settings.wheelPalette}
              disabled={!hasClassesAndStudents || !hasQuestions}
              isDarkBg={isDarkBg}
              onSpinComplete={handleSpinComplete}
            />
            {(!hasClassesAndStudents || !hasQuestions) && (
              <p className={`mt-4 text-xs text-center ${mutedText}`}>
                Cần có ít nhất 1 học sinh trong lớp và 1 câu hỏi trong ngân hàng để bắt đầu quay.
              </p>
            )}
          </div>
        </div>
      )}

      {/* ACTIVE GAME WORKSPACE (WHEEL / REVEAL / QUESTION / EVALUATED) */}
      {phase !== 'SETUP' && (
        <div className="space-y-5">
          {/* Game Control Bar */}
          <div className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${cardSurface}`}>
            <div className={`flex flex-wrap items-center gap-2 text-sm ${mutedText}`}>
              <strong className={isDarkBg ? 'text-white' : 'text-slate-900'}>
                {currentClass?.name}
              </strong>
              <span aria-hidden="true">·</span>
              <span>{SPIN_MODE_LABELS[spinMode].title}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Còn {wheelStudents.length}/{currentClass?.students.length ?? 0} học sinh trên vòng quay
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Câu hỏi khả dụng: {remainingQuestions.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const next = !settings.bgmEnabled;
                    onUpdateSettings({ ...settings, bgmEnabled: next });
                    if (next) {
                      setTimeout(() => soundFx.startBgm(), 30);
                    } else {
                      soundFx.stopBgm();
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-l-xl border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                    settings.bgmEnabled
                      ? isDarkBg
                        ? 'border-indigo-500/50 bg-indigo-950/60 text-indigo-200'
                        : 'border-indigo-200 bg-indigo-50 text-indigo-700'
                      : isDarkBg
                        ? 'border-slate-700 bg-slate-800'
                        : 'border-slate-200 bg-white'
                  }`}
                >
                  <Music className="h-3.5 w-3.5" />
                  <span>{settings.bgmEnabled ? 'Nhạc nền: Bật' : 'Nhạc nền: Tắt'}</span>
                </button>
                <select
                  aria-label="Chọn điệu nhạc nền"
                  value={settings.bgmStyle}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, bgmStyle: e.target.value as BgmStyle })
                  }
                  className={`rounded-r-xl border border-l-0 px-2 py-1.5 text-xs font-medium cursor-pointer ${
                    isDarkBg
                      ? 'border-slate-700 bg-slate-800 text-slate-100'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {(Object.entries(BGM_STYLE_LABELS) as [BgmStyle, string][]).map(
                    ([styleId, label]) => (
                      <option key={styleId} value={styleId}>
                        {label}
                      </option>
                    ),
                  )}
                </select>
              </div>

              <button
                type="button"
                onClick={() => {
                  const next = !settings.aiVoiceEnabled;
                  if (!next) aiVoice.stop();
                  setAiError(null);
                  onUpdateSettings({ ...settings, aiVoiceEnabled: next });
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  settings.aiVoiceEnabled
                    ? isDarkBg
                      ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-200'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : isDarkBg
                      ? 'border-slate-700 bg-slate-800'
                      : 'border-slate-200 bg-white'
                }`}
              >
                <Speech className={`h-3.5 w-3.5 ${aiSpeaking ? 'animate-pulse text-emerald-600' : ''}`} />
                <span>{settings.aiVoiceEnabled ? 'Giọng AI: Bật' : 'Giọng AI: Tắt'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({ ...settings, soundEnabled: !settings.soundEnabled })
                }
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  isDarkBg
                    ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                {settings.soundEnabled ? (
                  <Volume2 className="h-4 w-4 text-blue-600" />
                ) : (
                  <VolumeX className="h-4 w-4 text-slate-400" />
                )}
                <span>{settings.soundEnabled ? 'Hiệu ứng: Bật' : 'Hiệu ứng: Tắt'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsPaused((p) => !p)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  isPaused
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : isDarkBg
                      ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                <span>{isPaused ? 'Tiếp tục' : 'Tạm dừng'}</span>
              </button>

              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  isDarkBg
                    ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Chơi lại</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  aiVoice.stop();
                  soundFx.stopBgm();
                  setPhase('SETUP');
                  onNavigateTab('stats');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                <Flag className="h-3.5 w-3.5" />
                <span>Kết thúc & Tổng kết</span>
              </button>
            </div>
          </div>

          {aiError && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 flex items-center justify-between gap-3">
              <span>{aiError}</span>
              <button
                type="button"
                onClick={() => setAiError(null)}
                className="rounded-md p-1 hover:bg-amber-100 cursor-pointer"
                aria-label="Đóng thông báo giọng đọc AI"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {isPaused && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 flex items-center justify-between">
              <span>Trò chơi đang tạm dừng. Nhấn "Tiếp tục" để quay lại.</span>
              <button
                type="button"
                onClick={() => setIsPaused(false)}
                className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700 cursor-pointer"
              >
                Tiếp tục ngay
              </button>
            </div>
          )}

          {/* PHASE: WHEEL */}
          {phase === 'WHEEL' && (
            <div className={`rounded-2xl border p-6 sm:p-8 flex flex-col items-center ${cardSurface}`}>
              {spinMode === 'multi_select' && selectedQueue.length > 0 && (
                <div className="mb-5 w-full max-w-2xl rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-sm text-blue-900 text-center">
                  <div className="font-semibold mb-2">
                    Đã chọn {selectedQueue.length}/{multiCount} học sinh:
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {selectedQueue.map((s, idx) => (
                      <span
                        key={`${s.id}_${idx}`}
                        className={`relative overflow-hidden inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold shadow-xs ${
                          idx % 2 === 0
                            ? 'border-pink-300 bg-pink-50 text-slate-900'
                            : 'border-sky-300 bg-sky-50 text-slate-900'
                        }`}
                      >
                        <LotusPatternFill index={idx} opacity={0.75} />
                        <span className="relative z-10 rounded-md bg-white/85 px-1.5 py-0.5">
                          {s.name}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {wheelStudents.length === 0 ? (
                <div className="py-14 text-center max-w-md">
                  <Users className="h-12 w-12 mx-auto text-blue-600" />
                  <h3 className="mt-4 text-xl font-bold">Đã gọi hết danh sách lượt này</h3>
                  <p className={`mt-2 text-sm ${mutedText}`}>
                    {spinMode === 'no_repeat'
                      ? 'Tất cả học sinh trong lớp đã được gọi ở lượt này. Thầy cô có thể bắt đầu một lượt gọi tên mới.'
                      : 'Tất cả học sinh đều đã tham gia trả lời câu hỏi.'}
                  </p>
                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    {spinMode === 'no_repeat' && (
                      <button
                        type="button"
                        onClick={() => setCalledStudentIds([])}
                        className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer"
                      >
                        Bắt đầu lượt mới
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPhase('SETUP')}
                      className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Đổi chế độ gọi tên
                    </button>
                  </div>
                </div>
              ) : (
                <SpinWheel
                  students={wheelStudents}
                  paletteId={settings.wheelPalette}
                  isDarkBg={isDarkBg}
                  isPaused={isPaused}
                  onSpinComplete={handleSpinComplete}
                  spinTriggerRef={spinTriggerRef}
                />
              )}
            </div>
          )}

          {/* PHASE: STUDENT REVEAL */}
          {phase === 'REVEAL' && activeStudent && (
            <div className={`rounded-2xl border p-8 sm:p-12 text-center ${cardSurface}`}>
              <p className={`text-sm font-semibold uppercase tracking-wider ${mutedText}`}>
                {spinMode === 'multi_select'
                  ? `Danh sách học sinh được chọn (${selectedQueue.length} học sinh)`
                  : 'Học sinh được lựa chọn'}
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-4">
                {selectedQueue.map((stu, idx) => {
                  const leftLotus = idx % 2 === 0 ? pinkUrl : blueUrl;
                  const rightLotus = idx % 2 === 0 ? blueUrl : pinkUrl;
                  return (
                    <div
                      key={`${stu.id}_${idx}`}
                      className={`relative overflow-hidden inline-flex items-center gap-4 rounded-2xl px-6 sm:px-8 py-4 sm:py-5 text-white shadow-xl border border-white/30 ${
                        idx % 2 === 0
                          ? 'bg-gradient-to-r from-indigo-600 via-blue-600 to-fuchsia-600 shadow-indigo-600/25'
                          : 'bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-700 shadow-blue-600/25'
                      }`}
                    >
                      <LotusPatternFill index={idx} opacity={0.62} />
                      <span className="relative z-10 inline-flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-full bg-white/95 shadow-md ring-2 ring-white/70 overflow-hidden">
                        <img
                          src={leftLotus}
                          alt=""
                          className="h-10 w-10 sm:h-12 sm:w-12 object-contain"
                        />
                      </span>
                      <div className="relative z-10 rounded-xl bg-slate-950/30 backdrop-blur-[2px] px-4 py-1 text-3xl sm:text-5xl font-bold font-display drop-shadow-sm">
                        {stu.name}
                      </div>
                      <span className="relative z-10 inline-flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-full bg-white/95 shadow-md ring-2 ring-white/70 overflow-hidden">
                        <img
                          src={rightLotus}
                          alt=""
                          className="h-10 w-10 sm:h-12 sm:w-12 object-contain"
                        />
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={openQuestionForActiveStudent}
                  className="inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-7 py-3.5 text-base font-bold text-white shadow-lg shadow-emerald-600/25 hover:bg-emerald-700 transition-colors cursor-pointer"
                >
                  <span>Hiển thị câu hỏi thử tài</span>
                  <ArrowRight className="h-5 w-5" />
                </button>
              </div>
            </div>
          )}

          {/* PHASE: QUESTION */}
          {phase === 'QUESTION' && activeStudent && currentQuestion && (
            <div className={`rounded-2xl border p-5 sm:p-8 ${cardSurface}`}>
              {/* Top Q&A HUD */}
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200/70">
                <div
                  className={`relative overflow-hidden rounded-2xl border px-4 py-2.5 flex items-center gap-3 ${
                    isDarkBg
                      ? 'border-slate-700 bg-slate-800/90'
                      : activeQueueIndex % 2 === 0
                        ? 'border-pink-200 bg-pink-50/75'
                        : 'border-sky-200 bg-sky-50/75'
                  }`}
                >
                  <LotusPatternFill index={activeQueueIndex} opacity={isDarkBg ? 0.45 : 0.72} />
                  <span className="relative z-10 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/80 bg-white/95 shadow-xs overflow-hidden">
                    <img
                      src={activeQueueIndex % 2 === 0 ? pinkUrl : blueUrl}
                      alt=""
                      className="h-9 w-9 object-contain"
                    />
                  </span>
                  <div
                    className={`relative z-10 rounded-xl px-3 py-1 ${
                      isDarkBg ? 'bg-slate-900/80' : 'bg-white/85'
                    }`}
                  >
                    <div className={`text-xs font-medium ${mutedText}`}>
                      Đang trả lời {selectedQueue.length > 1 ? `(${activeQueueIndex + 1}/${selectedQueue.length})` : ''}
                    </div>
                    <div className="text-xl sm:text-2xl font-bold text-blue-600 mt-0.5">
                      {activeStudent.name}
                    </div>
                  </div>
                </div>

                {/* Countdown Timer */}
                <div className="flex items-center gap-3">
                  <div
                    className={`flex items-center gap-2 rounded-xl border px-4 py-2 font-mono text-lg font-bold tabular-nums ${
                      timeLeft <= 5
                        ? 'border-rose-300 bg-rose-50 text-rose-700'
                        : isDarkBg
                          ? 'border-slate-700 bg-slate-800 text-slate-100'
                          : 'border-slate-200 bg-slate-50 text-slate-900'
                    }`}
                  >
                    <Clock className="h-5 w-5" />
                    <span>{timeLeft}s</span>
                  </div>
                </div>
              </div>

              {/* Timer progress bar */}
              <div className="w-full h-1.5 bg-slate-200/70 rounded-full overflow-hidden mt-3">
                <div
                  className={`h-full transition-all duration-500 ${
                    timeLeft <= 5 ? 'bg-rose-500' : 'bg-blue-600'
                  }`}
                  style={{
                    width: `${timerSeconds > 0 ? Math.round((timeLeft / timerSeconds) * 100) : 0}%`,
                  }}
                />
              </div>

              {/* Question metadata */}
              <div className={`mt-5 flex flex-wrap items-center gap-2 text-xs ${mutedText}`}>
                <span>Mức độ: {COGNITIVE_LEVEL_LABELS[currentQuestion.level]}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums font-semibold">
                  Điểm gốc: {Math.min(currentQuestion.points, settings.scoring.maxPointsPerQuestion)} điểm
                </span>
                {currentQuestion.topic && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Chủ đề: {currentQuestion.topic}</span>
                  </>
                )}
                {currentQuestion.lesson && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Bài: {currentQuestion.lesson}</span>
                  </>
                )}
              </div>

              {/* Question Prompt */}
              <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
                <h2 className="text-xl sm:text-2xl font-bold leading-snug flex-1 min-w-[240px]">
                  {currentQuestion.prompt}
                </h2>
                {settings.aiVoiceEnabled && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (aiSpeaking) {
                          aiVoice.stop();
                          setAiSpeaking(false);
                        } else {
                          speakQuestionWithAi(currentQuestion, activeStudent.name);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                        aiSpeaking
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                          : isDarkBg
                            ? 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100'
                            : 'border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700'
                      }`}
                    >
                      <Speech className={`h-4 w-4 ${aiSpeaking ? 'animate-pulse' : ''}`} />
                      <span>{aiSpeaking ? 'Dừng đọc AI' : 'Đọc lại câu hỏi & đáp án'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Multimedia */}
              {currentQuestion.mediaDataUrl && currentQuestion.mediaType !== 'none' && (
                <div className="mt-4">
                  {currentQuestion.mediaType === 'image' && (
                    <img
                      src={currentQuestion.mediaDataUrl}
                      alt="Hình ảnh minh họa câu hỏi"
                      referrerPolicy="no-referrer"
                      className="max-h-72 rounded-xl border border-slate-200 object-contain"
                    />
                  )}
                  {currentQuestion.mediaType === 'audio' && (
                    <audio controls src={currentQuestion.mediaDataUrl} className="w-full max-w-md" />
                  )}
                  {currentQuestion.mediaType === 'video' && (
                    <video
                      controls
                      src={currentQuestion.mediaDataUrl}
                      className="max-h-80 rounded-xl w-full max-w-xl"
                    />
                  )}
                </div>
              )}

              {/* Answer Options or Text Input */}
              {currentQuestion.options.length > 0 ? (
                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {currentQuestion.options.map((opt, idx) => {
                    const letter = ['A', 'B', 'C', 'D'][idx] ?? String(idx + 1);
                    const isPicked = selectedOption === opt;
                    const isCorrect = opt === currentQuestion.correctAnswer;

                    let optionStyle = isDarkBg
                      ? 'border-slate-700 bg-slate-800/70 hover:bg-slate-800'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100';

                    if (showCorrectAnswer) {
                      if (isCorrect) {
                        optionStyle = 'border-emerald-500 bg-emerald-50 text-emerald-950 font-semibold ring-2 ring-emerald-500/30';
                      } else if (isPicked) {
                        optionStyle = 'border-rose-500 bg-rose-50 text-rose-950 font-semibold ring-2 ring-rose-500/30';
                      }
                    } else if (isPicked) {
                      optionStyle = 'border-blue-600 bg-blue-50 text-blue-950 font-semibold';
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSelectOption(opt, idx)}
                        className={`rounded-xl border p-4 text-left text-base transition-colors cursor-pointer flex items-start justify-between gap-3 ${optionStyle}`}
                      >
                        <div className="flex items-start gap-3">
                          {currentQuestion.type !== 'true_false' && (
                            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-sm font-bold text-slate-800">
                              {letter}
                            </span>
                          )}
                          <span className="pt-0.5">{opt}</span>
                        </div>
                        {showCorrectAnswer && isCorrect && (
                          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                        )}
                        {showCorrectAnswer && isPicked && !isCorrect && (
                          <XCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-6">
                  <label className={`block text-xs font-medium mb-1.5 ${mutedText}`}>
                    Ghi nhận câu trả lời của học sinh:
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={typedAnswer}
                      onChange={(e) => setTypedAnswer(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && currentQuestion.type !== 'essay') {
                          e.preventDefault();
                          handleCheckTypedAnswer();
                        }
                      }}
                      placeholder="Nhập câu trả lời của học sinh..."
                      className={`flex-1 min-w-0 rounded-xl border px-4 py-3 text-base ${inputClass}`}
                    />
                    {currentQuestion.type !== 'essay' && currentQuestion.correctAnswer.trim() && (
                      <button
                        type="button"
                        onClick={handleCheckTypedAnswer}
                        disabled={!typedAnswer.trim()}
                        className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Kiểm tra đáp án
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Instant Student Answer Feedback Banner */}
              {answerCheckStatus && (
                <div
                  className={`mt-4 rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
                    answerCheckStatus === 'correct'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                      : 'border-rose-300 bg-rose-50 text-rose-950'
                  }`}
                >
                  <div className="flex items-center gap-2.5 text-sm font-bold">
                    {answerCheckStatus === 'correct' ? (
                      <>
                        <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                        <span>
                          Chính xác! Bạn {activeStudent.name} đã trả lời ĐÚNG. Hãy bấm nút ĐÚNG bên dưới để cộng điểm.
                        </span>
                      </>
                    ) : (
                      <>
                        <XCircle className="h-5 w-5 text-rose-600 shrink-0" />
                        <span>
                          Chưa đúng! Đáp án chính xác là: {currentQuestion.correctAnswer}.
                        </span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      aiVoice.stop();
                      setSelectedOption('');
                      setAnswerCheckStatus(null);
                      setShowCorrectAnswer(false);
                    }}
                    className="text-xs font-semibold underline hover:opacity-80 cursor-pointer"
                  >
                    Chọn lại
                  </button>
                </div>
              )}

              {/* Reveal Answer & Explanation */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setShowCorrectAnswer((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-sm font-medium cursor-pointer ${
                    isDarkBg
                      ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <Eye className="h-4 w-4 text-blue-600" />
                  <span>{showCorrectAnswer ? 'Ẩn đáp án' : 'Xem đáp án chuẩn'}</span>
                </button>

                {timeLeft === 0 && (
                  <span className="text-sm font-semibold text-rose-600">
                    Hết thời gian suy nghĩ!
                  </span>
                )}
              </div>

              {showCorrectAnswer && (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950">
                  <div className="text-sm font-bold">
                    Đáp án chuẩn: {currentQuestion.correctAnswer || '(Đánh giá theo phần trình bày của học sinh)'}
                  </div>
                  {currentQuestion.explanation && (
                    <p className="mt-1 text-sm text-emerald-900">
                      Giải thích: {currentQuestion.explanation}
                    </p>
                  )}
                </div>
              )}

              {/* Teacher Grading Actions (Step 9) */}
              <div className="mt-7 pt-5 border-t border-slate-200/70">
                <div className={`text-xs font-semibold uppercase tracking-wider mb-3 ${mutedText}`}>
                  Đánh giá của giáo viên (ghi nhận điểm)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <button
                    type="button"
                    onClick={() => handleEvaluate('correct')}
                    className={`inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3.5 text-sm font-bold text-white hover:bg-emerald-700 transition-colors cursor-pointer ${
                      answerCheckStatus === 'correct' ? 'ring-4 ring-emerald-400/50 shadow-lg' : ''
                    }`}
                  >
                    <CheckCircle2 className="h-5 w-5" />
                    <span>ĐÚNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEvaluate('wrong')}
                    className={`inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3.5 text-sm font-bold text-white hover:bg-rose-700 transition-colors cursor-pointer ${
                      answerCheckStatus === 'wrong' ? 'ring-4 ring-rose-400/50 shadow-lg' : ''
                    }`}
                  >
                    <XCircle className="h-5 w-5" />
                    <span>CHƯA ĐÚNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEvaluate('needs_improvement')}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-3.5 text-sm font-bold text-white hover:bg-amber-700 transition-colors cursor-pointer"
                  >
                    <HelpCircle className="h-5 w-5" />
                    <span>CẦN BỔ SUNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEvaluate('no_answer')}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-600 px-4 py-3.5 text-sm font-bold text-white hover:bg-slate-700 transition-colors cursor-pointer"
                  >
                    <AlertCircle className="h-5 w-5" />
                    <span>KHÔNG TRẢ LỜI ĐƯỢC</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* PHASE: EVALUATED */}
          {phase === 'EVALUATED' && lastEvaluation && currentQuestion && (
            <div className={`rounded-2xl border p-6 sm:p-8 ${cardSurface}`}>
              <div
                className={`rounded-2xl border p-6 text-center ${
                  lastEvaluation.outcome === 'correct'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                    : 'border-amber-200 bg-amber-50 text-amber-950'
                }`}
              >
                <div className="inline-flex items-center justify-center h-14 w-14 rounded-2xl bg-white shadow-xs mb-3">
                  {lastEvaluation.outcome === 'correct' ? (
                    <Award className="h-8 w-8 text-emerald-600" />
                  ) : (
                    <Sparkles className="h-8 w-8 text-amber-600" />
                  )}
                </div>

                <div className="mb-2 flex justify-center">
                  <div className="relative overflow-hidden inline-flex items-center gap-3 rounded-2xl border border-white/80 bg-white/75 px-5 py-2 shadow-xs">
                    <LotusPatternFill index={activeQueueIndex} opacity={0.72} />
                    <h3 className="relative z-10 rounded-lg bg-white/85 px-3 py-0.5 text-2xl font-bold text-slate-900">
                      {lastEvaluation.studentName} · {OUTCOME_LABELS[lastEvaluation.outcome]}
                    </h3>
                  </div>
                </div>

                <p className="mt-1.5 text-sm">
                  {lastEvaluation.outcome === 'correct'
                    ? 'Chúc mừng em đã trả lời chính xác!'
                    : lastEvaluation.outcome === 'needs_improvement'
                      ? 'Câu trả lời có ý đúng, em hãy cố gắng bổ sung thêm nhé!'
                      : 'Không sao cả, hãy lắng nghe lời giải thích và tự tin ở lượt tiếp theo nhé!'}
                </p>

                <div className="mt-4 inline-flex flex-wrap items-center justify-center gap-4 text-base font-bold tabular-nums">
                  <span>
                    Điểm câu hỏi: {lastEvaluation.pointsAwarded >= 0 ? `+${lastEvaluation.pointsAwarded}` : lastEvaluation.pointsAwarded}
                  </span>
                  {lastEvaluation.bonusPoints > 0 && (
                    <span className="text-emerald-700">
                      Điểm thưởng: +{lastEvaluation.bonusPoints}
                    </span>
                  )}
                </div>
              </div>

              {/* Manual Score Adjustment */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/70 p-4">
                <div className="text-sm font-medium">
                  Điều chỉnh điểm thủ công cho {lastEvaluation.studentName}:
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleManualScoreAdjust(-1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Minus className="h-4 w-4" />
                    <span>1 điểm</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleManualScoreAdjust(1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    <span>1 điểm</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleManualScoreAdjust(2)}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-sm font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    <span>2 điểm</span>
                  </button>
                </div>
              </div>

              {/* Answer & Explanation Recap */}
              <div className={`mt-4 rounded-xl border p-4 text-sm ${isDarkBg ? 'border-slate-800 bg-slate-800/50' : 'border-slate-200 bg-slate-50'}`}>
                <div>
                  <strong>Đáp án chuẩn:</strong>{' '}
                  {currentQuestion.correctAnswer || '(Câu hỏi mở)'}
                </div>
                {currentQuestion.explanation && (
                  <div className="mt-1">
                    <strong>Giải thích:</strong> {currentQuestion.explanation}
                  </div>
                )}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setPhase('SETUP');
                    onNavigateTab('stats');
                  }}
                  className={`rounded-xl border px-5 py-3 text-sm font-semibold cursor-pointer ${
                    isDarkBg
                      ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                      : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  Kết thúc & Xem bảng tổng kết
                </button>

                <button
                  type="button"
                  onClick={handleNextStep}
                  className="inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-7 py-3.5 text-base font-bold text-white shadow-lg shadow-blue-600/20 hover:bg-blue-700 transition-colors cursor-pointer"
                >
                  <span>
                    {spinMode === 'multi_select' && activeQueueIndex + 1 < selectedQueue.length
                      ? `HỌC SINH TIẾP THEO (${selectedQueue[activeQueueIndex + 1].name})`
                      : 'HỌC SINH TIẾP THEO'}
                  </span>
                  <ArrowRight className="h-5 w-5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmResetOpen}
        title="Chơi lại từ đầu?"
        message="Thao tác này sẽ làm mới vòng quay, bộ câu hỏi đã dùng và đặt lại điểm số phiên hiện tại của lớp về 0."
        danger
        confirmLabel="Xác nhận chơi lại"
        onConfirm={async () => {
          aiVoice.stop();
          setConfirmResetOpen(false);
          setCalledStudentIds([]);
          setUsedQuestionIds([]);
          setSeqQuestionCursor(0);
          setSelectedQueue([]);
          setActiveQueueIndex(0);
          if (currentClass) {
            await onResetClassStats(currentClass.id);
          }
          setPhase('WHEEL');
        }}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
};
