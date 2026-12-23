import type { VercelRequest, VercelResponse } from '@vercel/node';
import { loadAiServerConfig } from '../../server/ai/config';
import { handleAiStatus } from '../../server/ai/handlers';

export default function handler(req: VercelRequest, res: VercelResponse): void {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed. Use GET.', code: 'METHOD_NOT_ALLOWED' });
    return;
  }

  const config = loadAiServerConfig();
  const result = handleAiStatus(config, req.headers);

  if (result.headers) {
    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
  }
  res.status(result.status).json(result.body);
}
