import { Question } from '../types';

const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

function readTwoDigits(n: number, full: boolean): string {
  const tens = Math.floor(n / 10);
  const ones = n % 10;

  if (tens === 0) {
    return full ? `lẻ ${DIGITS[ones]}` : DIGITS[ones];
  }
  if (tens === 1) {
    if (ones === 0) return 'mười';
    if (ones === 5) return 'mười lăm';
    return `mười ${DIGITS[ones]}`;
  }

  let onesWord = '';
  if (ones === 1) onesWord = 'mốt';
  else if (ones === 4) onesWord = 'tư';
  else if (ones === 5) onesWord = 'lăm';
  else if (ones > 0) onesWord = DIGITS[ones];

  return onesWord ? `${DIGITS[tens]} mươi ${onesWord}` : `${DIGITS[tens]} mươi`;
}

function readThreeDigits(n: number, needZeroHundreds: boolean): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;

  if (hundreds === 0 && !needZeroHundreds) {
    return readTwoDigits(rest, false);
  }

  const hundredPart = `${DIGITS[hundreds]} trăm`;
  if (rest === 0) return hundredPart;
  if (rest < 10) return `${hundredPart} linh ${DIGITS[rest]}`;
  return `${hundredPart} ${readTwoDigits(rest, false)}`;
}

export function numberToVietnameseWords(numStr: string): string {
  const cleaned = numStr.trim();
  if (!/^\d+$/.test(cleaned)) return numStr;

  if (cleaned.length > 1 && cleaned.startsWith('0')) {
    return cleaned
      .split('')
      .map((d) => DIGITS[Number(d)])
      .join(' ');
  }

  const n = Number(cleaned);
  if (!Number.isSafeInteger(n) || n > 999_999_999_999) {
    return cleaned
      .split('')
      .map((d) => DIGITS[Number(d)])
      .join(' ');
  }

  if (n === 0) return 'không';

  const units = ['', 'nghìn', 'triệu', 'tỷ'];
  const groups: number[] = [];
  let temp = n;
  while (temp > 0) {
    groups.push(temp % 1000);
    temp = Math.floor(temp / 1000);
  }

  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g === 0) continue;
    const needZeroHundreds = i < groups.length - 1;
    const text = readThreeDigits(g, needZeroHundreds);
    parts.push(units[i] ? `${text} ${units[i]}` : text);
  }

  return parts.join(' ').trim();
}

function readDecimalToVietnamese(intPart: string, fracPart: string): string {
  const left = numberToVietnameseWords(intPart);
  const right =
    fracPart.length <= 2 && !fracPart.startsWith('0')
      ? numberToVietnameseWords(fracPart)
      : fracPart
          .split('')
          .map((d) => DIGITS[Number(d)])
          .join(' ');
  return `${left} phẩy ${right}`;
}

export function convertMathToVietnamese(raw: string): string {
  if (!raw) return '';
  let text = raw.trim();

  // Normalize unicode math symbols first
  text = text
    .replace(/[−–—]/g, '-')
    .replace(/[×✕]/g, '×')
    .replace(/[÷]/g, '÷')
    .replace(/√\s*(\d+)/g, (_, num) => `căn bậc hai của ${numberToVietnameseWords(num)}`)
    .replace(/√/g, 'căn bậc hai của ');

  // Replace `= ?` or `= ...` at end/clause with natural Vietnamese question phrasing
  text = text.replace(/=\s*(\?|\.{3,}|_+)/g, ' bằng bao nhiêu');

  // Exponents like 3² or 3^2
  text = text
    .replace(/(\d+)\s*²/g, (_, a) => `${numberToVietnameseWords(a)} bình phương`)
    .replace(/(\d+)\s*³/g, (_, a) => `${numberToVietnameseWords(a)} lập phương`)
    .replace(/(\d+)\s*\^\s*(\d+)/g, (_, a, b) => `${numberToVietnameseWords(a)} mũ ${numberToVietnameseWords(b)}`);

  // Parentheses only when used in math expressions (next to digits or operators)
  text = text.replace(/\(\s*([0-9+\-×*/÷:=<>.,\s]+)\s*\)/g, ' mở ngoặc $1 đóng ngoặc ');

  // Percentages
  text = text.replace(/(\d+(?:[.,]\d+)?)\s*%/g, (_, num) => `${num} phần trăm`);

  // Multi-char comparisons
  text = text
    .replace(/!=/g, ' khác ')
    .replace(/≠/g, ' khác ')
    .replace(/<=/g, ' nhỏ hơn hoặc bằng ')
    .replace(/≤/g, ' nhỏ hơn hoặc bằng ')
    .replace(/>=/g, ' lớn hơn hoặc bằng ')
    .replace(/≥/g, ' lớn hơn hoặc bằng ');

  // Fractions / division (when between digits or closing/opening math words)
  text = text.replace(/(?<=\d|\)|phương|ba|hai)\s*[:÷/]\s*(?=\d|\(|-)/g, ' chia ');

  // Multiplication: ×, *, or lowercase x strictly between digits / parentheses
  text = text.replace(/(?<=\d|\))\s*[×*]\s*(?=\d|\(|-)/g, ' nhân ');
  text = text.replace(/(?<=\d)\s*[xX]\s*(?=\d|\()/g, ' nhân ');

  // Addition
  text = text.replace(/\s*\+\s*/g, ' cộng ');

  // Subtraction between numbers/terms vs negative sign before a standalone number
  text = text.replace(/(?<=\d|\)|ngoặc|phương|trăm)\s*-\s*(?=\d|\()/g, ' trừ ');
  text = text.replace(/(^|[(=,]\s*|bằng\s+|cộng\s+|nhân\s+|chia\s+|trừ\s+)-\s*(\d+)/g, '$1âm $2');

  // Single-char comparisons & equals
  text = text
    .replace(/\s*=\s*/g, ' bằng ')
    .replace(/\s*<\s*/g, ' nhỏ hơn ')
    .replace(/\s*>\s*/g, ' lớn hơn ');

  // Decimal numbers like 2,5 or 3.14 (when not thousands separator)
  text = text.replace(/\b(\d+)[.,](\d+)\b/g, (match, left, right) => {
    // Preserve obvious thousands separator like 1.000 or 10.000 if 3 digits after dot and left <= 999
    if (match.includes('.') && right.length === 3 && left.length <= 3 && Number(left) >= 1) {
      return numberToVietnameseWords(`${left}${right}`);
    }
    return readDecimalToVietnamese(left, right);
  });

  // Remaining standalone integers
  text = text.replace(/\b\d+\b/g, (digits) => numberToVietnameseWords(digits));

  return text.replace(/\s+/g, ' ').trim();
}

export interface SpeechSegment {
  text: string;
  pauseAfterMs?: number;
  slow?: boolean;
}

export interface SpeechPlan {
  aiText: string;
  aiStyle: string;
  fallbackSegments: SpeechSegment[];
}

export function buildQuestionSpeechPlan(
  q: Question,
  studentName?: string,
  includeOptions = true,
): SpeechPlan {
  const promptSpoken = convertMathToVietnamese(q.prompt);
  const introText = studentName
    ? `Câu hỏi dành cho bạn ${studentName}: ${promptSpoken}.`
    : `Câu hỏi: ${promptSpoken}.`;

  const fallbackSegments: SpeechSegment[] = [
    { text: introText, pauseAfterMs: 600, slow: true },
  ];

  const aiParts: string[] = [introText];

  if (includeOptions && q.options.length > 0 && q.type !== 'true_false') {
    const letters = ['A', 'B', 'C', 'D'];
    q.options.forEach((opt, idx) => {
      const letter = letters[idx] ?? String(idx + 1);
      const spokenOpt = convertMathToVietnamese(opt);

      // Pause after announcing option letter before reading the answer result
      aiParts.push(`Phương án ${letter}...... ${spokenOpt}.`);
      fallbackSegments.push(
        { text: `Phương án ${letter}.`, pauseAfterMs: 650, slow: true },
        { text: `${spokenOpt}.`, pauseAfterMs: 550, slow: true },
      );
    });
  } else if (includeOptions && q.type === 'true_false') {
    aiParts.push('Phương án Đúng...... hay...... Phương án Sai?');
    fallbackSegments.push(
      { text: 'Phương án Đúng.', pauseAfterMs: 550, slow: true },
      { text: 'Hay phương án Sai?', pauseAfterMs: 400, slow: true },
    );
  }

  return {
    aiText: aiParts.join(' '),
    aiStyle:
      'Đọc bằng tiếng Việt chuẩn, rõ ràng, chậm rãi và rành mạch như giáo viên đọc đề trên lớp. Khi đọc đến mỗi phương án (như Phương án A, Phương án B...), hãy ngừng nghỉ rõ ràng một nhịp khoảng 0.7 giây rồi mới đọc chậm rãi phần kết quả của phương án đó.',
    fallbackSegments,
  };
}
