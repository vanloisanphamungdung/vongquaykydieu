import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  HelpCircle,
  Image as ImageIcon,
  Keyboard,
  Music,
  Palette,
  Settings,
  ShieldCheck,
  Speech,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  AppSettings,
  BACKGROUND_THEMES,
  BackupPayload,
  BackgroundThemeId,
  WHEEL_PALETTES,
  WheelPaletteId,
} from '../types';
import { exportFullBackup } from '../db/storage';
import { aiVoice, BrowserVoiceInfo } from '../utils/aiVoice';
import { soundFx } from '../utils/sound';
import { ConfirmDialog } from './ConfirmDialog';

interface SettingsAndGuideProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onRestoreBackup: (payload: BackupPayload) => Promise<void>;
  onClearAllData: () => Promise<void>;
  isDarkBg?: boolean;
}

export const SettingsAndGuide: React.FC<SettingsAndGuideProps> = ({
  settings,
  onUpdateSettings,
  onRestoreBackup,
  onClearAllData,
  isDarkBg = false,
}) => {
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<BackupPayload | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [viVoices, setViVoices] = useState<BrowserVoiceInfo[]>([]);

  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const bgImageInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return aiVoice.subscribeVoices(setViVoices);
  }, []);

  const cardSurface = isDarkBg
    ? 'bg-slate-900/90 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const mutedText = isDarkBg ? 'text-slate-400' : 'text-slate-500';
  const inputClass = isDarkBg
    ? 'bg-slate-800 border-slate-700 text-slate-100'
    : 'bg-white border-slate-300 text-slate-900';

  const handleExportBackup = async () => {
    const payload = await exportFullBackup();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Sao_luu_VongQuayKienThuc_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice('Đã xuất tệp sao lưu toàn bộ dữ liệu thành công.');
    setError(null);
  };

  const handleImportBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      if (!parsed || !Array.isArray(parsed.classes) || !Array.isArray(parsed.questions)) {
        throw new Error('Tệp sao lưu không đúng định dạng hợp lệ.');
      }
      setPendingRestore(parsed);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đọc tệp sao lưu.');
    }
  };

  const handleUploadCustomBackground = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setError('Hình nền vượt quá 6MB. Vui lòng chọn ảnh nhẹ hơn.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        await onUpdateSettings({
          ...settings,
          backgroundTheme: 'custom',
          customBackgroundUrl: reader.result,
        });
        setNotice('Đã cập nhật hình nền tùy chỉnh.');
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 space-y-6">
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Scoring & Timer Rules */}
        <div className={`rounded-2xl border p-5 sm:p-6 space-y-5 ${cardSurface}`}>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Settings className="h-5 w-5 text-blue-600" />
            <span>Cấu hình tính điểm & Thời gian</span>
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <label className="block font-medium mb-1">Điểm tối đa mỗi câu</label>
              <input
                type="number"
                min={1}
                max={100}
                value={settings.scoring.maxPointsPerQuestion}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    scoring: {
                      ...settings.scoring,
                      maxPointsPerQuestion: Math.max(1, Number(e.target.value)),
                    },
                  })
                }
                className={`w-full rounded-xl border px-3 py-2 tabular-nums ${inputClass}`}
              />
            </div>

            <div>
              <label className="block font-medium mb-1">Thời gian trả lời mặc định (giây)</label>
              <input
                type="number"
                min={5}
                max={300}
                value={settings.defaultTimerSeconds}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    defaultTimerSeconds: Math.max(5, Number(e.target.value)),
                  })
                }
                className={`w-full rounded-xl border px-3 py-2 tabular-nums ${inputClass}`}
              />
            </div>

            <div>
              <label className="block font-medium mb-1">Điểm thưởng khi trả lời đúng</label>
              <input
                type="number"
                min={0}
                max={50}
                value={settings.scoring.correctBonus}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    scoring: {
                      ...settings.scoring,
                      correctBonus: Math.max(0, Number(e.target.value)),
                    },
                  })
                }
                className={`w-full rounded-xl border px-3 py-2 tabular-nums ${inputClass}`}
              />
            </div>

            <div>
              <label className="block font-medium mb-1">Thưởng câu nâng cao (Vận dụng / VDC)</label>
              <input
                type="number"
                min={0}
                max={50}
                value={settings.scoring.advancedLevelBonus}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    scoring: {
                      ...settings.scoring,
                      advancedLevelBonus: Math.max(0, Number(e.target.value)),
                    },
                  })
                }
                className={`w-full rounded-xl border px-3 py-2 tabular-nums ${inputClass}`}
              />
            </div>

            <div>
              <label className="block font-medium mb-1">Điểm thưởng trả lời nhanh</label>
              <input
                type="number"
                min={0}
                max={50}
                value={settings.scoring.fastAnswerBonus}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    scoring: {
                      ...settings.scoring,
                      fastAnswerBonus: Math.max(0, Number(e.target.value)),
                    },
                  })
                }
                className={`w-full rounded-xl border px-3 py-2 tabular-nums ${inputClass}`}
              />
            </div>

            <div>
              <label className="block font-medium mb-1">Ngưỡng trả lời nhanh (giây)</label>
              <input
                type="number"
                min={1}
                max={120}
                value={settings.scoring.fastAnswerThresholdSeconds}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    scoring: {
                      ...settings.scoring,
                      fastAnswerThresholdSeconds: Math.max(1, Number(e.target.value)),
                    },
                  })
                }
                className={`w-full rounded-xl border px-3 py-2 tabular-nums ${inputClass}`}
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={settings.scoring.deductOnWrong}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    scoring: { ...settings.scoring, deductOnWrong: e.target.checked },
                  })
                }
                className="h-4 w-4 rounded text-blue-600"
              />
              <span>Trừ điểm khi trả lời chưa đúng</span>
            </label>

            {settings.scoring.deductOnWrong && (
              <div className="flex items-center gap-2 text-sm">
                <span>Số điểm trừ:</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={settings.scoring.deductPoints}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      scoring: {
                        ...settings.scoring,
                        deductPoints: Math.max(1, Number(e.target.value)),
                      },
                    })
                  }
                  className={`w-20 rounded-lg border px-2.5 py-1 text-center tabular-nums ${inputClass}`}
                />
              </div>
            )}
          </div>
        </div>

        {/* Visual Appearance & Audio */}
        <div className={`rounded-2xl border p-5 sm:p-6 space-y-5 ${cardSurface}`}>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Palette className="h-5 w-5 text-blue-600" />
            <span>Giao diện vòng quay, Hình nền & Âm thanh</span>
          </h2>

          {/* Sound effects settings */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold flex items-center gap-2">
                <Volume2 className="h-4 w-4 text-blue-600" />
                <span>Âm thanh hiệu ứng</span>
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => soundFx.playCorrect()}
                  className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                >
                  Nghe thử
                </button>
                <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.soundEnabled}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, soundEnabled: e.target.checked })
                    }
                    className="h-4 w-4 rounded text-blue-600"
                  />
                  <span>{settings.soundEnabled ? 'Đang bật' : 'Đã tắt'}</span>
                </label>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className={`text-xs ${mutedText}`}>Âm lượng:</span>
              <input
                type="range"
                min={0}
                max={100}
                value={settings.soundVolume}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, soundVolume: Number(e.target.value) })
                }
                className="flex-1 accent-blue-600"
              />
              <span className="text-xs font-mono tabular-nums w-10 text-right">
                {settings.soundVolume}%
              </span>
            </div>
          </div>

          {/* Background Music (BGM) settings */}
          <div className="space-y-2.5 pt-3 border-t border-slate-200/70">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold flex items-center gap-2">
                <Music className="h-4 w-4 text-indigo-600" />
                <span>Nhạc nền sôi động</span>
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    soundFx.configure(
                      settings.soundEnabled,
                      settings.soundVolume,
                      true,
                      settings.bgmVolume,
                    );
                    soundFx.startBgm();
                  }}
                  className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                >
                  Phát thử
                </button>
                <button
                  type="button"
                  onClick={() => soundFx.stopBgm()}
                  className={`text-xs font-medium hover:underline cursor-pointer ${mutedText}`}
                >
                  Dừng
                </button>
                <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.bgmEnabled}
                    onChange={(e) => {
                      const next = e.target.checked;
                      onUpdateSettings({ ...settings, bgmEnabled: next });
                      if (next) {
                        setTimeout(() => soundFx.startBgm(), 30);
                      } else {
                        soundFx.stopBgm();
                      }
                    }}
                    className="h-4 w-4 rounded text-indigo-600"
                  />
                  <span>{settings.bgmEnabled ? 'Đang bật' : 'Đã tắt'}</span>
                </label>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className={`text-xs ${mutedText}`}>Âm lượng nhạc nền:</span>
              <input
                type="range"
                min={0}
                max={100}
                value={settings.bgmVolume}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, bgmVolume: Number(e.target.value) })
                }
                className="flex-1 accent-indigo-600"
              />
              <span className="text-xs font-mono tabular-nums w-10 text-right">
                {settings.bgmVolume}%
              </span>
            </div>
          </div>

          {/* Vietnamese Browser Voice settings */}
          <div className="space-y-3 pt-3 border-t border-slate-200/70">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold flex items-center gap-2">
                <Speech className="h-4 w-4 text-emerald-600" />
                <span>Giọng đọc Tiếng Việt</span>
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    aiVoice.unlock();
                    aiVoice.speak({
                      text: 'Chào mừng các em đến với Vòng quay kì diệu! Chúc các em có một tiết học thật vui và bổ ích!',
                      volumePercent: Math.max(settings.soundVolume, 85),
                      voiceURI: settings.browserVoiceURI,
                      rate: settings.voiceRate ?? 1,
                      onError: (msg) => setError(msg),
                    });
                  }}
                  className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                >
                  Nghe thử giọng đọc
                </button>
                <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.aiVoiceEnabled}
                    onChange={(e) => {
                      const next = e.target.checked;
                      if (!next) aiVoice.stop();
                      onUpdateSettings({ ...settings, aiVoiceEnabled: next });
                    }}
                    className="h-4 w-4 rounded text-emerald-600"
                  />
                  <span>{settings.aiVoiceEnabled ? 'Đang bật' : 'Đã tắt'}</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className={`block mb-1 ${mutedText}`}>Giọng Tiếng Việt trên trình duyệt:</label>
                <select
                  value={settings.browserVoiceURI ?? ''}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      browserVoiceURI: e.target.value,
                    })
                  }
                  className={`w-full rounded-xl border px-3 py-2 text-xs ${inputClass}`}
                >
                  <option value="">
                    Tự động chọn giọng Tiếng Việt tốt nhất ({viVoices.length} giọng)
                  </option>
                  {viVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={`block mb-1 ${mutedText}`}>Tốc độ đọc:</label>
                <select
                  value={settings.voiceRate ?? 1}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      voiceRate: Number(e.target.value),
                    })
                  }
                  className={`w-full rounded-xl border px-3 py-2 text-xs ${inputClass}`}
                >
                  <option value={0.85}>Chậm, rõ chữ (0.85x)</option>
                  <option value={1}>Tự nhiên, chuẩn (1.0x)</option>
                  <option value={1.15}>Nhanh vừa (1.15x)</option>
                </select>
              </div>
            </div>

            {viVoices.length === 0 && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Trình duyệt hiện tại chưa liệt kê sẵn giọng Tiếng Việt (vi-VN). Khuyến nghị mở bằng Google Chrome hoặc Microsoft Edge để có giọng đọc Tiếng Việt rõ ràng và ổn định.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <p className={mutedText}>
                Miễn phí, không giới hạn lượt đọc khi trình chiếu trên lớp.
              </p>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.aiVoiceReadOptions}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      aiVoiceReadOptions: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded text-emerald-600"
                />
                <span>Đọc cả các phương án A, B, C, D</span>
              </label>
            </div>
          </div>

          {/* Wheel Palette */}
          <div>
            <label className="block text-sm font-semibold mb-2">Bảng màu vòng quay</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(Object.entries(WHEEL_PALETTES) as [WheelPaletteId, (typeof WHEEL_PALETTES)[WheelPaletteId]][]).map(
                ([id, pal]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, wheelPalette: id })}
                    className={`rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                      settings.wheelPalette === id
                        ? 'border-blue-600 ring-2 ring-blue-500/30'
                        : isDarkBg
                          ? 'border-slate-700 hover:bg-slate-800'
                          : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-semibold">{pal.name}</div>
                    <div className="mt-1.5 flex gap-1">
                      {pal.colors.slice(0, 6).map((c) => (
                        <span
                          key={c}
                          className="h-3.5 flex-1 rounded-xs"
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </button>
                ),
              )}
            </div>
          </div>

          {/* Background theme */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-semibold">Hình nền trình chiếu</label>
              <button
                type="button"
                onClick={() => bgImageInputRef.current?.click()}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline cursor-pointer"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>Tải ảnh nền riêng</span>
              </button>
              <input
                ref={bgImageInputRef}
                type="file"
                accept="image/*"
                onChange={handleUploadCustomBackground}
                className="hidden"
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(
                Object.entries(BACKGROUND_THEMES) as [
                  Exclude<BackgroundThemeId, 'custom'>,
                  (typeof BACKGROUND_THEMES)[Exclude<BackgroundThemeId, 'custom'>],
                ][]
              ).map(([id, theme]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, backgroundTheme: id })}
                  className={`rounded-xl border px-3 py-2 text-xs font-medium text-left cursor-pointer ${
                    settings.backgroundTheme === id
                      ? 'border-blue-600 ring-2 ring-blue-500/30'
                      : isDarkBg
                        ? 'border-slate-700 hover:bg-slate-800'
                        : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {theme.name}
                </button>
              ))}
              {settings.customBackgroundUrl && (
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, backgroundTheme: 'custom' })}
                  className={`rounded-xl border px-3 py-2 text-xs font-medium text-left cursor-pointer ${
                    settings.backgroundTheme === 'custom'
                      ? 'border-blue-600 ring-2 ring-blue-500/30'
                      : 'border-slate-200'
                  }`}
                >
                  Ảnh nền đã tải lên
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Data Backup & Privacy */}
      <div className={`rounded-2xl border p-5 sm:p-6 ${cardSurface}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Database className="h-5 w-5 text-blue-600" />
              <span>Quản lý dữ liệu, Sao lưu & Khôi phục</span>
            </h2>
            <p className={`mt-1 text-sm flex items-start gap-2 ${mutedText}`}>
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                Toàn bộ danh sách lớp học, học sinh, ngân hàng câu hỏi và kết quả được lưu tự động ngay trên trình duyệt (IndexedDB) và không tự động gửi lên bất kỳ máy chủ bên ngoài nào.
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportBackup}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>Xuất sao lưu (.json)</span>
            </button>

            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-sm font-medium cursor-pointer ${
                isDarkBg
                  ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                  : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              <Upload className="h-4 w-4 text-emerald-600" />
              <span>Khôi phục từ tệp</span>
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept=".json"
              onChange={handleImportBackupFile}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
              <span>Xóa toàn bộ dữ liệu</span>
            </button>
          </div>
        </div>
      </div>

      {/* Built-in User Guide */}
      <div className={`rounded-2xl border p-5 sm:p-6 space-y-5 ${cardSurface}`}>
        <h2 className="text-lg font-bold flex items-center gap-2">
          <HelpCircle className="h-5 w-5 text-blue-600" />
          <span>Hướng dẫn sử dụng nhanh cho giáo viên</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-sm">
          <div>
            <h3 className="font-bold text-blue-600 mb-1.5">1. Chuẩn bị lớp học & Câu hỏi</h3>
            <ul className={`space-y-1.5 list-disc pl-4 ${mutedText}`}>
              <li>Vào mục <strong>Lớp học</strong> để tạo lớp, nhập từng tên hoặc dán nhiều dòng, hoặc tải file Word (.docx), Excel (.xlsx, .xls), CSV.</li>
              <li>Vào mục <strong>Ngân hàng câu hỏi</strong> để soạn câu hỏi trực tiếp (trắc nghiệm, Đúng/Sai, điền từ, tự luận, kèm ảnh/âm thanh/video) hoặc nhập từ file.</li>
            </ul>
          </div>

          <div>
            <h3 className="font-bold text-blue-600 mb-1.5">2. Tổ chức quay & Thử tài</h3>
            <ul className={`space-y-1.5 list-disc pl-4 ${mutedText}`}>
              <li>Chọn lớp, chế độ vòng quay (ngẫu nhiên, không lặp lại, chọn nhiều học sinh, hoặc chỉ chọn em chưa tham gia) và cách phân phối câu hỏi.</li>
              <li>Nhấn <strong>BẮT ĐẦU TRÒ CHƠI</strong>, quay gọi tên và chấm điểm nhanh bằng 4 nút đánh giá ngay trên màn hình.</li>
            </ul>
          </div>

          <div>
            <h3 className="font-bold text-blue-600 mb-1.5 flex items-center gap-1.5">
              <Keyboard className="h-4 w-4" />
              <span>3. Phím tắt điều khiển nhanh</span>
            </h3>
            <ul className={`space-y-1.5 ${mutedText}`}>
              <li><strong>Space</strong>: Bắt đầu / Dừng quay (hoặc Tạm dừng đồng hồ).</li>
              <li><strong>Enter</strong>: Mở câu hỏi / Chuyển sang học sinh tiếp theo.</li>
              <li><strong>Phím 1 · 2 · 3 · 4</strong>: Đánh giá Đúng · Chưa đúng · Cần bổ sung · Không trả lời được.</li>
              <li><strong>Phím F</strong>: Bật/tắt chế độ trình chiếu toàn màn hình.</li>
              <li><strong>Phím M</strong>: Bật/tắt nhanh âm thanh.</li>
            </ul>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={pendingRestore !== null}
        title="Khôi phục dữ liệu từ tệp sao lưu?"
        message="Dữ liệu hiện tại trên trình duyệt sẽ được thay thế bằng dữ liệu từ tệp sao lưu đã chọn."
        confirmLabel="Khôi phục ngay"
        onConfirm={async () => {
          if (pendingRestore) {
            await onRestoreBackup(pendingRestore);
            setPendingRestore(null);
            setNotice('Đã khôi phục toàn bộ dữ liệu thành công.');
          }
        }}
        onCancel={() => setPendingRestore(null)}
      />

      <ConfirmDialog
        open={confirmClearAll}
        title="Xóa toàn bộ dữ liệu ứng dụng?"
        message="Thao tác này sẽ xóa sạch tất cả lớp học, học sinh, ngân hàng câu hỏi, lịch sử và đưa cài đặt về mặc định."
        danger
        confirmLabel="Xóa sạch dữ liệu"
        onConfirm={async () => {
          await onClearAllData();
          setConfirmClearAll(false);
          setNotice('Đã xóa toàn bộ dữ liệu và đưa ứng dụng về trạng thái trống ban đầu.');
        }}
        onCancel={() => setConfirmClearAll(false)}
      />
    </div>
  );
};
