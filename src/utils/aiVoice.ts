import { AiVoiceName } from '../types';
import { soundFx } from './sound';
import { convertMathToVietnamese, SpeechPlan, SpeechSegment } from './vietnameseSpeechText';

interface SpeakOptions {
  text: string;
  voiceName: AiVoiceName;
  style?: string;
  volumePercent?: number;
  fallbackSegments?: SpeechSegment[];
  onError?: (message: string) => void;
  onStatusChange?: (speaking: boolean) => void;
}

class AiVoiceService {
  private cache = new Map<string, string>();
  private currentAudio: HTMLAudioElement | null = null;
  private abortController: AbortController | null = null;
  private sessionId = 0;
  private activeUtterances = new Set<SpeechSynthesisUtterance>();
  private quotaBlockedUntil = 0;
  private quotaMessage = '';

  public resetQuotaCooldown() {
    this.quotaBlockedUntil = 0;
    this.quotaMessage = '';
  }

  public stop() {
    this.sessionId++;
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.currentTime = 0;
      this.currentAudio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const synth = window.speechSynthesis;
      if (synth.speaking || synth.pending || synth.paused) {
        synth.cancel();
      }
    }
    this.activeUtterances.clear();
    soundFx.duckBgm(false);
  }

  private async waitForVoices(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
    const initial = synth.getVoices();
    if (initial.length > 0) return initial;

    return new Promise<SpeechSynthesisVoice[]>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        synth.removeEventListener?.('voiceschanged', onChanged);
        resolve(synth.getVoices());
      };
      const onChanged = () => {
        if (synth.getVoices().length > 0) done();
      };
      synth.addEventListener?.('voiceschanged', onChanged);
      const timer = window.setTimeout(done, 550);
    });
  }

  private async speakBrowserSegments(
    segments: SpeechSegment[],
    volumePercent: number,
    mySession: number,
  ): Promise<void> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending || synth.paused) {
      synth.cancel();
      await new Promise((r) => window.setTimeout(r, 85));
      if (mySession !== this.sessionId) return;
    }

    const voices = await this.waitForVoices(synth);
    if (mySession !== this.sessionId) return;

    const viVoice =
      voices.find((v) => v.lang.toLowerCase() === 'vi-vn') ??
      voices.find((v) => v.lang.toLowerCase().startsWith('vi')) ??
      null;

    for (const seg of segments) {
      if (mySession !== this.sessionId) return;
      const spokenText = seg.text.trim();
      if (!spokenText) continue;

      await new Promise<void>((resolve) => {
        const utterance = new SpeechSynthesisUtterance(spokenText);
        utterance.lang = viVoice?.lang || 'vi-VN';
        utterance.rate = seg.slow ? 0.86 : 0.94;
        utterance.pitch = 1.0;
        utterance.volume = Math.max(0, Math.min(1, volumePercent / 100));
        if (viVoice) {
          utterance.voice = viVoice;
        }

        this.activeUtterances.add(utterance);
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          this.activeUtterances.delete(utterance);
          resolve();
        };

        const timer = window.setTimeout(finish, Math.max(6000, spokenText.length * 180));
        utterance.onend = finish;
        utterance.onerror = finish;

        if (mySession !== this.sessionId) {
          finish();
          return;
        }
        if (synth.paused) synth.resume();
        synth.speak(utterance);
      });

      if (mySession !== this.sessionId) return;
      if (seg.pauseAfterMs && seg.pauseAfterMs > 0) {
        await new Promise((r) => window.setTimeout(r, seg.pauseAfterMs));
      }
    }
  }

  public async speakPlan(
    plan: SpeechPlan,
    options: Omit<SpeakOptions, 'text' | 'style' | 'fallbackSegments'>,
  ): Promise<void> {
    return this.speak({
      ...options,
      text: plan.aiText,
      style: plan.aiStyle,
      fallbackSegments: plan.fallbackSegments,
    });
  }

  public async speak({
    text,
    voiceName,
    style,
    volumePercent = 90,
    fallbackSegments,
    onError,
    onStatusChange,
  }: SpeakOptions): Promise<void> {
    const clean = convertMathToVietnamese(text);
    if (!clean) return;

    this.stop();

    const mySession = ++this.sessionId;
    const effectiveStyle =
      style ??
      'Đọc Tiếng Việt chuẩn, rõ ràng, chậm rãi và rành mạch như giáo viên đang giảng bài trên lớp.';
    const cacheKey = `${voiceName}::${effectiveStyle}::${clean}`;
    const controller = new AbortController();
    this.abortController = controller;

    const segmentsToUse: SpeechSegment[] =
      fallbackSegments && fallbackSegments.length > 0
        ? fallbackSegments
        : [{ text: clean, slow: true }];

    try {
      onStatusChange?.(true);
      soundFx.duckBgm(true);

      let audioDataUrl = this.cache.get(cacheKey);
      if (!audioDataUrl) {
        if (Date.now() < this.quotaBlockedUntil) {
          if (this.quotaMessage) {
            onError?.(this.quotaMessage);
          }
          await this.speakBrowserSegments(segmentsToUse, volumePercent, mySession);
          return;
        }

        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: clean,
            voiceName,
            style: effectiveStyle,
          }),
          signal: controller.signal,
        });

        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          const serverMsg =
            typeof payload?.error === 'string'
              ? payload.error
              : `Không thể tạo giọng đọc AI (HTTP ${res.status}).`;

          if (res.status === 429 || payload?.code === 'QUOTA_EXCEEDED') {
            const retrySec = Math.max(60, Number(payload?.retryAfterSeconds) || 300);
            this.quotaBlockedUntil = Date.now() + retrySec * 1000;
            this.quotaMessage = serverMsg;
          }

          onError?.(serverMsg);
          await this.speakBrowserSegments(segmentsToUse, volumePercent, mySession);
          return;
        }

        if (!payload?.audioBase64) {
          throw new Error('Máy chủ không trả về dữ liệu âm thanh.');
        }

        const mime = payload.mimeType || 'audio/wav';
        audioDataUrl = `data:${mime};base64,${payload.audioBase64}`;

        if (this.cache.size >= 100) {
          const oldestKey = this.cache.keys().next().value;
          if (oldestKey) this.cache.delete(oldestKey);
        }
        this.cache.set(cacheKey, audioDataUrl);
      }

      if (controller.signal.aborted || mySession !== this.sessionId) {
        return;
      }

      const audio = new Audio(audioDataUrl);
      audio.volume = Math.max(0, Math.min(1, volumePercent / 100));
      this.currentAudio = audio;

      await new Promise<void>((resolve) => {
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
        audio.play().catch(() => resolve());
      });
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const msg =
        err instanceof Error ? err.message : 'Lỗi không xác định khi phát giọng đọc AI.';
      onError?.(msg);
      await this.speakBrowserSegments(segmentsToUse, volumePercent, mySession);
    } finally {
      if (mySession === this.sessionId) {
        this.currentAudio = null;
        soundFx.duckBgm(false);
        onStatusChange?.(false);
      }
    }
  }
}

export const aiVoice = new AiVoiceService();
