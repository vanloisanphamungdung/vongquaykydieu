import { soundFx } from './sound';

export interface BrowserVoiceInfo {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
}

interface SpeakOptions {
  text: string;
  volumePercent?: number;
  voiceURI?: string;
  rate?: number;
  onError?: (message: string) => void;
  onStatusChange?: (speaking: boolean) => void;
}

function splitIntoChunks(text: string, maxLength = 150): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  if (normalized.length <= maxLength) return [normalized];

  const sentences = normalized
    .split(/(?<=[.!?;:\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  const pushLongPart = (part: string) => {
    const words = part.split(' ');
    let buf = '';
    for (const w of words) {
      if (!buf) {
        buf = w;
      } else if (buf.length + 1 + w.length <= maxLength) {
        buf += ` ${w}`;
      } else {
        chunks.push(buf);
        buf = w;
      }
    }
    if (buf) chunks.push(buf);
  };

  for (const s of sentences) {
    if (s.length > maxLength) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      pushLongPart(s);
    } else if (!current) {
      current = s;
    } else if (current.length + 1 + s.length <= maxLength) {
      current += ` ${s}`;
    } else {
      chunks.push(current);
      current = s;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

function scoreVietnameseVoice(v: SpeechSynthesisVoice): number {
  let score = 0;
  const name = v.name.toLowerCase();
  const lang = v.lang.toLowerCase();
  if (lang === 'vi-vn') score += 20;
  if (name.includes('natural')) score += 15;
  if (name.includes('google')) score += 12;
  if (name.includes('hoaimy') || name.includes('namminh')) score += 11;
  if (name.includes('linh') || name.includes('mai') || name.includes('an')) score += 8;
  if (!v.localService) score += 2;
  return score;
}

function formatSpeechError(errorCode: string | undefined, hasVietnameseVoice: boolean): string {
  switch (errorCode) {
    case 'not-allowed':
      return 'Trình duyệt đang chặn tự động phát giọng nói. Thầy cô hãy nhấn trực tiếp vào nút đọc hoặc cho phép phát âm thanh.';
    case 'audio-busy':
    case 'audio-hardware':
      return 'Thiết bị âm thanh đang bận hoặc chưa sẵn sàng để phát giọng đọc.';
    case 'language-unavailable':
    case 'voice-unavailable':
      return 'Trình duyệt hoặc thiết bị hiện chưa có gói giọng đọc Tiếng Việt (vi-VN). Khuyến nghị dùng Google Chrome hoặc Microsoft Edge.';
    case 'network':
      return 'Không thể kết nối mạng để tải giọng đọc trực tuyến của trình duyệt.';
    default:
      return hasVietnameseVoice
        ? 'Không thể phát giọng đọc Tiếng Việt trên trình duyệt. Vui lòng thử chọn lại giọng đọc khác trong Cài đặt.'
        : 'Trình duyệt hiện tại chưa có giọng đọc Tiếng Việt cài sẵn. Khuyến nghị dùng Google Chrome hoặc Microsoft Edge để có giọng Tiếng Việt.';
  }
}

class BrowserVoiceService {
  private sessionId = 0;
  private activeUtterances = new Set<SpeechSynthesisUtterance>();
  private unlocked = false;

  public unlock() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const synth = window.speechSynthesis;
      synth.getVoices();
      if (synth.paused) {
        synth.resume();
      }
      if (!this.unlocked && !synth.speaking && !synth.pending) {
        const silent = new SpeechSynthesisUtterance(' ');
        silent.volume = 0;
        silent.lang = 'vi-VN';
        this.activeUtterances.add(silent);
        silent.onend = () => this.activeUtterances.delete(silent);
        silent.onerror = () => this.activeUtterances.delete(silent);
        synth.speak(silent);
        this.unlocked = true;
      }
    } catch {
      // Ignore unlock failures on restricted browsers
    }
  }

  public stop() {
    this.sessionId++;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const synth = window.speechSynthesis;
      if (synth.speaking || synth.pending || synth.paused) {
        synth.cancel();
      }
    }
    this.activeUtterances.clear();
    soundFx.duckBgm(false);
  }

  public getVietnameseVoices(): BrowserVoiceInfo[] {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    const voices = window.speechSynthesis.getVoices();
    return voices
      .filter((v) => v.lang.toLowerCase().startsWith('vi'))
      .sort((a, b) => scoreVietnameseVoice(b) - scoreVietnameseVoice(a))
      .map((v) => ({
        voiceURI: v.voiceURI,
        name: v.name,
        lang: v.lang,
        localService: v.localService,
      }));
  }

  public subscribeVoices(callback: (voices: BrowserVoiceInfo[]) => void): () => void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      callback([]);
      return () => {};
    }

    const synth = window.speechSynthesis;
    const emit = () => callback(this.getVietnameseVoices());
    emit();

    synth.addEventListener?.('voiceschanged', emit);
    const pollId = window.setTimeout(emit, 350);

    return () => {
      synth.removeEventListener?.('voiceschanged', emit);
      window.clearTimeout(pollId);
    };
  }

  private async waitForVoices(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
    const initial = synth.getVoices();
    if (initial.length > 0) return initial;

    return new Promise<SpeechSynthesisVoice[]>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        synth.removeEventListener?.('voiceschanged', onChanged);
        resolve(synth.getVoices());
      };

      const onChanged = () => {
        if (synth.getVoices().length > 0) {
          finish();
        }
      };

      synth.addEventListener?.('voiceschanged', onChanged);
      const timeoutId = window.setTimeout(finish, 600);
    });
  }

  private pickVoice(
    voices: SpeechSynthesisVoice[],
    preferredURI?: string,
  ): SpeechSynthesisVoice | null {
    const viVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('vi'));
    if (viVoices.length === 0) return null;

    if (preferredURI) {
      const exact = viVoices.find((v) => v.voiceURI === preferredURI);
      if (exact) return exact;
    }

    const sorted = [...viVoices].sort(
      (a, b) => scoreVietnameseVoice(b) - scoreVietnameseVoice(a),
    );
    return sorted[0] ?? null;
  }

  private speakSingleChunk(
    synth: SpeechSynthesis,
    chunkText: string,
    voice: SpeechSynthesisVoice | null,
    volumePercent: number,
    rate: number,
    mySession: number,
  ): Promise<{ ok: boolean; errorCode?: string }> {
    return new Promise((resolve) => {
      if (mySession !== this.sessionId) {
        resolve({ ok: false, errorCode: 'canceled' });
        return;
      }

      const utterance = new SpeechSynthesisUtterance(chunkText);
      utterance.lang = voice?.lang || 'vi-VN';
      utterance.rate = Math.max(0.6, Math.min(1.5, rate));
      utterance.pitch = 1.0;
      utterance.volume = Math.max(0, Math.min(1, volumePercent / 100));
      if (voice) {
        utterance.voice = voice;
      }

      this.activeUtterances.add(utterance);

      let settled = false;
      const finish = (ok: boolean, errorCode?: string) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(safetyTimer);
        window.clearInterval(keepAliveTimer);
        this.activeUtterances.delete(utterance);
        resolve({ ok, errorCode });
      };

      const safetyTimer = window.setTimeout(
        () => finish(true),
        Math.max(8000, chunkText.length * 180),
      );

      // Workaround for Chrome pausing speechSynthesis on longer utterances
      const keepAliveTimer = window.setInterval(() => {
        if (mySession !== this.sessionId) {
          finish(false, 'canceled');
          return;
        }
        if (synth.paused) {
          synth.resume();
        }
      }, 4000);

      utterance.onend = () => finish(true);
      utterance.onerror = (ev) => finish(false, ev.error);

      if (synth.paused) {
        synth.resume();
      }
      synth.speak(utterance);
    });
  }

  public async speak({
    text,
    volumePercent = 90,
    voiceURI,
    rate = 1,
    onError,
    onStatusChange,
  }: SpeakOptions): Promise<void> {
    const clean = text.trim();
    if (!clean) return;

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onError?.('Trình duyệt hiện tại không hỗ trợ tính năng đọc văn bản (Web Speech API).');
      return;
    }

    const synth = window.speechSynthesis;
    const hadActiveSpeech = synth.speaking || synth.pending || synth.paused;

    // Cancel any ongoing utterance and bump session token
    this.stop();
    const mySession = ++this.sessionId;

    try {
      onStatusChange?.(true);
      soundFx.duckBgm(true);

      if (hadActiveSpeech) {
        // Give Chromium/Edge Blink speech dispatcher time to flush cancel() before speaking again
        await new Promise((r) => window.setTimeout(r, 90));
        if (mySession !== this.sessionId) return;
      }

      const voices = await this.waitForVoices(synth);
      if (mySession !== this.sessionId) return;

      const selectedVoice = this.pickVoice(voices, voiceURI);
      const hasViVoice = voices.some((v) => v.lang.toLowerCase().startsWith('vi'));
      const chunks = splitIntoChunks(clean, 150);

      for (const chunk of chunks) {
        if (mySession !== this.sessionId) return;

        let res = await this.speakSingleChunk(
          synth,
          chunk,
          selectedVoice,
          volumePercent,
          rate,
          mySession,
        );

        // If a specific voice failed, retry once letting the browser pick its default vi-VN voice
        if (!res.ok && selectedVoice && mySession === this.sessionId && res.errorCode !== 'canceled' && res.errorCode !== 'interrupted') {
          res = await this.speakSingleChunk(
            synth,
            chunk,
            null,
            volumePercent,
            rate,
            mySession,
          );
        }

        if (!res.ok) {
          if (
            mySession === this.sessionId &&
            res.errorCode !== 'canceled' &&
            res.errorCode !== 'interrupted'
          ) {
            onError?.(formatSpeechError(res.errorCode, hasViVoice));
          }
          return;
        }
      }
    } catch {
      if (mySession === this.sessionId) {
        onError?.('Không thể phát giọng đọc Tiếng Việt trên trình duyệt.');
      }
    } finally {
      if (mySession === this.sessionId) {
        soundFx.duckBgm(false);
        onStatusChange?.(false);
      }
    }
  }
}

export const aiVoice = new BrowserVoiceService();
