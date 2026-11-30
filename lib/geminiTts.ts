import { GoogleGenAI } from '@google/genai';

const ALLOWED_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);

const ttsCache = new Map<string, { base64Audio: string; mimeType: string }>();
let quotaCooldown: {
  until: number;
  apiKey: string;
  message: string;
  retryAfterSeconds: number;
} = {
  until: 0,
  apiKey: '',
  message: '',
  retryAfterSeconds: 0,
};

function parseRetryAfterSeconds(rawMessage: string): number {
  const hmsMatch = rawMessage.match(/(?:(\d+)h)?(?:(\d+)m)?(\d+(?:\.\d+)?)s/i);
  if (hmsMatch) {
    const hours = Number(hmsMatch[1] || 0);
    const mins = Number(hmsMatch[2] || 0);
    const secs = Math.ceil(Number(hmsMatch[3] || 0));
    const total = hours * 3600 + mins * 60 + secs;
    if (total > 0) return Math.min(total, 24 * 3600);
  }
  return 300;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function synthesizeWithInteractions(
  ai: GoogleGenAI,
  text: string,
  voiceName: string,
  stylePrompt: string,
): Promise<{ base64Audio: string; mimeType: string } | null> {
  const interaction = await ai.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text,
        annotations: [
          {
            type: 'speech_metadata',
            style: stylePrompt,
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: 'vi-VN',
          voice: voiceName,
        },
      ],
    },
  });

  let base64Audio = interaction.output_audio?.data;
  let mimeType = interaction.output_audio?.mime_type ?? 'audio/wav';

  if (!base64Audio && Array.isArray(interaction.steps)) {
    for (const step of interaction.steps) {
      if (step.type === 'model_output' && Array.isArray(step.content)) {
        const found = step.content.find(
          (c): c is { type: 'audio'; data?: string; mime_type?: string } =>
            c.type === 'audio' && Boolean((c as { data?: string }).data),
        );
        if (found?.data) {
          base64Audio = found.data;
          mimeType = found.mime_type ?? 'audio/wav';
          break;
        }
      }
    }
  }

  return base64Audio ? { base64Audio, mimeType } : null;
}

async function synthesizeWithGenerateContent(
  ai: GoogleGenAI,
  text: string,
  voiceName: string,
  stylePrompt: string,
): Promise<{ base64Audio: string; mimeType: string } | null> {
  const response = await ai.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text,
            speechMetadata: {
              style: `Speak in natural standard Vietnamese (tiếng Việt). ${stylePrompt}`,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
    },
  });

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const audioPart = parts.find((p) => p.inlineData?.data);
  const base64Audio = audioPart?.inlineData?.data;
  const mimeType = audioPart?.inlineData?.mimeType ?? 'audio/wav';

  return base64Audio ? { base64Audio, mimeType } : null;
}

export interface TtsHttpResult {
  status: number;
  body: Record<string, unknown>;
}

export async function handleTtsSynthesisRequest(rawBody: unknown): Promise<TtsHttpResult> {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
  const cleanText = typeof body.text === 'string' ? body.text.trim() : '';

  if (!cleanText) {
    return {
      status: 400,
      body: { error: 'Thiếu nội dung văn bản để tạo giọng đọc.' },
    };
  }

  if (cleanText.length > 1500) {
    return {
      status: 400,
      body: { error: 'Nội dung đọc quá dài (tối đa 1500 ký tự).' },
    };
  }

  const chosenVoice =
    typeof body.voiceName === 'string' && ALLOWED_VOICES.has(body.voiceName)
      ? body.voiceName
      : 'Kore';

  const stylePrompt =
    typeof body.style === 'string' && body.style.trim()
      ? body.style.trim()
      : 'Giọng giáo viên Việt Nam chuẩn, chậm rãi, rõ ràng, truyền cảm và khích lệ học sinh.';

  const cacheKey = `${chosenVoice}::${stylePrompt}::${cleanText}`;
  const cached = ttsCache.get(cacheKey);
  if (cached) {
    return {
      status: 200,
      body: {
        audioBase64: cached.base64Audio,
        mimeType: cached.mimeType,
      },
    };
  }

  const currentApiKey = process.env.GEMINI_API_KEY || '';
  const ai = getGeminiClient();
  if (!ai) {
    return {
      status: 503,
      body: {
        error: 'Chưa cấu hình GEMINI_API_KEY trên máy chủ để tạo giọng đọc AI.',
        code: 'MISSING_API_KEY',
      },
    };
  }

  if (quotaCooldown.apiKey === currentApiKey && Date.now() < quotaCooldown.until) {
    return {
      status: 429,
      body: {
        code: 'QUOTA_EXCEEDED',
        retryAfterSeconds: Math.max(1, Math.ceil((quotaCooldown.until - Date.now()) / 1000)),
        error: quotaCooldown.message,
      },
    };
  }

  try {
    let result: { base64Audio: string; mimeType: string } | null = null;

    try {
      result = await synthesizeWithInteractions(ai, cleanText, chosenVoice, stylePrompt);
    } catch (interactionErr) {
      const msg = interactionErr instanceof Error ? interactionErr.message : String(interactionErr);
      const lowerMsg = msg.toLowerCase();
      if (
        lowerMsg.includes('429') ||
        lowerMsg.includes('resource_exhausted') ||
        lowerMsg.includes('quota') ||
        lowerMsg.includes('403') ||
        lowerMsg.includes('permission_denied') ||
        lowerMsg.includes('api_key_invalid')
      ) {
        throw interactionErr;
      }
      console.warn('[TTS Interactions fallback to generateContent]', msg);
      result = await synthesizeWithGenerateContent(ai, cleanText, chosenVoice, stylePrompt);
    }

    if (!result) {
      return {
        status: 502,
        body: { error: 'Không nhận được dữ liệu âm thanh từ dịch vụ AI.' },
      };
    }

    if (ttsCache.size >= 150) {
      const oldestKey = ttsCache.keys().next().value;
      if (oldestKey) ttsCache.delete(oldestKey);
    }
    ttsCache.set(cacheKey, result);

    return {
      status: 200,
      body: {
        audioBase64: result.base64Audio,
        mimeType: result.mimeType,
      },
    };
  } catch (err: unknown) {
    const rawMessage =
      err instanceof Error ? err.message : 'Lỗi không xác định khi gọi dịch vụ giọng đọc AI.';

    const lower = rawMessage.toLowerCase();
    if (
      lower.includes('429') ||
      lower.includes('resource_exhausted') ||
      lower.includes('quota') ||
      lower.includes('rate limit')
    ) {
      const retryAfterSeconds = parseRetryAfterSeconds(rawMessage);
      const quotaMsg =
        'Đã hết hạn mức miễn phí trong ngày của mô hình giọng đọc AI (Free Tier: 10 lượt/ngày). Ứng dụng tự chuyển sang giọng đọc trình duyệt để không gián đoạn; thầy cô có thể chọn khóa API trả phí trong Settings > Secrets để tăng hạn mức.';

      quotaCooldown = {
        until: Date.now() + retryAfterSeconds * 1000,
        apiKey: currentApiKey,
        message: quotaMsg,
        retryAfterSeconds,
      };
      console.warn(`[TTS Quota Cooldown] Paused Gemini TTS calls for ${retryAfterSeconds}s due to 429.`);

      return {
        status: 429,
        body: {
          code: 'QUOTA_EXCEEDED',
          retryAfterSeconds,
          error: quotaMsg,
        },
      };
    }

    console.error('[TTS Error]', rawMessage);

    if (
      lower.includes('403') ||
      lower.includes('permission_denied') ||
      lower.includes('api_key_invalid')
    ) {
      return {
        status: 403,
        body: {
          code: 'API_KEY_INVALID',
          error:
            'Khóa API không hợp lệ hoặc chưa được cấp quyền. Thầy cô vui lòng kiểm tra lại khóa trong Settings > Secrets.',
        },
      };
    }

    return {
      status: 500,
      body: { error: `Lỗi tạo giọng đọc AI: ${rawMessage}` },
    };
  }
}
