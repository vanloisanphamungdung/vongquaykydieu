import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Edit3,
  FileSpreadsheet,
  FolderPlus,
  Plus,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Classroom, Student } from '../types';
import { createId, parseStudentText, parseStudentsFromFile } from '../utils/fileParsers';
import { useTransparentLotusUrls } from '../utils/lotusAssets';
import { ConfirmDialog } from './ConfirmDialog';
import { LotusPatternFill } from './LotusPatternFill';

interface ClassManagerProps {
  classes: Classroom[];
  selectedClassId: string | null;
  onSelectClass: (id: string | null) => void;
  onSaveClass: (classroom: Classroom) => Promise<void>;
  onDeleteClass: (id: string) => Promise<void>;
  isDarkBg?: boolean;
}

export const ClassManager: React.FC<ClassManagerProps> = ({
  classes,
  selectedClassId,
  onSelectClass,
  onSaveClass,
  onDeleteClass,
  isDarkBg = false,
}) => {
  const [newClassName, setNewClassName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const [singleStudentName, setSingleStudentName] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [showBulkModal, setShowBulkModal] = useState(false);

  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [editingStudentName, setEditingStudentName] = useState('');

  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({ open: false, title: '', message: '', onConfirm: () => {} });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { blueUrl, pinkUrl } = useTransparentLotusUrls();

  const currentClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) ?? null,
    [classes, selectedClassId],
  );

  // Detect duplicate student names without deleting them
  const duplicateNames = useMemo(() => {
    if (!currentClass) return [];
    const counts = new Map<string, number>();
    const dups = new Set<string>();
    for (const s of currentClass.students) {
      const key = s.name.trim().toLocaleLowerCase('vi');
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      if (next > 1) dups.add(s.name.trim());
    }
    return Array.from(dups);
  }, [currentClass]);

  const cardSurface = isDarkBg
    ? 'bg-slate-900/90 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const mutedText = isDarkBg ? 'text-slate-400' : 'text-slate-500';
  const inputClass = isDarkBg
    ? 'bg-slate-800 border-slate-700 text-slate-100 placeholder:text-slate-400'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400';

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newClassName.trim();
    if (!trimmed) return;
    const now = Date.now();
    const created: Classroom = {
      id: createId('cls'),
      name: trimmed,
      students: [],
      createdAt: now,
      updatedAt: now,
    };
    await onSaveClass(created);
    onSelectClass(created.id);
    setNewClassName('');
  };

  const handleRenameSubmit = async (cls: Classroom) => {
    const trimmed = renameValue.trim();
    if (!trimmed) {
      setRenamingId(null);
      return;
    }
    await onSaveClass({ ...cls, name: trimmed, updatedAt: Date.now() });
    setRenamingId(null);
  };

  const handleDuplicateClass = async (cls: Classroom) => {
    const now = Date.now();
    const cloned: Classroom = {
      id: createId('cls'),
      name: `${cls.name} (Bản sao)`,
      students: cls.students.map((s) => ({
        ...s,
        id: createId('stu'),
        callCount: 0,
        answeredCount: 0,
        correctCount: 0,
        wrongCount: 0,
        incompleteCount: 0,
        totalScore: 0,
      })),
      createdAt: now,
      updatedAt: now,
    };
    await onSaveClass(cloned);
    onSelectClass(cloned.id);
  };

  const createEmptyStudent = (name: string): Student => ({
    id: createId('stu'),
    name,
    callCount: 0,
    answeredCount: 0,
    correctCount: 0,
    wrongCount: 0,
    incompleteCount: 0,
    totalScore: 0,
  });

  const handleAddSingleStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentClass) return;
    const trimmed = singleStudentName.trim();
    if (!trimmed) return;

    const updated: Classroom = {
      ...currentClass,
      students: [...currentClass.students, createEmptyStudent(trimmed)],
      updatedAt: Date.now(),
    };
    await onSaveClass(updated);
    setSingleStudentName('');
    setImportError(null);
  };

  const handleBulkAdd = async () => {
    if (!currentClass) return;
    const parsed = parseStudentText(bulkText);
    if (parsed.names.length === 0) {
      setImportError('Không có tên học sinh hợp lệ nào để thêm.');
      return;
    }

    const newStudents = parsed.names.map(createEmptyStudent);
    const updated: Classroom = {
      ...currentClass,
      students: [...currentClass.students, ...newStudents],
      updatedAt: Date.now(),
    };
    await onSaveClass(updated);

    const msgs: string[] = [`Đã thêm ${newStudents.length} học sinh.`];
    if (parsed.emptyLinesRemoved > 0) {
      msgs.push(`Đã tự động loại bỏ ${parsed.emptyLinesRemoved} dòng trống.`);
    }
    if (parsed.duplicates.length > 0) {
      msgs.push(`Lưu ý có tên trùng lặp: ${parsed.duplicates.join(', ')}.`);
    }
    setImportNotice(msgs.join(' '));
    setImportError(null);
    setBulkText('');
    setShowBulkModal(false);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentClass) return;

    try {
      const parsed = await parseStudentsFromFile(file);
      if (parsed.names.length === 0) {
        setImportError('Tệp không chứa tên học sinh nào hoặc không đọc được dữ liệu.');
        return;
      }
      const newStudents = parsed.names.map(createEmptyStudent);
      const updated: Classroom = {
        ...currentClass,
        students: [...currentClass.students, ...newStudents],
        updatedAt: Date.now(),
      };
      await onSaveClass(updated);

      const msgs: string[] = [`Đã nhập ${newStudents.length} học sinh từ tệp "${file.name}".`];
      if (parsed.emptyLinesRemoved > 0) {
        msgs.push(`Đã bỏ qua ${parsed.emptyLinesRemoved} dòng trống.`);
      }
      if (parsed.duplicates.length > 0) {
        msgs.push(`Phát hiện tên trùng lặp: ${parsed.duplicates.join(', ')}.`);
      }
      setImportNotice(msgs.join(' '));
      setImportError(null);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Không thể đọc tệp đã chọn.');
    }
  };

  const handleSaveStudentEdit = async (studentId: string) => {
    if (!currentClass) return;
    const trimmed = editingStudentName.trim();
    if (!trimmed) {
      setEditingStudentId(null);
      return;
    }
    const updated: Classroom = {
      ...currentClass,
      students: currentClass.students.map((s) =>
        s.id === studentId ? { ...s, name: trimmed } : s,
      ),
      updatedAt: Date.now(),
    };
    await onSaveClass(updated);
    setEditingStudentId(null);
  };

  const handleRemoveStudent = async (studentId: string) => {
    if (!currentClass) return;
    const updated: Classroom = {
      ...currentClass,
      students: currentClass.students.filter((s) => s.id !== studentId),
      updatedAt: Date.now(),
    };
    await onSaveClass(updated);
  };

  const handleClearStudents = () => {
    if (!currentClass || currentClass.students.length === 0) return;
    setConfirmState({
      open: true,
      title: 'Xóa toàn bộ danh sách học sinh?',
      message: `Thầy cô có chắc chắn muốn xóa toàn bộ ${currentClass.students.length} học sinh khỏi lớp "${currentClass.name}"? Thao tác này không thể hoàn tác.`,
      onConfirm: async () => {
        await onSaveClass({
          ...currentClass,
          students: [],
          updatedAt: Date.now(),
        });
        setConfirmState((prev) => ({ ...prev, open: false }));
      },
    });
  };

  const handleConfirmDeleteClass = (cls: Classroom) => {
    setConfirmState({
      open: true,
      title: `Xóa lớp "${cls.name}"?`,
      message: `Toàn bộ danh sách ${cls.students.length} học sinh và điểm số gắn với lớp này sẽ bị xóa.`,
      onConfirm: async () => {
        await onDeleteClass(cls.id);
        setConfirmState((prev) => ({ ...prev, open: false }));
      },
    });
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Classrooms list */}
        <div className={`lg:col-span-4 rounded-2xl border p-5 ${cardSurface}`}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Users className="h-5 w-5 text-blue-600" />
              <span>Danh sách lớp học</span>
            </h2>
            <span className={`text-sm font-medium tabular-nums ${mutedText}`}>
              {classes.length} lớp
            </span>
          </div>

          <form onSubmit={handleCreateClass} className="mt-4 flex gap-2">
            <input
              type="text"
              value={newClassName}
              onChange={(e) => setNewClassName(e.target.value)}
              placeholder="Tên lớp mới (ví dụ: 6A1)..."
              className={`flex-1 min-w-0 rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${inputClass}`}
            />
            <button
              type="submit"
              disabled={!newClassName.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderPlus className="h-4 w-4" />
              <span>Tạo lớp</span>
            </button>
          </form>

          {classes.length === 0 ? (
            <div className={`mt-6 rounded-xl border border-dashed p-6 text-center ${isDarkBg ? 'border-slate-700' : 'border-slate-300'}`}>
              <p className="text-sm font-medium">Chưa có lớp học nào</p>
              <p className={`mt-1 text-xs ${mutedText}`}>
                Nhập tên lớp ở ô phía trên rồi nhấn "Tạo lớp" để bắt đầu quản lý học sinh.
              </p>
            </div>
          ) : (
            <ul className="mt-4 space-y-2">
              {classes.map((cls) => {
                const isSelected = cls.id === selectedClassId;
                const isRenaming = renamingId === cls.id;
                return (
                  <li
                    key={cls.id}
                    className={`rounded-xl border p-3 transition-colors ${
                      isSelected
                        ? isDarkBg
                          ? 'border-blue-500 bg-blue-950/40'
                          : 'border-blue-500 bg-blue-50/70'
                        : isDarkBg
                          ? 'border-slate-800 hover:bg-slate-800/60'
                          : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {isRenaming ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRenameSubmit(cls);
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                          autoFocus
                          className={`flex-1 rounded-lg border px-2.5 py-1.5 text-sm ${inputClass}`}
                        />
                        <button
                          type="button"
                          onClick={() => handleRenameSubmit(cls)}
                          className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                          aria-label="Lưu tên lớp"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingId(null)}
                          className="p-1.5 rounded-lg bg-slate-200 text-slate-700 hover:bg-slate-300"
                          aria-label="Hủy đổi tên"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectClass(cls.id)}
                          className="flex-1 text-left min-w-0 cursor-pointer"
                        >
                          <div className="font-semibold text-sm truncate">{cls.name}</div>
                          <div className={`text-xs mt-0.5 tabular-nums ${mutedText}`}>
                            {cls.students.length} học sinh
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingId(cls.id);
                              setRenameValue(cls.name);
                            }}
                            title="Đổi tên lớp"
                            className={`p-1.5 rounded-lg transition-colors ${isDarkBg ? 'hover:bg-slate-700 text-slate-300' : 'hover:bg-slate-200 text-slate-600'}`}
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateClass(cls)}
                            title="Nhân bản lớp"
                            className={`p-1.5 rounded-lg transition-colors ${isDarkBg ? 'hover:bg-slate-700 text-slate-300' : 'hover:bg-slate-200 text-slate-600'}`}
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleConfirmDeleteClass(cls)}
                            title="Xóa lớp"
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Right column: Students in selected class */}
        <div className={`lg:col-span-8 rounded-2xl border p-5 sm:p-6 ${cardSurface}`}>
          {!currentClass ? (
            <div className="py-16 text-center">
              <Users className="h-12 w-12 mx-auto text-slate-400" />
              <h3 className="mt-4 text-lg font-semibold">Chưa chọn lớp học</h3>
              <p className={`mt-2 text-sm max-w-md mx-auto ${mutedText}`}>
                Hãy tạo một lớp học mới hoặc chọn lớp ở cột bên trái để thêm và quản lý danh sách học sinh.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200/70">
                <div>
                  <h2 className="text-xl font-bold">{currentClass.name}</h2>
                  <p className={`text-sm mt-0.5 tabular-nums ${mutedText}`}>
                    Tổng số học sinh: <strong className={isDarkBg ? 'text-white' : 'text-slate-900'}>{currentClass.students.length}</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBulkModal(true)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isDarkBg
                        ? 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100'
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <UserPlus className="h-4 w-4 text-blue-600" />
                    <span>Dán danh sách</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isDarkBg
                        ? 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100'
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                    <span>Nhập Word / Excel / CSV</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".docx,.xlsx,.xls,.csv,.txt"
                    onChange={handleFileUpload}
                    className="hidden"
                  />

                  {currentClass.students.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearStudents}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>Xóa toàn bộ</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Add single student */}
              <form onSubmit={handleAddSingleStudent} className="mt-4 flex gap-2">
                <input
                  type="text"
                  value={singleStudentName}
                  onChange={(e) => setSingleStudentName(e.target.value)}
                  placeholder="Nhập họ và tên học sinh..."
                  className={`flex-1 min-w-0 rounded-xl border px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${inputClass}`}
                />
                <button
                  type="submit"
                  disabled={!singleStudentName.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Thêm học sinh</span>
                </button>
              </form>

              {/* Notices & Duplicate Warnings */}
              {importNotice && (
                <div className="mt-4 flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                  <span>{importNotice}</span>
                  <button type="button" onClick={() => setImportNotice(null)} className="shrink-0">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {importError && (
                <div className="mt-4 flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                  <span>{importError}</span>
                  <button type="button" onClick={() => setImportError(null)} className="shrink-0">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {duplicateNames.length > 0 && (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <strong>Cảnh báo tên trùng lặp:</strong> Trong lớp hiện có tên xuất hiện nhiều hơn một lần ({duplicateNames.join(', ')}). Hệ thống giữ nguyên dữ liệu để thầy cô tự kiểm tra hoặc phân biệt thêm ký hiệu.
                  </div>
                </div>
              )}

              {/* Students list */}
              {currentClass.students.length === 0 ? (
                <div className={`mt-6 rounded-xl border border-dashed p-10 text-center ${isDarkBg ? 'border-slate-700' : 'border-slate-300'}`}>
                  <p className="text-base font-medium">Lớp "{currentClass.name}" chưa có học sinh</p>
                  <p className={`mt-1.5 text-sm ${mutedText}`}>
                    Thầy cô có thể nhập từng tên ở trên, dán danh sách nhiều dòng, hoặc nhập từ tệp Word (.docx), Excel (.xlsx, .xls), CSV.
                  </p>
                </div>
              ) : (
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className={`border-b ${isDarkBg ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                        <th className="py-2.5 px-3 font-semibold w-14">STT</th>
                        <th className="py-2.5 px-3 font-semibold">Họ và tên học sinh</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Lượt gọi</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Đúng / Trả lời</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Tổng điểm</th>
                        <th className="py-2.5 px-3 font-semibold text-right w-24">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60">
                      {currentClass.students.map((stu, idx) => {
                        const isDup = duplicateNames.some(
                          (d) => d.toLocaleLowerCase('vi') === stu.name.trim().toLocaleLowerCase('vi'),
                        );
                        return (
                          <tr
                            key={stu.id}
                            className={isDarkBg ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'}
                          >
                            <td className={`py-2.5 px-3 tabular-nums ${mutedText}`}>{idx + 1}</td>
                            <td className="py-2.5 px-3">
                              {editingStudentId === stu.id ? (
                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    value={editingStudentName}
                                    onChange={(e) => setEditingStudentName(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') handleSaveStudentEdit(stu.id);
                                      if (e.key === 'Escape') setEditingStudentId(null);
                                    }}
                                    autoFocus
                                    className={`rounded-lg border px-2.5 py-1 text-sm w-full max-w-xs ${inputClass}`}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleSaveStudentEdit(stu.id)}
                                    className="p-1 rounded bg-emerald-600 text-white"
                                  >
                                    <Check className="h-4 w-4" />
                                  </button>
                                </div>
                              ) : (
                                <div
                                  className={`relative overflow-hidden rounded-xl border px-3 py-2 flex items-center gap-2.5 ${
                                    isDarkBg
                                      ? 'border-slate-700 bg-slate-800/90'
                                      : idx % 2 === 0
                                        ? 'border-pink-200/80 bg-pink-50/75'
                                        : 'border-sky-200/80 bg-sky-50/75'
                                  }`}
                                >
                                  <LotusPatternFill index={idx} opacity={isDarkBg ? 0.45 : 0.72} />
                                  <span className="relative z-10 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/80 bg-white/90 shadow-xs">
                                    <img
                                      src={idx % 2 === 0 ? pinkUrl : blueUrl}
                                      alt=""
                                      className="h-5 w-5 object-contain"
                                    />
                                  </span>
                                  <span
                                    className={`relative z-10 rounded-lg px-2 py-0.5 font-semibold ${
                                      isDarkBg
                                        ? 'bg-slate-900/75 text-slate-100'
                                        : 'bg-white/80 text-slate-900'
                                    }`}
                                  >
                                    {stu.name}
                                  </span>
                                  {isDup && (
                                    <span className="relative z-10 rounded-md bg-amber-100/90 px-1.5 py-0.5 text-xs text-amber-800 font-medium">
                                      (Trùng tên)
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums">{stu.callCount}</td>
                            <td className="py-2.5 px-3 text-right tabular-nums">
                              {stu.correctCount} / {stu.answeredCount}
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold text-blue-600 tabular-nums">
                              {stu.totalScore}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingStudentId(stu.id);
                                    setEditingStudentName(stu.name);
                                  }}
                                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors"
                                  title="Chỉnh sửa tên"
                                >
                                  <Edit3 className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveStudent(stu.id)}
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors"
                                  title="Xóa học sinh"
                                >
                                  <Trash2 className="h-4 w-4" />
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
            </>
          )}
        </div>
      </div>

      {/* Bulk Paste Modal */}
      {showBulkModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-xl p-6 text-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Dán danh sách học sinh</h3>
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1.5 text-sm text-slate-500">
              Mỗi dòng tương ứng với một học sinh. Các dòng trống sẽ tự động được loại bỏ.
            </p>
            <textarea
              rows={9}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder="Dán danh sách tên học sinh vào đây (mỗi học sinh 1 dòng)..."
              className="mt-4 w-full rounded-xl border border-slate-300 p-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleBulkAdd}
                className="px-5 py-2 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Thêm vào lớp
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        danger
        confirmLabel="Xác nhận xóa"
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
};
