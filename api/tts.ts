import type { IncomingMessage, ServerResponse } from 'http';
import { handleTtsSynthesisRequest } from '../lib/geminiTts';

type VercelRequest = IncomingMessage & {
  body?: unknown;
};

type VercelResponse = ServerResponse & {
  status: (code: number) => VercelResponse;
  json: (payload: unknown) => void;
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Phương thức không được hỗ trợ.' });
    return;
  }

  let parsedBody = req.body;
  if (!parsedBody) {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const raw = Buffer.concat(chunks).toString('utf-8');
    if (raw) {
      try {
        parsedBody = JSON.parse(raw);
      } catch {
        parsedBody = {};
      }
    }
  }

  const result = await handleTtsSynthesisRequest(parsedBody);
  res.status(result.status).json(result.body);
}
