// Stand-ins for Telegram and ClickUp, so test-webhooks.mjs can run the whole n8n path with no real
// accounts. Not used outside tests. Run: node n8n/mock-services.mjs   (listens on :8089)
//   POST /bot<token>/sendMessage  records the message
//   POST /list/<id>/task          records the task and returns an id. A name containing [FAIL] gets a 400.
//   GET /_log                     everything recorded, in order
//   DELETE /_log                  clear it
import { createServer } from 'node:http';

const log = [];
let nextId = 1000;

createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : {};
  const send = (status, data) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
  const url = new URL(req.url, 'http://mock');

  if (url.pathname === '/_log') {
    if (req.method === 'DELETE') log.length = 0;
    return send(200, log);
  }
  if (/^\/bot[^/]+\/sendMessage$/.test(url.pathname)) {
    log.push({ kind: 'telegram', chatId: String(body.chat_id), text: body.text });
    return send(200, { ok: true, result: { message_id: nextId++ } });
  }
  const task = url.pathname.match(/^\/list\/(\d+)\/task$/);
  if (task && req.method === 'POST') {
    if (!req.headers.authorization) return send(401, { err: 'Token missing' });
    if (String(body.name).includes('[FAIL]')) return send(400, { err: 'rejected by the mock', ECODE: 'MOCK_001' });
    const id = `mock${nextId++}`;
    log.push({ kind: 'clickup', listId: task[1], id, name: body.name, parent: body.parent ?? null, points: body.points ?? null, tags: body.tags });
    return send(200, { id, url: `https://app.clickup.com/t/${id}` });
  }
  send(404, { error: 'not found' });
}).listen(8089, '0.0.0.0', () => console.log('mock services on :8089'));
