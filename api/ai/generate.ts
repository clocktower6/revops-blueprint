import type { VercelRequest, VercelResponse } from '@vercel/node';
import { loadAiServerConfig } from '../../server/ai/config';
import { handleAiGenerate } from '../../server/ai/handlers';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const config = loadAiServerConfig();
  const result = await handleAiGenerate(
    {
      method: req.method || 'GET',
      headers: req.headers,
      body: req.body,
      remoteAddress: req.socket?.remoteAddress,
    },
    config
  );

  if (result.headers) {
    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
  }
  res.status(result.status).json(result.body);
}
