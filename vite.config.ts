import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

function brotherLiveDevApi(): Plugin {
  return {
    name: 'brotherlive-dev-api',
    configureServer(server) {
      server.middlewares.use('/api/health', (_req, res) => {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            ok: true,
            service: 'brotherlive-dev',
            timestamp: new Date().toISOString(),
          })
        );
      });

      server.middlewares.use('/api/waitlist', (req, res, next) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body || '{}') as { name?: string; email?: string };
            const email = (parsed.email || '').trim().toLowerCase();
            if (!email || !email.includes('@')) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ ok: false, error: 'E-mail inválido.' }));
              return;
            }
            res.statusCode = 201;
            res.setHeader('Content-Type', 'application/json');
            res.end(
              JSON.stringify({
                ok: true,
                name: parsed.name || 'Amigo VIP',
                email,
              })
            );
          } catch {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: false, error: 'JSON inválido.' }));
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), brotherLiveDevApi()],
});
