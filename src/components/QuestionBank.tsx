import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileUp,
  Image as ImageIcon,
  Music,
  Plus,
  Search,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  COGNITIVE_LEVEL_LABELS,
  CognitiveLevel,
  MediaType,
  QUESTION_TYPE_LABELS,
  Question,
  QuestionType,
} from '../types';
import {
  ParsedQuestionPreview,
  createId,
  downloadEmptyQuestionTemplate,
  parseQuestionsFromFile,
} from '../utils/fileParsers';
import { ConfirmDialog } from './ConfirmDialog';

interface QuestionBankProps {
  questions: Question[];
  onSaveQuestion: (question: Question) => Promise<void>;
  onSaveQuestionsBatch: (questions: Question[]) => Promise<void>;
  onDeleteQuestion: (id: string) => Promise<void>;
  onClearAllQuestions: () => Promise<void>;
  isDarkBg?: boolean;
}

interface QuestionFormState {
  id?: string;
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
  mediaDataUrl: string;
}

const emptyForm = (): QuestionFormState => ({
  type: 'multiple_choice_4',
  prompt: '',
  options: ['', '', '', ''],
  correctAnswer: '',
  explanation: '',
  points: 10,
  topic: '',
  lesson: '',
  level: 'nhan_biet',
  mediaType: 'none',
  mediaDataUrl: '',
});

export const QuestionBank: React.FC<QuestionBankProps> = ({
  questions,
  onSaveQuestion,
  onSaveQuestionsBatch,
  onDeleteQuestion,
  onClearAllQuestions,
  isDarkBg = false,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterTopic, setFilterTopic] = useState('all');
  const [filterLevel, setFilterLevel] = useState<'all' | CognitiveLevel>('all');
  const [filterType, setFilterType] = useState<'all' | QuestionType>('all');

  const [showEditor, setShowEditor] = useState(false);
  const [form, setForm] = useState<QuestionFormState>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);

  const [previewItems, setPreviewItems] = useState<ParsedQuestionPreview[] | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({ open: false, title: '', message: '', onConfirm: () => {} });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);

  const topics = useMemo(() => {
    const set = new Set<string>();
    questions.forEach((q) => {
      if (q.topic.trim()) set.add(q.topic.trim());
    });
    return Array.from(set);
  }, [questions]);

  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      if (filterTopic !== 'all' && q.topic.trim() !== filterTopic) return false;
      if (filterLevel !== 'all' && q.level !== filterLevel) return false;
      if (filterType !== 'all' && q.type !== filterType) return false;
      if (searchTerm.trim()) {
        const kw = searchTerm.trim().toLowerCase();
        const matchPrompt = q.prompt.toLowerCase().includes(kw);
        const matchTopic = q.topic.toLowerCase().includes(kw);
        const matchLesson = q.lesson.toLowerCase().includes(kw);
        if (!matchPrompt && !matchTopic && !matchLesson) return false;
      }
      return true;
    });
  }, [questions, filterTopic, filterLevel, filterType, searchTerm]);

  const cardSurface = isDarkBg
    ? 'bg-slate-900/90 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const mutedText = isDarkBg ? 'text-slate-400' : 'text-slate-500';
  const inputClass = isDarkBg
    ? 'bg-slate-800 border-slate-700 text-slate-100 placeholder:text-slate-400'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400';

  const openCreateModal = () => {
    setForm(emptyForm());
    setFormError(null);
    setShowEditor(true);
  };

  const openEditModal = (q: Question) => {
    let opts = [...q.options];
    if (q.type === 'multiple_choice_4') {
      while (opts.length < 4) opts.push('');
      opts = opts.slice(0, 4);
    } else if (q.type === 'multiple_choice_2') {
      while (opts.length < 2) opts.push('');
      opts = opts.slice(0, 2);
    } else if (q.type === 'true_false') {
      opts = ['Đúng', 'Sai'];
    }
    setForm({
      id: q.id,
      type: q.type,
      prompt: q.prompt,
      options: opts,
      correctAnswer: q.correctAnswer,
      explanation: q.explanation,
      points: q.points,
      topic: q.topic,
      lesson: q.lesson,
      level: q.level,
      mediaType: q.mediaType,
      mediaDataUrl: q.mediaDataUrl ?? '',
    });
    setFormError(null);
    setShowEditor(true);
  };

  const handleTypeChange = (nextType: QuestionType) => {
    let nextOpts: string[] = [];
    let nextCorrect = form.correctAnswer;
    if (nextType === 'multiple_choice_4') {
      nextOpts = [form.options[0] ?? '', form.options[1] ?? '', form.options[2] ?? '', form.options[3] ?? ''];
    } else if (nextType === 'multiple_choice_2') {
      nextOpts = [form.options[0] ?? '', form.options[1] ?? ''];
    } else if (nextType === 'true_false') {
      nextOpts = ['Đúng', 'Sai'];
      if (nextCorrect !== 'Đúng' && nextCorrect !== 'Sai') nextCorrect = 'Đúng';
    }
    setForm((prev) => ({
      ...prev,
      type: nextType,
      options: nextOpts,
      correctAnswer: nextCorrect,
    }));
  };

  const handleMediaFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 15 * 1024 * 1024) {
      setFormError('Tệp đa phương tiện vượt quá giới hạn 15MB cho lưu trữ cục bộ.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      let detectedType: MediaType = 'image';
      if (file.type.startsWith('audio/')) detectedType = 'audio';
      else if (file.type.startsWith('video/')) detectedType = 'video';
      setForm((prev) => ({ ...prev, mediaType: detectedType, mediaDataUrl: result }));
    };
    reader.readAsDataURL(file);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const promptTrimmed = form.prompt.trim();
    if (!promptTrimmed) {
      setFormError('Vui lòng nhập nội dung câu hỏi.');
      return;
    }

    let cleanedOptions = form.options.map((o) => o.trim());
    if (form.type === 'multiple_choice_4') {
      if (cleanedOptions.some((o) => !o)) {
        setFormError('Vui lòng nhập đầy đủ cả 4 phương án A, B, C, D.');
        return;
      }
      if (!form.correctAnswer || !cleanedOptions.includes(form.correctAnswer)) {
        setFormError('Vui lòng chọn đáp án đúng trong các phương án A, B, C, D.');
        return;
      }
    } else if (form.type === 'multiple_choice_2') {
      cleanedOptions = cleanedOptions.slice(0, 2);
      if (cleanedOptions.some((o) => !o)) {
        setFormError('Vui lòng nhập đầy đủ cả 2 phương án A, B.');
        return;
      }
      if (!form.correctAnswer || !cleanedOptions.includes(form.correctAnswer)) {
        setFormError('Vui lòng chọn đáp án đúng.');
        return;
      }
    } else if (form.type === 'true_false') {
      cleanedOptions = ['Đúng', 'Sai'];
      if (form.correctAnswer !== 'Đúng' && form.correctAnswer !== 'Sai') {
        setFormError('Vui lòng chọn đáp án đúng là Đúng hoặc Sai.');
        return;
      }
    } else {
      cleanedOptions = [];
      if (form.type !== 'essay' && !form.correctAnswer.trim()) {
        setFormError('Vui lòng nhập đáp án đúng / gợi ý đáp án chuẩn.');
        return;
      }
    }

    const now = Date.now();
    const existing = form.id ? questions.find((q) => q.id === form.id) : undefined;
    const saved: Question = {
      id: form.id ?? createId('q'),
      type: form.type,
      prompt: promptTrimmed,
      options: cleanedOptions,
      correctAnswer: form.correctAnswer.trim(),
      explanation: form.explanation.trim(),
      points: Number(form.points) > 0 ? Number(form.points) : 10,
      topic: form.topic.trim(),
      lesson: form.lesson.trim(),
      level: form.level,
      mediaType: form.mediaDataUrl ? form.mediaType : 'none',
      mediaDataUrl: form.mediaDataUrl || undefined,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await onSaveQuestion(saved);
    setShowEditor(false);
  };

  const handleDuplicateQuestion = async (q: Question) => {
    const now = Date.now();
    const cloned: Question = {
      ...q,
      id: createId('q'),
      prompt: `${q.prompt} (Bản sao)`,
      createdAt: now,
      updatedAt: now,
    };
    await onSaveQuestion(cloned);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const result = await parseQuestionsFromFile(file);
      setImportErrors(result.errors);
      setPreviewItems(result.items);
      setImportSuccess(null);
    } catch (err) {
      setImportErrors([err instanceof Error ? err.message : 'Không thể đọc tệp câu hỏi.']);
      setPreviewItems([]);
    }
  };

  const handleConfirmPreviewImport = async () => {
    if (!previewItems) return;
    const validItems = previewItems.filter((item) => item.question.prompt.trim().length > 0);
    if (validItems.length === 0) {
      setPreviewItems(null);
      return;
    }

    const now = Date.now();
    const toSave: Question[] = validItems.map((item, idx) => ({
      ...item.question,
      id: createId('q'),
      createdAt: now + idx,
      updatedAt: now + idx,
    }));

    await onSaveQuestionsBatch(toSave);
    setImportSuccess(`Đã nhập thành công ${toSave.length} câu hỏi vào ngân hàng.`);
    setPreviewItems(null);
    setImportErrors([]);
  };

  const handleClearAll = () => {
    if (questions.length === 0) return;
    setConfirmState({
      open: true,
      title: 'Xóa toàn bộ ngân hàng câu hỏi?',
      message: `Thầy cô có chắc chắn muốn xóa toàn bộ ${questions.length} câu hỏi hiện có?`,
      onConfirm: async () => {
        await onClearAllQuestions();
        setConfirmState((prev) => ({ ...prev, open: false }));
      },
    });
  };

  const missingAnswerCount = previewItems
    ? previewItems.filter((p) => p.missingCorrectAnswer).length
    : 0;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6">
      <div className={`rounded-2xl border p-5 sm:p-6 ${cardSurface}`}>
        {/* Header toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200/70">
          <div>
            <h2 className="text-xl font-bold flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-blue-600" />
              <span>Ngân hàng câu hỏi</span>
            </h2>
            <p className={`text-sm mt-0.5 tabular-nums ${mutedText}`}>
              Tổng cộng: <strong className={isDarkBg ? 'text-white' : 'text-slate-900'}>{questions.length}</strong> câu hỏi
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={downloadEmptyQuestionTemplate}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isDarkBg
                  ? 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100'
                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              <Download className="h-4 w-4 text-slate-500" />
              <span>Tải mẫu Excel trống</span>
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
              <FileUp className="h-4 w-4 text-emerald-600" />
              <span>Nhập Word / Excel / CSV / JSON</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx,.xlsx,.xls,.csv,.json"
              onChange={handleImportFile}
              className="hidden"
            />

            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm câu hỏi</span>
            </button>

            {questions.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                <span>Xóa tất cả</span>
              </button>
            )}
          </div>
        </div>

        {importSuccess && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {importSuccess}
            </span>
            <button type="button" onClick={() => setImportSuccess(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Filter bar */}
        {questions.length > 0 && (
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm nội dung, chủ đề, bài học..."
                className={`w-full rounded-xl border pl-10 pr-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${inputClass}`}
              />
            </div>

            <select
              value={filterTopic}
              onChange={(e) => setFilterTopic(e.target.value)}
              className={`rounded-xl border px-3.5 py-2 text-sm ${inputClass}`}
            >
              <option value="all">Tất cả chủ đề</option>
              {topics.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <select
              value={filterLevel}
              onChange={(e) => setFilterLevel(e.target.value as 'all' | CognitiveLevel)}
              className={`rounded-xl border px-3.5 py-2 text-sm ${inputClass}`}
            >
              <option value="all">Tất cả mức độ</option>
              {Object.entries(COGNITIVE_LEVEL_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>

            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as 'all' | QuestionType)}
              className={`rounded-xl border px-3.5 py-2 text-sm ${inputClass}`}
            >
              <option value="all">Tất cả dạng câu hỏi</option>
              {Object.entries(QUESTION_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Question list or empty state */}
        {questions.length === 0 ? (
          <div className={`mt-6 rounded-xl border border-dashed p-12 text-center ${isDarkBg ? 'border-slate-700' : 'border-slate-300'}`}>
            <BookOpen className="h-12 w-12 mx-auto text-slate-400" />
            <h3 className="mt-4 text-lg font-semibold">Ngân hàng câu hỏi đang trống</h3>
            <p className={`mt-2 text-sm max-w-lg mx-auto ${mutedText}`}>
              Hãy nhấn "Thêm câu hỏi" để soạn trực tiếp hoặc nhập hàng loạt từ tệp Word (.docx), Excel (.xlsx, .xls), CSV hoặc JSON.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Soạn câu hỏi đầu tiên</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`inline-flex items-center gap-2 rounded-xl border px-5 py-2.5 text-sm font-medium cursor-pointer ${
                  isDarkBg
                    ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <FileUp className="h-4 w-4 text-emerald-600" />
                <span>Nhập từ tệp</span>
              </button>
            </div>
          </div>
        ) : filteredQuestions.length === 0 ? (
          <div className="mt-8 py-12 text-center">
            <p className={`text-sm ${mutedText}`}>Không tìm thấy câu hỏi nào khớp với bộ lọc hiện tại.</p>
          </div>
        ) : (
          <div className="mt-5 divide-y divide-slate-200/70">
            {filteredQuestions.map((q, idx) => (
              <div key={q.id} className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className={`flex flex-wrap items-center gap-2 text-xs ${mutedText}`}>
                    <span className="font-semibold text-blue-600 tabular-nums">Câu {idx + 1}</span>
                    <span aria-hidden="true">·</span>
                    <span>{QUESTION_TYPE_LABELS[q.type]}</span>
                    <span aria-hidden="true">·</span>
                    <span>{COGNITIVE_LEVEL_LABELS[q.level]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums font-medium">{q.points} điểm</span>
                    {q.topic && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Chủ đề: {q.topic}</span>
                      </>
                    )}
                    {q.lesson && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Bài: {q.lesson}</span>
                      </>
                    )}
                    {q.mediaType !== 'none' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                          {q.mediaType === 'image' && <ImageIcon className="h-3.5 w-3.5" />}
                          {q.mediaType === 'audio' && <Music className="h-3.5 w-3.5" />}
                          {q.mediaType === 'video' && <Video className="h-3.5 w-3.5" />}
                          <span>Đính kèm đa phương tiện</span>
                        </span>
                      </>
                    )}
                  </div>

                  <p className="mt-1.5 text-base font-medium leading-snug">{q.prompt}</p>

                  {q.options.length > 0 && (
                    <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-sm">
                      {q.options.map((opt, oIdx) => {
                        const letter = ['A', 'B', 'C', 'D'][oIdx] ?? String(oIdx + 1);
                        const isCorrect = opt === q.correctAnswer;
                        return (
                          <div
                            key={oIdx}
                            className={`rounded-lg px-3 py-1.5 border ${
                              isCorrect
                                ? isDarkBg
                                  ? 'border-emerald-500/60 bg-emerald-950/40 text-emerald-300 font-medium'
                                  : 'border-emerald-300 bg-emerald-50 text-emerald-900 font-medium'
                                : isDarkBg
                                  ? 'border-slate-800 bg-slate-800/40 text-slate-300'
                                  : 'border-slate-200 bg-slate-50 text-slate-700'
                            }`}
                          >
                            {q.type === 'true_false' ? opt : `${letter}. ${opt}`}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {q.options.length === 0 && (
                    <p className="mt-2 text-sm text-emerald-600 font-medium">
                      Đáp án chuẩn: {q.correctAnswer || '(Câu hỏi tự luận mở)'}
                    </p>
                  )}

                  {q.explanation && (
                    <p className={`mt-1.5 text-xs ${mutedText}`}>
                      Giải thích: {q.explanation}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditModal(q)}
                    className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                    title="Chỉnh sửa câu hỏi"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicateQuestion(q)}
                    className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                    title="Nhân bản câu hỏi"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteQuestion(q.id)}
                    className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors"
                    title="Xóa câu hỏi"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add / Edit Question Modal */}
      {showEditor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-2xl bg-white border border-slate-200 shadow-xl p-6 text-slate-900 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h3 className="text-lg font-bold">
                {form.id ? 'Chỉnh sửa câu hỏi' : 'Thêm câu hỏi mới'}
              </h3>
              <button
                type="button"
                onClick={() => setShowEditor(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Dạng câu hỏi
                  </label>
                  <select
                    value={form.type}
                    onChange={(e) => handleTypeChange(e.target.value as QuestionType)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {Object.entries(QUESTION_TYPE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Mức độ nhận thức
                  </label>
                  <select
                    value={form.level}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, level: e.target.value as CognitiveLevel }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {Object.entries(COGNITIVE_LEVEL_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Nội dung câu hỏi <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={3}
                  value={form.prompt}
                  onChange={(e) => setForm((prev) => ({ ...prev, prompt: e.target.value }))}
                  placeholder="Nhập câu hỏi tại đây..."
                  className="w-full rounded-xl border border-slate-300 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Options for Multiple Choice / True False */}
              {(form.type === 'multiple_choice_4' || form.type === 'multiple_choice_2') && (
                <div className="space-y-2.5">
                  <label className="block text-sm font-medium text-slate-700">
                    Các lựa chọn và đánh dấu đáp án đúng
                  </label>
                  {form.options.map((opt, idx) => {
                    const letter = ['A', 'B', 'C', 'D'][idx];
                    const isSelected = Boolean(opt.trim()) && form.correctAnswer === opt;
                    return (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="correct_option"
                          checked={isSelected}
                          onChange={() => setForm((prev) => ({ ...prev, correctAnswer: opt }))}
                          title={`Chọn ${letter} là đáp án đúng`}
                          className="h-4 w-4 text-blue-600 cursor-pointer"
                        />
                        <span className="w-6 text-sm font-semibold text-slate-600">{letter}.</span>
                        <input
                          type="text"
                          value={opt}
                          onChange={(e) => {
                            const val = e.target.value;
                            setForm((prev) => {
                              const nextOpts = [...prev.options];
                              const wasCorrect = prev.correctAnswer === nextOpts[idx];
                              nextOpts[idx] = val;
                              return {
                                ...prev,
                                options: nextOpts,
                                correctAnswer: wasCorrect ? val : prev.correctAnswer,
                              };
                            });
                          }}
                          placeholder={`Nhập phương án ${letter}...`}
                          className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {form.type === 'true_false' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Đáp án đúng
                  </label>
                  <div className="flex gap-4">
                    {['Đúng', 'Sai'].map((val) => (
                      <label key={val} className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="tf_correct"
                          checked={form.correctAnswer === val}
                          onChange={() => setForm((prev) => ({ ...prev, correctAnswer: val }))}
                          className="h-4 w-4 text-blue-600"
                        />
                        <span className="text-sm font-medium">{val}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {(form.type === 'fill_blank' ||
                form.type === 'short_answer' ||
                form.type === 'essay') && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    {form.type === 'essay'
                      ? 'Ý chính / Gợi ý chấm điểm (không bắt buộc)'
                      : 'Đáp án đúng *'}
                  </label>
                  <input
                    type="text"
                    value={form.correctAnswer}
                    onChange={(e) => setForm((prev) => ({ ...prev, correctAnswer: e.target.value }))}
                    placeholder="Nhập đáp án đúng..."
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
              )}

              {/* Multimedia attachment */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-700">
                    Hình ảnh / Âm thanh / Video đính kèm (tùy chọn)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => mediaInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <FileUp className="h-3.5 w-3.5" />
                      <span>Tải tệp từ máy</span>
                    </button>
                    {form.mediaDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({ ...prev, mediaType: 'none', mediaDataUrl: '' }))
                        }
                        className="text-xs text-rose-600 hover:underline"
                      >
                        Gỡ tệp
                      </button>
                    )}
                    <input
                      ref={mediaInputRef}
                      type="file"
                      accept="image/*,audio/*,video/*"
                      onChange={handleMediaFile}
                      className="hidden"
                    />
                  </div>
                </div>

                {form.mediaDataUrl && (
                  <div className="mt-3">
                    {form.mediaType === 'image' && (
                      <img
                        src={form.mediaDataUrl}
                        alt="Hình minh họa câu hỏi"
                        referrerPolicy="no-referrer"
                        className="max-h-40 rounded-lg border border-slate-200 object-contain"
                      />
                    )}
                    {form.mediaType === 'audio' && (
                      <audio controls src={form.mediaDataUrl} className="w-full" />
                    )}
                    {form.mediaType === 'video' && (
                      <video controls src={form.mediaDataUrl} className="max-h-44 rounded-lg w-full" />
                    )}
                  </div>
                )}
              </div>

              {/* Metadata: Topic, Lesson, Points, Explanation */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Chủ đề</label>
                  <input
                    type="text"
                    value={form.topic}
                    onChange={(e) => setForm((prev) => ({ ...prev, topic: e.target.value }))}
                    placeholder="Ví dụ: Hình học"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Bài học</label>
                  <input
                    type="text"
                    value={form.lesson}
                    onChange={(e) => setForm((prev) => ({ ...prev, lesson: e.target.value }))}
                    placeholder="Ví dụ: Bài 3"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Điểm câu hỏi</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={form.points}
                    onChange={(e) => setForm((prev) => ({ ...prev, points: Number(e.target.value) }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Giải thích / Hướng dẫn trả lời
                </label>
                <textarea
                  rows={2}
                  value={form.explanation}
                  onChange={(e) => setForm((prev) => ({ ...prev, explanation: e.target.value }))}
                  placeholder="Hiển thị cho học sinh sau khi đánh giá..."
                  className="w-full rounded-xl border border-slate-300 p-3 text-sm"
                />
              </div>

              {formError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
                  {formError}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowEditor(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer"
                >
                  {form.id ? 'Lưu thay đổi' : 'Thêm câu hỏi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import Preview Modal */}
      {previewItems !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-4xl rounded-2xl bg-white border border-slate-200 shadow-xl p-6 text-slate-900 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div>
                <h3 className="text-lg font-bold">Xem trước dữ liệu câu hỏi trước khi nhập</h3>
                <p className="text-sm text-slate-500 mt-0.5 tabular-nums">
                  Tìm thấy {previewItems.length} câu hỏi
                  {missingAnswerCount > 0 && (
                    <span className="text-amber-600 font-medium">
                      {' '}
                      · Có {missingAnswerCount} câu chưa xác định đáp án đúng
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItems(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {importErrors.length > 0 && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 space-y-1">
                {importErrors.map((err, i) => (
                  <div key={i}>{err}</div>
                ))}
              </div>
            )}

            <div className="mt-4 flex-1 overflow-y-auto divide-y divide-slate-200 border rounded-xl border-slate-200">
              {previewItems.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Không có câu hỏi hợp lệ nào được trích xuất từ tệp.
                </div>
              ) : (
                previewItems.map((item, idx) => (
                  <div key={item.tempId} className="p-4 flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-blue-600">#{idx + 1}</span>
                        <span>·</span>
                        <span>{QUESTION_TYPE_LABELS[item.question.type]}</span>
                        <span>·</span>
                        <span>{COGNITIVE_LEVEL_LABELS[item.question.level]}</span>
                        {item.warnings.length > 0 && (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            {item.warnings.join(' ')}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm font-medium text-slate-900">
                        {item.question.prompt || '(Thiếu nội dung câu hỏi)'}
                      </p>
                      {item.question.correctAnswer ? (
                        <p className="mt-1 text-xs text-emerald-700 font-medium">
                          Đáp án đúng: {item.question.correctAnswer}
                        </p>
                      ) : (
                        <p className="mt-1 text-xs text-amber-700 font-medium">
                          Chưa có đáp án đúng
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewItems((prev) =>
                          prev ? prev.filter((p) => p.tempId !== item.tempId) : null,
                        )
                      }
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                      title="Loại bỏ câu này"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPreviewItems(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={previewItems.length === 0}
                onClick={handleConfirmPreviewImport}
                className="px-5 py-2 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
              >
                Xác nhận nhập {previewItems.length} câu hỏi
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
