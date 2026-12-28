import { createServer } from 'node:http';
import { evaluate, FlagStore } from './index.js';

const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };

export function createFlagServer(store, adminKey) {
  if (!adminKey) throw new Error('ADMIN_KEY is required');
  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { status: 'ok' });
    if (req.method === 'GET' && url.pathname === '/evaluate') {
      const flag = store.flags.get(url.searchParams.get('key'));
      if (!flag) return send(res, 404, { error: 'flag not found' });
      return send(res, 200, { key: flag.key, ...evaluate(flag, { userId: url.searchParams.get('user'), tenantId: url.searchParams.get('tenant') }) });
    }
    if (req.headers.authorization !== `Bearer ${adminKey}`) return send(res, 401, { error: 'unauthorized' });
    if (req.method === 'GET' && url.pathname === '/flags') return send(res, 200, { flags: store.list() });
    if (req.method === 'PUT' && url.pathname.startsWith('/flags/')) {
      try {
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 100_000) return send(res, 413, { error: 'body too large' });
        }
        const flag = JSON.parse(body);
        if (flag.key !== url.pathname.slice('/flags/'.length)) return send(res, 400, { error: 'key mismatch' });
        return send(res, 200, { flag: await store.put(flag) });
      } catch (error) { return send(res, 400, { error: error.message }); }
    }
    return send(res, 404, { error: 'not found' });
  });
}

if (process.argv[1]?.endsWith('server.js')) {
  const store = await new FlagStore(process.env.DATA_FILE ?? './data/flags.json').load();
  createFlagServer(store, process.env.ADMIN_KEY).listen(Number(process.env.PORT ?? 3000), '127.0.0.1', () => console.log('Flag service ready'));
}
