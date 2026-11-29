import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import { COGNITIVE_LEVEL_LABELS, Classroom, OUTCOME_LABELS, TurnRecord } from '../types';

export function exportSummaryToExcel(classroom: Classroom | null, history: TurnRecord[]) {
  const wb = XLSX.utils.book_new();

  const studentRows = (classroom?.students ?? []).map((s, idx) => {
    const rate = s.answeredCount > 0 ? Math.round((s.correctCount / s.answeredCount) * 100) : 0;
    return {
      STT: idx + 1,
      'Họ và tên': s.name,
      'Số lần được gọi': s.callCount,
      'Số câu đã trả lời': s.answeredCount,
      'Số câu đúng': s.correctCount,
      'Số câu chưa đúng': s.wrongCount,
      'Chưa hoàn thành': s.incompleteCount,
      'Tỷ lệ đúng (%)': rate,
      'Tổng điểm': s.totalScore,
    };
  });

  const studentSheet = XLSX.utils.json_to_sheet(
    studentRows.length > 0
      ? studentRows
      : [{ 'Thông báo': 'Chưa có dữ liệu học sinh trong lớp hiện tại.' }],
  );
  XLSX.utils.book_append_sheet(wb, studentSheet, 'BangTongKet');

  const historyRows = history.map((h, idx) => ({
    STT: idx + 1,
    'Thời gian': new Date(h.timestamp).toLocaleString('vi-VN'),
    'Lớp học': h.className,
    'Học sinh': h.studentName,
    'Câu hỏi': h.questionPrompt,
    'Mức độ': COGNITIVE_LEVEL_LABELS[h.questionLevel],
    'Kết quả': OUTCOME_LABELS[h.outcome],
    'Điểm câu hỏi': h.pointsAwarded,
    'Điểm thưởng': h.bonusPoints,
    'Thời gian trả lời (giây)': h.responseTimeSeconds,
  }));

  const historySheet = XLSX.utils.json_to_sheet(
    historyRows.length > 0
      ? historyRows
      : [{ 'Thông báo': 'Chưa có lịch sử hoạt động.' }],
  );
  XLSX.utils.book_append_sheet(wb, historySheet, 'LichSuHoatDong');

  const classSlug = classroom ? classroom.name.replace(/\s+/g, '_') : 'TatCaLop';
  XLSX.writeFile(wb, `Bao_cao_${classSlug}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportSummaryToPdf(classroom: Classroom | null, history: TurnRecord[]) {
  const students = classroom?.students ?? [];
  const totalCalls = students.reduce((acc, s) => acc + s.callCount, 0);
  const totalAnswered = students.reduce((acc, s) => acc + s.answeredCount, 0);
  const totalCorrect = students.reduce((acc, s) => acc + s.correctCount, 0);
  const overallRate = totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0;

  // Render crisp Vietnamese text using HTML5 Canvas -> jsPDF image so all Vietnamese diacritics render cleanly
  const width = 1240;
  const rowHeight = 46;
  const headerHeight = 250;
  const footerHeight = 80;
  const totalRows = Math.max(students.length, 1);
  const pageHeightLimit = 1754; // A4 proportion at ~150dpi

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'px', format: 'a4' });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();

  const sorted = [...students].sort((a, b) => b.totalScore - a.totalScore);
  const rowsPerPageFirst = Math.floor((pageHeightLimit - headerHeight - footerHeight) / rowHeight);
  const rowsPerPageNext = Math.floor((pageHeightLimit - 140 - footerHeight) / rowHeight);

  const chunks: typeof sorted[] = [];
  if (sorted.length === 0) {
    chunks.push([]);
  } else {
    chunks.push(sorted.slice(0, rowsPerPageFirst));
    let offset = rowsPerPageFirst;
    while (offset < sorted.length) {
      chunks.push(sorted.slice(offset, offset + rowsPerPageNext));
      offset += rowsPerPageNext;
    }
  }

  chunks.forEach((chunk, pageIdx) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = pageHeightLimit;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, pageHeightLimit);

    let y = 60;
    if (pageIdx === 0) {
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 34px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('BÁO CÁO TỔNG KẾT – VÒNG QUAY GỌI TÊN & THỬ TÀI KIẾN THỨC', 60, y);

      y += 40;
      ctx.fillStyle = '#475569';
      ctx.font = '22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(
        `Lớp học: ${classroom ? classroom.name : 'Chưa chọn lớp'}   |   Ngày xuất: ${new Date().toLocaleString('vi-VN')}`,
        60,
        y,
      );

      y += 48;
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 2;
      ctx.fillRect(60, y, width - 120, 74);
      ctx.strokeRect(60, y, width - 120, 74);

      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 21px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(
        `Sĩ số: ${students.length}   •   Tổng lượt gọi: ${totalCalls}   •   Câu đã trả lời: ${history.length}   •   Tỷ lệ đúng: ${overallRate}%`,
        86,
        y + 44,
      );
      y += 106;
    } else {
      ctx.fillStyle = '#475569';
      ctx.font = 'bold 22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(`Báo cáo tổng kết (Trang ${pageIdx + 1})`, 60, y);
      y += 40;
    }

    // Table header
    const cols = [
      { label: 'STT', x: 65, w: 60 },
      { label: 'Họ và tên học sinh', x: 130, w: 380 },
      { label: 'Lượt gọi', x: 520, w: 120 },
      { label: 'Đã trả lời', x: 650, w: 130 },
      { label: 'Đúng / Sai', x: 790, w: 140 },
      { label: 'Tỷ lệ', x: 940, w: 110 },
      { label: 'Tổng điểm', x: 1060, w: 120 },
    ];

    ctx.fillStyle = '#1E293B';
    ctx.fillRect(60, y, width - 120, 44);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 19px "Plus Jakarta Sans", system-ui, sans-serif';
    cols.forEach((c) => {
      ctx.fillText(c.label, c.x, y + 29);
    });
    y += 44;

    if (chunk.length === 0) {
      ctx.fillStyle = '#64748B';
      ctx.font = '20px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('Chưa có học sinh nào trong lớp.', 65, y + 36);
    } else {
      const startIndex =
        pageIdx === 0 ? 0 : rowsPerPageFirst + (pageIdx - 1) * rowsPerPageNext;

      chunk.forEach((st, idx) => {
        if (idx % 2 === 1) {
          ctx.fillStyle = '#F8FAFC';
          ctx.fillRect(60, y, width - 120, rowHeight);
        }
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(60, y + rowHeight);
        ctx.lineTo(width - 60, y + rowHeight);
        ctx.stroke();

        const rate =
          st.answeredCount > 0 ? Math.round((st.correctCount / st.answeredCount) * 100) : 0;

        ctx.fillStyle = '#0F172A';
        ctx.font = '19px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(String(startIndex + idx + 1), cols[0].x, y + 30);

        const truncatedName =
          st.name.length > 34 ? `${st.name.slice(0, 32)}...` : st.name;
        ctx.fillText(truncatedName, cols[1].x, y + 30);
        ctx.fillText(String(st.callCount), cols[2].x, y + 30);
        ctx.fillText(String(st.answeredCount), cols[3].x, y + 30);
        ctx.fillText(`${st.correctCount} / ${st.wrongCount}`, cols[4].x, y + 30);
        ctx.fillText(`${rate}%`, cols[5].x, y + 30);

        ctx.font = 'bold 20px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillStyle = '#2563EB';
        ctx.fillText(String(st.totalScore), cols[6].x, y + 30);

        y += rowHeight;
      });
    }

    ctx.fillStyle = '#94A3B8';
    ctx.font = '16px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`Trang ${pageIdx + 1}/${chunks.length} · Vòng Quay Gọi Tên – Thử Tài Kiến Thức`, 60, pageHeightLimit - 35);

    const imgData = canvas.toDataURL('image/png');
    if (pageIdx > 0) pdf.addPage();
    pdf.addImage(imgData, 'PNG', 0, 0, pdfW, pdfH);
  });

  const classSlug = classroom ? classroom.name.replace(/\s+/g, '_') : 'Bao_cao';
  pdf.save(`Tong_ket_${classSlug}_${new Date().toISOString().slice(0, 10)}.pdf`);
}
