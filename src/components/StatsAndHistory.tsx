import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Award,
  BarChart3,
  FileSpreadsheet,
  FileText,
  History,
  Minus,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import {
  COGNITIVE_LEVEL_LABELS,
  Classroom,
  OUTCOME_LABELS,
  Student,
  TurnRecord,
} from '../types';
import { exportSummaryToExcel, exportSummaryToPdf } from '../utils/exportReports';
import { ConfirmDialog } from './ConfirmDialog';
import { LotusPatternFill } from './LotusPatternFill';

interface StatsAndHistoryProps {
  classes: Classroom[];
  selectedClassId: string | null;
  onSelectClass: (id: string | null) => void;
  history: TurnRecord[];
  onClearHistory: () => Promise<void>;
  onUpdateClass: (updated: Classroom) => Promise<void>;
  isDarkBg?: boolean;
}

type SortField = 'totalScore' | 'correctCount' | 'name';

export const StatsAndHistory: React.FC<StatsAndHistoryProps> = ({
  classes,
  selectedClassId,
  onSelectClass,
  history,
  onClearHistory,
  onUpdateClass,
  isDarkBg = false,
}) => {
  const [sortBy, setSortBy] = useState<SortField>('totalScore');
  const [sortAsc, setSortAsc] = useState(false);
  const [inspectStudent, setInspectStudent] = useState<Student | null>(null);
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);

  const currentClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) ?? classes[0] ?? null,
    [classes, selectedClassId],
  );

  const classHistory = useMemo(() => {
    if (!currentClass) return history;
    return history.filter((h) => h.classId === currentClass.id);
  }, [history, currentClass]);

  const students = currentClass?.students ?? [];

  const summary = useMemo(() => {
    const participating = students.filter((s) => s.callCount > 0).length;
    const totalSpins = students.reduce((acc, s) => acc + s.callCount, 0);
    const totalAnswered = students.reduce((acc, s) => acc + s.answeredCount, 0);
    const totalCorrect = students.reduce((acc, s) => acc + s.correctCount, 0);
    const uniqueQuestionsUsed = new Set(classHistory.map((h) => h.questionId)).size;
    const completionRate =
      students.length > 0 ? Math.round((participating / students.length) * 100) : 0;
    const accuracyRate =
      totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0;

    return {
      participating,
      totalSpins,
      uniqueQuestionsUsed,
      completionRate,
      accuracyRate,
    };
  }, [students, classHistory]);

  const sortedStudents = useMemo(() => {
    const list = [...students];
    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'name') {
        cmp = a.name.localeCompare(b.name, 'vi');
      } else if (sortBy === 'correctCount') {
        cmp = a.correctCount - b.correctCount;
      } else {
        cmp = a.totalScore - b.totalScore;
      }
      return sortAsc ? cmp : -cmp;
    });
    return list;
  }, [students, sortBy, sortAsc]);

  const topPerformers = useMemo(() => {
    return [...students]
      .filter((s) => s.totalScore > 0)
      .sort((a, b) => b.totalScore - a.totalScore || b.correctCount - a.correctCount)
      .slice(0, 3);
  }, [students]);

  const inspectedHistory = useMemo(() => {
    if (!inspectStudent) return [];
    return history.filter((h) => h.studentId === inspectStudent.id);
  }, [history, inspectStudent]);

  const handleSortToggle = (field: SortField) => {
    if (sortBy === field) {
      setSortAsc((p) => !p);
    } else {
      setSortBy(field);
      setSortAsc(field === 'name');
    }
  };

  const handleManualAdjust = async (studentId: string, delta: number) => {
    if (!currentClass) return;
    const updated: Classroom = {
      ...currentClass,
      students: currentClass.students.map((s) =>
        s.id === studentId ? { ...s, totalScore: Math.max(0, s.totalScore + delta) } : s,
      ),
      updatedAt: Date.now(),
    };
    await onUpdateClass(updated);
  };

  const cardSurface = isDarkBg
    ? 'bg-slate-900/90 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const mutedText = isDarkBg ? 'text-slate-400' : 'text-slate-500';
  const inputClass = isDarkBg
    ? 'bg-slate-800 border-slate-700 text-slate-100'
    : 'bg-white border-slate-300 text-slate-900';

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 space-y-6">
      {/* Header & Export Toolbar */}
      <div className={`rounded-2xl border p-5 sm:p-6 ${cardSurface}`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-blue-600" />
              <span>Bảng tổng kết & Thống kê kết quả</span>
            </h2>
            <p className={`text-sm mt-0.5 ${mutedText}`}>
              Theo dõi chi tiết lượt gọi, điểm số và lịch sử trả lời của từng học sinh.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            {classes.length > 0 && (
              <select
                value={currentClass?.id ?? ''}
                onChange={(e) => onSelectClass(e.target.value || null)}
                className={`rounded-xl border px-3.5 py-2 text-sm ${inputClass}`}
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    Lớp: {c.name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => exportSummaryToExcel(currentClass, classHistory)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-medium cursor-pointer ${
                isDarkBg
                  ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              <span>Xuất Excel</span>
            </button>

            <button
              type="button"
              onClick={() => exportSummaryToPdf(currentClass, classHistory)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-medium cursor-pointer ${
                isDarkBg
                  ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              <FileText className="h-4 w-4 text-rose-600" />
              <span>Xuất PDF</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              <span>In bảng tổng kết</span>
            </button>
          </div>
        </div>

        {/* 4 Summary KPIs */}
        <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className={`rounded-xl border p-4 ${isDarkBg ? 'border-slate-800 bg-slate-800/40' : 'border-slate-200 bg-slate-50'}`}>
            <div className={`text-xs font-medium ${mutedText}`}>Học sinh tham gia</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">
              {summary.participating} / {students.length}
            </div>
            <div className={`mt-0.5 text-xs tabular-nums ${mutedText}`}>
              Hoàn thành: {summary.completionRate}%
            </div>
          </div>

          <div className={`rounded-xl border p-4 ${isDarkBg ? 'border-slate-800 bg-slate-800/40' : 'border-slate-200 bg-slate-50'}`}>
            <div className={`text-xs font-medium ${mutedText}`}>Tổng số lượt quay</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">{summary.totalSpins}</div>
            <div className={`mt-0.5 text-xs ${mutedText}`}>Trong lớp hiện tại</div>
          </div>

          <div className={`rounded-xl border p-4 ${isDarkBg ? 'border-slate-800 bg-slate-800/40' : 'border-slate-200 bg-slate-50'}`}>
            <div className={`text-xs font-medium ${mutedText}`}>Câu hỏi đã sử dụng</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">{summary.uniqueQuestionsUsed}</div>
            <div className={`mt-0.5 text-xs tabular-nums ${mutedText}`}>
              Tổng lượt trả lời: {classHistory.length}
            </div>
          </div>

          <div className={`rounded-xl border p-4 ${isDarkBg ? 'border-slate-800 bg-slate-800/40' : 'border-slate-200 bg-slate-50'}`}>
            <div className={`text-xs font-medium ${mutedText}`}>Tỷ lệ trả lời đúng</div>
            <div className="mt-1 text-2xl font-bold text-emerald-600 tabular-nums">
              {summary.accuracyRate}%
            </div>
            <div className={`mt-0.5 text-xs ${mutedText}`}>Tính trên số câu đã trả lời</div>
          </div>
        </div>

        {/* Top Performers */}
        {topPerformers.length > 0 && (
          <div className="mt-6">
            <h3 className="text-sm font-semibold flex items-center gap-2 mb-3">
              <Award className="h-4 w-4 text-amber-500" />
              <span>Học sinh có kết quả nổi bật</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {topPerformers.map((stu, idx) => (
                <div
                  key={stu.id}
                  className={`relative overflow-hidden rounded-xl border p-4 flex items-center justify-between gap-3 ${
                    idx === 0
                      ? 'border-amber-300 bg-amber-50/85 text-slate-900'
                      : isDarkBg
                        ? 'border-slate-800 bg-slate-800/70'
                        : idx % 2 === 0
                          ? 'border-pink-200 bg-pink-50/75'
                          : 'border-sky-200 bg-sky-50/75'
                  }`}
                >
                  <LotusPatternFill index={idx} opacity={isDarkBg ? 0.38 : 0.65} />
                  <div
                    className={`relative z-10 rounded-lg px-2.5 py-1 ${
                      isDarkBg && idx !== 0 ? 'bg-slate-900/75' : 'bg-white/80'
                    }`}
                  >
                    <div className="text-xs font-semibold text-amber-700">Hạng {idx + 1}</div>
                    <div className="text-base font-bold mt-0.5">{stu.name}</div>
                    <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                      Đúng {stu.correctCount}/{stu.answeredCount} câu
                    </div>
                  </div>
                  <div className="relative z-10 rounded-lg bg-white/85 px-2.5 py-1 text-2xl font-bold text-blue-600 tabular-nums">
                    {stu.totalScore}đ
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Student Scoreboard Table */}
      <div className={`rounded-2xl border p-5 sm:p-6 ${cardSurface}`}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-lg font-bold">Bảng điểm chi tiết</h3>
          <div className="flex flex-wrap items-center gap-2 no-print">
            <span className={`text-xs ${mutedText}`}>Sắp xếp theo:</span>
            <button
              type="button"
              onClick={() => handleSortToggle('totalScore')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                sortBy === 'totalScore'
                  ? 'bg-blue-600 text-white'
                  : isDarkBg
                    ? 'bg-slate-800 text-slate-300'
                    : 'bg-slate-100 text-slate-700'
              }`}
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>Điểm</span>
            </button>
            <button
              type="button"
              onClick={() => handleSortToggle('correctCount')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                sortBy === 'correctCount'
                  ? 'bg-blue-600 text-white'
                  : isDarkBg
                    ? 'bg-slate-800 text-slate-300'
                    : 'bg-slate-100 text-slate-700'
              }`}
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>Số câu đúng</span>
            </button>
            <button
              type="button"
              onClick={() => handleSortToggle('name')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                sortBy === 'name'
                  ? 'bg-blue-600 text-white'
                  : isDarkBg
                    ? 'bg-slate-800 text-slate-300'
                    : 'bg-slate-100 text-slate-700'
              }`}
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>Tên</span>
            </button>
          </div>
        </div>

        {sortedStudents.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            Chưa có dữ liệu học sinh để thống kê.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className={`border-b ${isDarkBg ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                  <th className="py-2.5 px-3 font-semibold w-12">STT</th>
                  <th className="py-2.5 px-3 font-semibold">Họ và tên</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Lượt gọi</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Đã trả lời</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Đúng</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Sai</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Chưa HT</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Tỷ lệ đúng</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Tổng điểm</th>
                  <th className="py-2.5 px-3 font-semibold text-right no-print">Điều chỉnh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60">
                {sortedStudents.map((stu, idx) => {
                  const rate =
                    stu.answeredCount > 0
                      ? Math.round((stu.correctCount / stu.answeredCount) * 100)
                      : 0;
                  return (
                    <tr
                      key={stu.id}
                      className={isDarkBg ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'}
                    >
                      <td className={`py-2.5 px-3 tabular-nums ${mutedText}`}>{idx + 1}</td>
                      <td className="py-2 px-3 font-medium">
                        <button
                          type="button"
                          onClick={() => setInspectStudent(stu)}
                          className={`relative overflow-hidden w-full rounded-xl border px-3 py-1.5 text-left hover:border-blue-400 transition-colors cursor-pointer ${
                            isDarkBg
                              ? 'border-slate-700 bg-slate-800/80'
                              : idx % 2 === 0
                                ? 'border-pink-200/80 bg-pink-50/75'
                                : 'border-sky-200/80 bg-sky-50/75'
                          }`}
                          title="Xem lịch sử trả lời của học sinh này"
                        >
                          <LotusPatternFill index={idx} opacity={isDarkBg ? 0.4 : 0.68} />
                          <span
                            className={`relative z-10 inline-block rounded-md px-2 py-0.5 font-semibold hover:text-blue-600 ${
                              isDarkBg
                                ? 'bg-slate-900/75 text-slate-100'
                                : 'bg-white/80 text-slate-900'
                            }`}
                          >
                            {stu.name}
                          </span>
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{stu.callCount}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{stu.answeredCount}</td>
                      <td className="py-2.5 px-3 text-right text-emerald-600 font-medium tabular-nums">
                        {stu.correctCount}
                      </td>
                      <td className="py-2.5 px-3 text-right text-rose-600 tabular-nums">
                        {stu.wrongCount}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{stu.incompleteCount}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{rate}%</td>
                      <td className="py-2.5 px-3 text-right font-bold text-blue-600 tabular-nums">
                        {stu.totalScore}
                      </td>
                      <td className="py-2.5 px-3 text-right no-print">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleManualAdjust(stu.id, -1)}
                            className="p-1 rounded border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                            title="Trừ 1 điểm"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleManualAdjust(stu.id, 1)}
                            className="p-1 rounded border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                            title="Cộng 1 điểm"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Activity History Log */}
      <div className={`rounded-2xl border p-5 sm:p-6 ${cardSurface}`}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <History className="h-5 w-5 text-blue-600" />
            <span>Lịch sử hoạt động</span>
          </h3>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClearHistory(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 no-print cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xóa lịch sử</span>
            </button>
          )}
        </div>

        {classHistory.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            Chưa có lượt gọi tên và trả lời câu hỏi nào được ghi nhận.
          </div>
        ) : (
          <div className="divide-y divide-slate-200/70">
            {classHistory.map((item) => (
              <div
                key={item.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className={`flex flex-wrap items-center gap-2 text-xs ${mutedText}`}>
                    <span className="tabular-nums">
                      {new Date(item.timestamp).toLocaleString('vi-VN')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-blue-600">{item.studentName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{COGNITIVE_LEVEL_LABELS[item.questionLevel]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{item.responseTimeSeconds}s</span>
                  </div>
                  <p className="mt-1 text-sm font-medium truncate">{item.questionPrompt}</p>
                </div>

                <div className="flex items-center gap-3 shrink-0 text-sm">
                  <span
                    className={`font-semibold ${
                      item.outcome === 'correct'
                        ? 'text-emerald-600'
                        : item.outcome === 'wrong'
                          ? 'text-rose-600'
                          : 'text-amber-600'
                    }`}
                  >
                    {OUTCOME_LABELS[item.outcome]}
                  </span>
                  <span className="font-bold tabular-nums">
                    {item.pointsAwarded + item.bonusPoints >= 0
                      ? `+${item.pointsAwarded + item.bonusPoints}đ`
                      : `${item.pointsAwarded + item.bonusPoints}đ`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Inspect Student History Modal */}
      {inspectStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-2xl bg-white border border-slate-200 shadow-xl p-6 text-slate-900 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-lg font-bold">Lịch sử trả lời: {inspectStudent.name}</h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  Tổng điểm: {inspectStudent.totalScore} · Đúng {inspectStudent.correctCount}/{inspectStudent.answeredCount} câu
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectStudent(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex-1 overflow-y-auto divide-y divide-slate-200">
              {inspectedHistory.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  Học sinh này chưa có lượt trả lời nào.
                </p>
              ) : (
                inspectedHistory.map((h) => (
                  <div key={h.id} className="py-3">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>{new Date(h.timestamp).toLocaleString('vi-VN')}</span>
                      <span className="font-semibold text-slate-800">
                        {OUTCOME_LABELS[h.outcome]} ({h.pointsAwarded + h.bonusPoints}đ)
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-slate-900">{h.questionPrompt}</p>
                    {h.studentAnswerText && (
                      <p className="mt-0.5 text-xs text-slate-600">
                        Trả lời: {h.studentAnswerText}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmClearHistory}
        title="Xóa toàn bộ lịch sử hoạt động?"
        message="Thao tác này sẽ xóa toàn bộ nhật ký lượt quay và trả lời câu hỏi đã lưu. Dữ liệu lớp học và câu hỏi vẫn được giữ nguyên."
        danger
        confirmLabel="Xóa lịch sử"
        onConfirm={async () => {
          await onClearHistory();
          setConfirmClearHistory(false);
        }}
        onCancel={() => setConfirmClearHistory(false)}
      />
    </div>
  );
};
