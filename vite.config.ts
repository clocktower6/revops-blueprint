import { defineConfig, loadEnv, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import type { IncomingMessage, ServerResponse } from 'node:http';

function readJsonBody(req: IncomingMessage, maxBytes = 64 * 1024): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers?: Record<string, string>
): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (headers) {
    for (const [k, v] of Object.entries(headers)) {
      res.setHeader(k, v);
    }
  }
  res.end(JSON.stringify(body));
}

function localAiApiPlugin(): Plugin {
  return {
    name: 'revops-local-ai-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split('?')[0];
        if (
          url !== '/api/ai/status' &&
          url !== '/api/ai/session' &&
          url !== '/api/ai/generate'
        ) {
          next();
          return;
        }

        try {
          const env = { ...process.env, ...loadEnv(server.config.mode, process.cwd(), '') };
          const [
            { loadAiServerConfig },
            { handleAiStatus, handleAiSession, handleAiGenerate },
          ] = await Promise.all([
            server.ssrLoadModule('/server/ai/config.ts'),
            server.ssrLoadModule('/server/ai/handlers.ts'),
          ]);
          const config = loadAiServerConfig(env);

          if (url === '/api/ai/status') {
            if (req.method !== 'GET') {
              sendJson(res, 405, {
                error: 'Method not allowed. Use GET.',
                code: 'METHOD_NOT_ALLOWED',
              });
              return;
            }
            const result = handleAiStatus(config, req.headers);
            sendJson(res, result.status, result.body, result.headers);
            return;
          }

          let body: unknown = {};
          if (req.method === 'POST') {
            try {
              body = await readJsonBody(req);
            } catch (err) {
              const msg = err instanceof Error ? err.message : 'INVALID_JSON';
              if (msg === 'PAYLOAD_TOO_LARGE') {
                sendJson(res, 413, {
                  error: 'Request payload too large.',
                  code: 'PAYLOAD_TOO_LARGE',
                });
                return;
              }
              sendJson(res, 400, {
                error: 'Request body must be valid JSON.',
                code: 'INVALID_REQUEST',
              });
              return;
            }
          }

          const handlerFn = url === '/api/ai/session' ? handleAiSession : handleAiGenerate;
          const result = await handlerFn(
            {
              method: req.method || 'GET',
              headers: req.headers,
              body,
              remoteAddress: req.socket?.remoteAddress,
            },
            config
          );
          sendJson(res, result.status, result.body, result.headers);
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Local AI middleware error.';
          sendJson(res, 500, { error: message, code: 'INTERNAL_ERROR' });
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localAiApiPlugin()],
  server: {
    port: 5173,
  },
});
