import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { CognitiveLevel, Question, QuestionType } from '../types';

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export interface StudentParseResult {
  names: string[];
  duplicates: string[];
  emptyLinesRemoved: number;
}

export function parseStudentText(rawText: string): StudentParseResult {
  const lines = rawText.split(/\r?\n/);
  const names: string[] = [];
  let emptyLinesRemoved = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      emptyLinesRemoved++;
      continue;
    }
    names.push(trimmed);
  }

  const seen = new Map<string, number>();
  const duplicatesSet = new Set<string>();
  for (const name of names) {
    const key = name.toLocaleLowerCase('vi');
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    if (count > 1) {
      duplicatesSet.add(name);
    }
  }

  return {
    names,
    duplicates: Array.from(duplicatesSet),
    emptyLinesRemoved,
  };
}

export async function parseStudentsFromFile(file: File): Promise<StudentParseResult> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const buffer = await file.arrayBuffer();

  if (ext === 'docx') {
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    return parseStudentText(result.value);
  }

  if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
    const workbook = XLSX.read(buffer, { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return { names: [], duplicates: [], emptyLinesRemoved: 0 };
    }
    const sheet = workbook.Sheets[firstSheetName];
    const rows = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(sheet, {
      header: 1,
      defval: '',
    });

    if (rows.length === 0) {
      return { names: [], duplicates: [], emptyLinesRemoved: 0 };
    }

    // Detect likely name column from header row if present
    let nameColIndex = 0;
    let startRow = 0;
    const firstRow = rows[0].map((c) => String(c ?? '').trim().toLowerCase());
    const headerKeywords = ['họ và tên', 'họ tên', 'tên học sinh', 'học sinh', 'tên', 'name', 'student'];
    const foundCol = firstRow.findIndex((cell) =>
      headerKeywords.some((kw) => cell === kw || cell.includes(kw)),
    );

    if (foundCol !== -1) {
      nameColIndex = foundCol;
      startRow = 1;
    } else if (
      firstRow.length > 1 &&
      ['stt', 'tt', 'no', 'số thứ tự', '#'].includes(firstRow[0])
    ) {
      nameColIndex = 1;
      startRow = 1;
    }

    const lines: string[] = [];
    for (let i = startRow; i < rows.length; i++) {
      const row = rows[i];
      if (!row) continue;
      const candidate = String(row[nameColIndex] ?? '').trim();
      if (candidate) {
        lines.push(candidate);
      } else if (nameColIndex !== 0) {
        const fallback = row.map((c) => String(c ?? '').trim()).find(Boolean);
        if (fallback) lines.push(fallback);
      }
    }

    return parseStudentText(lines.join('\n'));
  }

  if (ext === 'txt') {
    const text = new TextDecoder('utf-8').decode(buffer);
    return parseStudentText(text);
  }

  throw new Error('Định dạng tệp không được hỗ trợ. Vui lòng chọn .docx, .xlsx, .xls, .csv hoặc .txt.');
}

export interface ParsedQuestionPreview {
  tempId: string;
  question: Omit<Question, 'id' | 'createdAt' | 'updatedAt'>;
  warnings: string[];
  missingCorrectAnswer: boolean;
}

export interface QuestionParseResult {
  items: ParsedQuestionPreview[];
  errors: string[];
}

function normalizeLevel(raw: string): CognitiveLevel {
  const v = raw.trim().toLowerCase();
  if (v.includes('vận dụng cao') || v.includes('van_dung_cao') || v === 'vdc') return 'van_dung_cao';
  if (v.includes('vận dụng') || v.includes('van_dung') || v === 'vd') return 'van_dung';
  if (v.includes('thông hiểu') || v.includes('thong_hieu') || v === 'th') return 'thong_hieu';
  return 'nhan_biet';
}

function normalizeQuestionType(raw: string, optionsCount: number): QuestionType {
  const v = raw.trim().toLowerCase();
  if (v.includes('đúng/sai') || v.includes('đúng sai') || v.includes('true_false') || v === 'ds') {
    return 'true_false';
  }
  if (v.includes('2 lựa chọn') || v.includes('multiple_choice_2') || v === 'mc2') {
    return 'multiple_choice_2';
  }
  if (v.includes('điền từ') || v.includes('fill_blank') || v.includes('chỗ trống')) {
    return 'fill_blank';
  }
  if (v.includes('trả lời ngắn') || v.includes('short_answer')) {
    return 'short_answer';
  }
  if (v.includes('tự luận') || v.includes('essay')) {
    return 'essay';
  }
  if (optionsCount === 2) return 'multiple_choice_2';
  if (optionsCount >= 3) return 'multiple_choice_4';
  return 'short_answer';
}

function resolveCorrectAnswer(
  rawCorrect: string,
  type: QuestionType,
  options: string[],
): string {
  const trimmed = rawCorrect.trim();
  if (!trimmed) return '';

  if (type === 'true_false') {
    const low = trimmed.toLowerCase();
    if (low === 'đ' || low === 'đúng' || low === 'true' || low === 'a') return 'Đúng';
    if (low === 's' || low === 'sai' || low === 'false' || low === 'b') return 'Sai';
  }

  if (type === 'multiple_choice_4' || type === 'multiple_choice_2') {
    const upper = trimmed.toUpperCase();
    const letterIdx = ['A', 'B', 'C', 'D'].indexOf(upper);
    if (letterIdx !== -1 && options[letterIdx]) {
      return options[letterIdx];
    }
    const matchedOpt = options.find((o) => o.toLowerCase() === trimmed.toLowerCase());
    if (matchedOpt) return matchedOpt;
  }

  return trimmed;
}

function buildPreviewItem(
  raw: {
    prompt: string;
    typeRaw?: string;
    options?: string[];
    correctRaw?: string;
    explanation?: string;
    points?: number;
    topic?: string;
    lesson?: string;
    levelRaw?: string;
  },
  index: number,
): ParsedQuestionPreview {
  const warnings: string[] = [];
  const prompt = raw.prompt.trim();
  if (!prompt) {
    warnings.push(`Dòng/Câu ${index + 1}: Thiếu nội dung câu hỏi.`);
  }

  const cleanedOptions = (raw.options ?? []).map((o) => o.trim()).filter(Boolean);
  const type = normalizeQuestionType(raw.typeRaw ?? '', cleanedOptions.length);

  let finalOptions = cleanedOptions;
  if (type === 'true_false') {
    finalOptions = ['Đúng', 'Sai'];
  } else if (type === 'multiple_choice_4') {
    while (finalOptions.length < 4) {
      finalOptions.push('');
    }
    finalOptions = finalOptions.slice(0, 4);
  } else if (type === 'multiple_choice_2') {
    while (finalOptions.length < 2) {
      finalOptions.push('');
    }
    finalOptions = finalOptions.slice(0, 2);
  } else {
    finalOptions = [];
  }

  const correctAnswer = resolveCorrectAnswer(raw.correctRaw ?? '', type, finalOptions);
  const missingCorrectAnswer = type !== 'essay' && !correctAnswer;
  if (missingCorrectAnswer) {
    warnings.push('Chưa có đáp án đúng.');
  }

  if (
    (type === 'multiple_choice_4' && finalOptions.filter(Boolean).length < 4) ||
    (type === 'multiple_choice_2' && finalOptions.filter(Boolean).length < 2)
  ) {
    warnings.push('Thiếu phương án lựa chọn.');
  }

  const points = Number.isFinite(raw.points) && (raw.points ?? 0) > 0 ? Number(raw.points) : 10;

  return {
    tempId: createId('preview'),
    question: {
      type,
      prompt,
      options: finalOptions,
      correctAnswer,
      explanation: (raw.explanation ?? '').trim(),
      points,
      topic: (raw.topic ?? '').trim(),
      lesson: (raw.lesson ?? '').trim(),
      level: normalizeLevel(raw.levelRaw ?? ''),
      mediaType: 'none',
    },
    warnings,
    missingCorrectAnswer,
  };
}

function parseDocxQuestionsText(text: string): QuestionParseResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items: ParsedQuestionPreview[] = [];
  const errors: string[] = [];

  const questionStartRe = /^(?:Câu\s*\d+\s*[:.)-]|\d+\s*[.):-])\s*(.+)$/i;
  const optionRe = /^([A-Da-d])\s*[.):-]\s*(.+)$/;
  const answerRe = /^(?:Đáp án(?:\s*đúng)?|Answer)\s*[:\-]\s*(.+)$/i;
  const explainRe = /^(?:Giải thích|Hướng dẫn|Explanation)\s*[:\-]\s*(.+)$/i;
  const topicRe = /^(?:Chủ đề|Topic)\s*[:\-]\s*(.+)$/i;
  const lessonRe = /^(?:Bài học|Lesson)\s*[:\-]\s*(.+)$/i;
  const levelRe = /^(?:Mức độ|Level)\s*[:\-]\s*(.+)$/i;
  const pointsRe = /^(?:Điểm|Points)\s*[:\-]\s*(\d+(?:\.\d+)?)/i;
  const typeRe = /^(?:Loại(?:\s*câu hỏi)?|Type)\s*[:\-]\s*(.+)$/i;

  let current: {
    prompt: string;
    typeRaw: string;
    options: string[];
    correctRaw: string;
    explanation: string;
    points: number;
    topic: string;
    lesson: string;
    levelRaw: string;
  } | null = null;

  const flush = () => {
    if (!current) return;
    items.push(buildPreviewItem(current, items.length));
    current = null;
  };

  for (const line of lines) {
    const qMatch = line.match(questionStartRe);
    if (qMatch) {
      flush();
      current = {
        prompt: qMatch[1].trim(),
        typeRaw: '',
        options: [],
        correctRaw: '',
        explanation: '',
        points: 10,
        topic: '',
        lesson: '',
        levelRaw: '',
      };
      continue;
    }

    if (!current) {
      continue;
    }

    const optMatch = line.match(optionRe);
    if (optMatch) {
      const idx = ['A', 'B', 'C', 'D'].indexOf(optMatch[1].toUpperCase());
      if (idx !== -1) {
        current.options[idx] = optMatch[2].trim();
        continue;
      }
    }

    const ansMatch = line.match(answerRe);
    if (ansMatch) {
      current.correctRaw = ansMatch[1].trim();
      continue;
    }

    const expMatch = line.match(explainRe);
    if (expMatch) {
      current.explanation = expMatch[1].trim();
      continue;
    }

    const topMatch = line.match(topicRe);
    if (topMatch) {
      current.topic = topMatch[1].trim();
      continue;
    }

    const lesMatch = line.match(lessonRe);
    if (lesMatch) {
      current.lesson = lesMatch[1].trim();
      continue;
    }

    const lvlMatch = line.match(levelRe);
    if (lvlMatch) {
      current.levelRaw = lvlMatch[1].trim();
      continue;
    }

    const ptsMatch = line.match(pointsRe);
    if (ptsMatch) {
      current.points = Number(ptsMatch[1]) || 10;
      continue;
    }

    const typMatch = line.match(typeRe);
    if (typMatch) {
      current.typeRaw = typMatch[1].trim();
      continue;
    }

    // Continuation of question prompt if options haven't started yet
    if (current.options.length === 0 && !current.correctRaw) {
      current.prompt += ` ${line}`;
    }
  }

  flush();

  if (items.length === 0) {
    errors.push(
      'Không tìm thấy câu hỏi nào theo định dạng chuẩn (ví dụ bắt đầu mỗi câu bằng "Câu 1: ...", các đáp án "A. ...", "Đáp án: ...").',
    );
  }

  return { items, errors };
}

export async function parseQuestionsFromFile(file: File): Promise<QuestionParseResult> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const buffer = await file.arrayBuffer();

  if (ext === 'docx') {
    const res = await mammoth.extractRawText({ arrayBuffer: buffer });
    return parseDocxQuestionsText(res.value);
  }

  if (ext === 'json') {
    const text = new TextDecoder('utf-8').decode(buffer);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { items: [], errors: ['Tệp JSON không hợp lệ, không thể phân tích cú pháp.'] };
    }
    const arr = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { questions?: unknown[] }).questions)
        ? (parsed as { questions: unknown[] }).questions
        : null;

    if (!arr) {
      return { items: [], errors: ['Tệp JSON phải là một mảng câu hỏi hoặc chứa trường "questions".'] };
    }

    const items: ParsedQuestionPreview[] = arr.map((rawItem, idx) => {
      const obj = (rawItem ?? {}) as Record<string, unknown>;
      const opts = Array.isArray(obj.options)
        ? obj.options.map((o) => String(o ?? ''))
        : [
            String(obj.A ?? obj.a ?? ''),
            String(obj.B ?? obj.b ?? ''),
            String(obj.C ?? obj.c ?? ''),
            String(obj.D ?? obj.d ?? ''),
          ].filter(Boolean);

      return buildPreviewItem(
        {
          prompt: String(obj.prompt ?? obj.question ?? obj['Câu hỏi'] ?? ''),
          typeRaw: String(obj.type ?? obj['Loại'] ?? ''),
          options: opts,
          correctRaw: String(obj.correctAnswer ?? obj.answer ?? obj['Đáp án đúng'] ?? ''),
          explanation: String(obj.explanation ?? obj['Giải thích'] ?? ''),
          points: Number(obj.points ?? obj['Điểm'] ?? 10),
          topic: String(obj.topic ?? obj['Chủ đề'] ?? ''),
          lesson: String(obj.lesson ?? obj['Bài học'] ?? ''),
          levelRaw: String(obj.level ?? obj['Mức độ'] ?? ''),
        },
        idx,
      );
    });

    return {
      items,
      errors: items.length === 0 ? ['Tệp JSON không chứa câu hỏi nào.'] : [],
    };
  }

  if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
    const workbook = XLSX.read(buffer, { type: 'array' });
    const firstSheet = workbook.SheetNames[0];
    if (!firstSheet) {
      return { items: [], errors: ['Tệp bảng tính trống.'] };
    }
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[firstSheet], {
      defval: '',
    });

    if (rows.length === 0) {
      return { items: [], errors: ['Không có dòng dữ liệu nào trong bảng tính.'] };
    }

    const pickField = (row: Record<string, unknown>, candidates: string[]): string => {
      for (const key of Object.keys(row)) {
        const normalizedKey = key.trim().toLowerCase();
        if (candidates.some((c) => normalizedKey === c || normalizedKey.includes(c))) {
          return String(row[key] ?? '').trim();
        }
      }
      return '';
    };

    const items: ParsedQuestionPreview[] = rows.map((row, idx) => {
      const prompt = pickField(row, ['câu hỏi', 'nội dung', 'question', 'prompt']);
      const typeRaw = pickField(row, ['loại', 'dạng', 'type']);
      const optA = pickField(row, ['đáp án a', 'lựa chọn a', 'option a', 'a']);
      const optB = pickField(row, ['đáp án b', 'lựa chọn b', 'option b', 'b']);
      const optC = pickField(row, ['đáp án c', 'lựa chọn c', 'option c', 'c']);
      const optD = pickField(row, ['đáp án d', 'lựa chọn d', 'option d', 'd']);
      const correctRaw = pickField(row, ['đáp án đúng', 'đáp án', 'correct', 'answer']);
      const explanation = pickField(row, ['giải thích', 'hướng dẫn', 'explanation']);
      const pointsStr = pickField(row, ['điểm', 'points', 'score']);
      const topic = pickField(row, ['chủ đề', 'topic']);
      const lesson = pickField(row, ['bài học', 'bài', 'lesson']);
      const levelRaw = pickField(row, ['mức độ', 'nhận thức', 'level']);

      return buildPreviewItem(
        {
          prompt,
          typeRaw,
          options: [optA, optB, optC, optD].filter(Boolean),
          correctRaw,
          explanation,
          points: Number(pointsStr) || 10,
          topic,
          lesson,
          levelRaw,
        },
        idx,
      );
    });

    return { items, errors: [] };
  }

  throw new Error('Định dạng tệp không được hỗ trợ. Hỗ trợ: .docx, .xlsx, .xls, .csv, .json.');
}

export function downloadEmptyQuestionTemplate() {
  const wb = XLSX.utils.book_new();
  const headers = [
    [
      'Câu hỏi',
      'Loại câu hỏi',
      'Đáp án A',
      'Đáp án B',
      'Đáp án C',
      'Đáp án D',
      'Đáp án đúng',
      'Giải thích',
      'Điểm',
      'Chủ đề',
      'Bài học',
      'Mức độ',
    ],
  ];
  const ws = XLSX.utils.aoa_to_sheet(headers);
  XLSX.utils.book_append_sheet(wb, ws, 'NganHangCauHoi');
  XLSX.writeFile(wb, 'Mau_nhap_ngan_hang_cau_hoi_trong.xlsx');
}
