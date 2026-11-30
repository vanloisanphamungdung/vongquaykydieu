/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { ClassManager } from './components/ClassManager';
import { GameStage } from './components/GameStage';
import { QuestionBank } from './components/QuestionBank';
import { SettingsAndGuide } from './components/SettingsAndGuide';
import { StatsAndHistory } from './components/StatsAndHistory';
import {
  addHistoryRecord,
  clearAllDatabase,
  clearAllHistory,
  clearAllQuestions,
  deleteClassById,
  deleteQuestionById,
  loadAllData,
  restoreFullBackup,
  saveClass,
  saveQuestion,
  saveQuestionsBatch,
  saveSettings,
} from './db/storage';
import {
  AppSettings,
  AppTab,
  BACKGROUND_THEMES,
  BackupPayload,
  Classroom,
  DEFAULT_SETTINGS,
  Question,
  TurnRecord,
} from './types';
import { soundFx } from './utils/sound';

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'game', label: 'Trò chơi' },
  { id: 'classes', label: 'Lớp học' },
  { id: 'questions', label: 'Câu hỏi' },
  { id: 'stats', label: 'Thống kê' },
  { id: 'settings', label: 'Cài đặt' },
];

export default function App() {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<AppTab>('game');
  const [classes, setClasses] = useState<Classroom[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [history, setHistory] = useState<TurnRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const refreshFromDb = useCallback(async () => {
    const data = await loadAllData();
    setClasses(data.classes);
    setQuestions(data.questions);
    setHistory(data.history);
    setSettings(data.settings);
    soundFx.configure(
      data.settings.soundEnabled,
      data.settings.soundVolume,
      data.settings.bgmEnabled,
      data.settings.bgmVolume,
      data.settings.bgmStyle,
    );

    setSelectedClassId((prev) => {
      if (prev && data.classes.some((c) => c.id === prev)) return prev;
      return data.classes[0]?.id ?? null;
    });
  }, []);

  useEffect(() => {
    refreshFromDb().finally(() => setLoading(false));
  }, [refreshFromDb]);

  useEffect(() => {
    soundFx.configure(
      settings.soundEnabled,
      settings.soundVolume,
      settings.bgmEnabled,
      settings.bgmVolume,
      settings.bgmStyle,
    );
  }, [
    settings.soundEnabled,
    settings.soundVolume,
    settings.bgmEnabled,
    settings.bgmVolume,
    settings.bgmStyle,
  ]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if browser restricts fullscreen inside iframe
    }
  }, []);

  const handleUpdateSettings = useCallback(async (next: AppSettings) => {
    setSettings(next);
    await saveSettings(next);
  }, []);

  // Global keyboard shortcuts (F: Fullscreen, M: Mute/Unmute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (isTyping) return;

      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        handleUpdateSettings({ ...settings, soundEnabled: !settings.soundEnabled });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleFullscreen, handleUpdateSettings, settings]);

  const handleSaveClass = async (classroom: Classroom) => {
    await saveClass(classroom);
    setClasses((prev) => {
      const exists = prev.some((c) => c.id === classroom.id);
      if (exists) {
        return prev.map((c) => (c.id === classroom.id ? classroom : c));
      }
      return [...prev, classroom];
    });
  };

  const handleDeleteClass = async (id: string) => {
    await deleteClassById(id);
    setClasses((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (selectedClassId === id) {
        setSelectedClassId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleResetClassStats = async (classId: string) => {
    const target = classes.find((c) => c.id === classId);
    if (!target) return;
    const reset: Classroom = {
      ...target,
      students: target.students.map((s) => ({
        ...s,
        callCount: 0,
        answeredCount: 0,
        correctCount: 0,
        wrongCount: 0,
        incompleteCount: 0,
        totalScore: 0,
      })),
      updatedAt: Date.now(),
    };
    await handleSaveClass(reset);
  };

  const handleSaveQuestion = async (question: Question) => {
    await saveQuestion(question);
    setQuestions((prev) => {
      const exists = prev.some((q) => q.id === question.id);
      if (exists) {
        return prev.map((q) => (q.id === question.id ? question : q));
      }
      return [...prev, question];
    });
  };

  const handleSaveQuestionsBatch = async (batch: Question[]) => {
    await saveQuestionsBatch(batch);
    setQuestions((prev) => [...prev, ...batch]);
  };

  const handleDeleteQuestion = async (id: string) => {
    await deleteQuestionById(id);
    setQuestions((prev) => prev.filter((q) => q.id !== id));
  };

  const handleClearAllQuestions = async () => {
    await clearAllQuestions();
    setQuestions([]);
  };

  const handleRecordTurn = async (record: TurnRecord) => {
    await addHistoryRecord(record);
    setHistory((prev) => [record, ...prev]);
  };

  const handleClearHistory = async () => {
    await clearAllHistory();
    setHistory([]);
  };

  const handleRestoreBackup = async (payload: BackupPayload) => {
    await restoreFullBackup(payload);
    await refreshFromDb();
  };

  const handleClearAllData = async () => {
    await clearAllDatabase();
    setClasses([]);
    setSelectedClassId(null);
    setQuestions([]);
    setHistory([]);
    setSettings(DEFAULT_SETTINGS);
  };

  const isCustomBg = settings.backgroundTheme === 'custom' && Boolean(settings.customBackgroundUrl);
  const presetTheme =
    settings.backgroundTheme !== 'custom'
      ? BACKGROUND_THEMES[settings.backgroundTheme] ?? BACKGROUND_THEMES.clean_studio
      : BACKGROUND_THEMES.clean_studio;
  const isDarkBg = !isCustomBg && presetTheme.isDark;

  return (
    <div
      className={`min-h-screen flex flex-col transition-colors ${
        isCustomBg ? 'text-slate-900 bg-slate-100' : presetTheme.containerClass
      }`}
      style={
        isCustomBg
          ? {
              backgroundImage: `linear-gradient(rgba(248, 250, 252, 0.72), rgba(248, 250, 252, 0.72)), url("${settings.customBackgroundUrl}")`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              backgroundAttachment: 'fixed',
            }
          : undefined
      }
    >
      {/* Top Bar Contract: Brand wordmark — 5 single-line nav links — 1 primary CTA */}
      <header
        className={`no-print border-b backdrop-blur-md sticky top-0 z-30 ${
          isDarkBg
            ? 'border-slate-800 bg-slate-950/90 text-slate-100'
            : 'border-slate-200 bg-white/90 text-slate-900'
        }`}
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('game');
            }}
            className="text-lg font-bold tracking-tight font-display whitespace-nowrap shrink-0"
          >
            Vòng Quay Kì Diệu
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-blue-600 text-blue-600 font-semibold'
                      : isDarkBg
                        ? 'border-transparent text-slate-300 hover:text-white'
                        : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span>Thu gọn</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>Toàn màn hình</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <nav className="md:hidden flex items-center gap-4 px-4 pb-2.5 overflow-x-auto text-xs font-medium border-t border-slate-200/40 pt-2">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`pb-1 border-b-2 whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-blue-600 text-blue-600 font-semibold'
                    : isDarkBg
                      ? 'border-transparent text-slate-300'
                      : 'border-transparent text-slate-600'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {loading ? (
          <div className="py-24 text-center text-sm text-slate-500">
            Đang tải dữ liệu lớp học và ngân hàng câu hỏi...
          </div>
        ) : (
          <>
            {activeTab === 'game' && (
              <GameStage
                classes={classes}
                selectedClassId={selectedClassId}
                onSelectClass={setSelectedClassId}
                questions={questions}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                onUpdateClass={handleSaveClass}
                onRecordTurn={handleRecordTurn}
                onNavigateTab={setActiveTab}
                onResetClassStats={handleResetClassStats}
                isDarkBg={isDarkBg}
              />
            )}

            {activeTab === 'classes' && (
              <ClassManager
                classes={classes}
                selectedClassId={selectedClassId}
                onSelectClass={setSelectedClassId}
                onSaveClass={handleSaveClass}
                onDeleteClass={handleDeleteClass}
                isDarkBg={isDarkBg}
              />
            )}

            {activeTab === 'questions' && (
              <QuestionBank
                questions={questions}
                onSaveQuestion={handleSaveQuestion}
                onSaveQuestionsBatch={handleSaveQuestionsBatch}
                onDeleteQuestion={handleDeleteQuestion}
                onClearAllQuestions={handleClearAllQuestions}
                isDarkBg={isDarkBg}
              />
            )}

            {activeTab === 'stats' && (
              <StatsAndHistory
                classes={classes}
                selectedClassId={selectedClassId}
                onSelectClass={setSelectedClassId}
                history={history}
                onClearHistory={handleClearHistory}
                onUpdateClass={handleSaveClass}
                isDarkBg={isDarkBg}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsAndGuide
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                onRestoreBackup={handleRestoreBackup}
                onClearAllData={handleClearAllData}
                isDarkBg={isDarkBg}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
