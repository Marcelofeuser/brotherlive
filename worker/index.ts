export interface Env {
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
}

interface WaitlistPayload {
  name?: string;
  email?: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return Response.json(
        {
          ok: true,
          service: 'brotherlive',
          domain: 'brotherlive.app',
          timestamp: new Date().toISOString(),
        },
        { status: 200 }
      );
    }

    if (url.pathname === '/api/waitlist' && request.method === 'POST') {
      try {
        const body = (await request.json()) as WaitlistPayload;
        const email = (body.email || '').trim().toLowerCase();
        const name = (body.name || 'Amigo VIP').trim();

        if (!email || !email.includes('@')) {
          return Response.json({ ok: false, error: 'E-mail inválido.' }, { status: 400 });
        }

        console.log(JSON.stringify({ event: 'waitlist_signup', name, email, ts: new Date().toISOString() }));

        return Response.json(
          {
            ok: true,
            name,
            email,
            message: 'Cadastro na Lista VIP confirmado.',
          },
          { status: 201 }
        );
      } catch {
        return Response.json({ ok: false, error: 'Payload inválido.' }, { status: 400 });
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('BrotherLive Worker online.', { status: 200 });
  },
};
