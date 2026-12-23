/** The web part: serves the page, checks the passcode, and passes requests on to the run they belong to. */
import type { Env } from './run';
import { SITES } from './site';
export { Run } from './run';

const json = (x: unknown, status = 200) => Response.json(x, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

/** Compares without giving away how much of the passcode was right. */
async function samePasscode(given: string, real: string) {
  const [a, b] = await Promise.all([given, real].map((x) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(x))));
  return (crypto.subtle as unknown as { timingSafeEqual(a: ArrayBuffer, b: ArrayBuffer): boolean }).timingSafeEqual(a, b);
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    // Without a passcode anyone on the internet could start runs, so the app stays locked until there is one.
    if (!env.APP_PASSCODE || env.APP_PASSCODE.length < 12) return json({ error: 'setup', message: 'The app isn\'t set up yet. In Cloudflare, add a secret named APP_PASSCODE with at least 12 characters, then reload this page.' }, 503);
    if (!await samePasscode(request.headers.get('x-passcode') ?? '', env.APP_PASSCODE)) return json({ error: 'passcode', message: 'That passcode isn\'t right.' }, 401);

    if (request.method === 'GET' && url.pathname === '/api/sites') return json(SITES.map(({ key, about, signIn, realRecords }) => ({ key, about, signIn, realRecords })));
    if (request.method === 'POST' && url.pathname === '/api/runs') {
      const body = await request.json<{ site?: string; roles?: string[] }>().catch(() => ({} as { site?: string; roles?: string[] }));
      const id = crypto.randomUUID();
      const { error } = await env.RUNS.get(env.RUNS.idFromName(id)).start(String(body.site ?? ''), Array.isArray(body.roles) ? body.roles.map(String).slice(0, 20) : []);
      return error ? json({ error: 'run', message: error }, 400) : json({ id });
    }
    const m = url.pathname.match(/^\/api\/runs\/([0-9a-f-]{36})(?:\/(window|stop))?$/);
    if (m) {
      const run = env.RUNS.get(env.RUNS.idFromName(m[1]));
      if (request.method === 'GET' && !m[2]) { const s = await run.status(); return s ? json(s) : json({ error: 'gone', message: 'That report isn\'t here any more. Reports are kept for 30 days.' }, 404); }
      if (request.method === 'POST' && m[2] === 'window') return json(await run.signInWindow());
      if (request.method === 'POST' && m[2] === 'stop') { await run.stop(); return json(await run.status()); }
    }
    return json({ error: 'missing', message: 'Not found.' }, 404);
  },
} satisfies ExportedHandler<Env>;
