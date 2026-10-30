import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {BIKE,mentionsOtherBike} from '../telegram-bridge/conversation.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const page = fs.readFileSync(path.join(root, 'local-web', 'index.html'));
const key = fs.readFileSync(path.join(root, 'local-web-secret.txt'), 'utf8').trim();
const upstream = 'http://127.0.0.1:5680/webhook/motorbike-local-command';

const send = (res, status, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(status, {'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'});
  res.end(body);
};

http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/') {
    send(res, 200, page, 'text/html; charset=utf-8');
    return;
  }
  if (req.method !== 'POST' || req.url !== '/api/command') {
    send(res, 404, JSON.stringify({error: 'Not found'}));
    return;
  }
  if (req.headers.origin && req.headers.origin !== 'http://127.0.0.1:8090' && req.headers.origin !== 'http://localhost:8090') {
    send(res, 403, JSON.stringify({error: 'Invalid origin'}));
    return;
  }
  try {
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 4096) throw new Error('Request too large');
    }
    const data = JSON.parse(raw);
    const phone = String(data.phone ?? '').replace(/\D/g, '');
    const text = String(data.text ?? '').trim();
    if (!/^\d{9,15}$/.test(phone) || !text || text.length > 500) {
      send(res, 400, JSON.stringify({error: 'Enter your partner phone number and a command.'}));
      return;
    }
    if (mentionsOtherBike(text)) {
      send(res, 400, JSON.stringify({error: `This system tracks one motorbike (bike ${BIKE}). Correct the bike number and try again.`}));
      return;
    }
    const response = await fetch(upstream, {
      method: 'POST', headers: {'Content-Type': 'application/json', 'x-motorbike-key': key},
      body: JSON.stringify({phone, text}), signal: AbortSignal.timeout(30000),
    });
    const body = await response.text();
    if (!response.ok || !body.trim()) {
      send(res, 502, JSON.stringify({error: 'n8n did not finish this command. Check its latest execution for a node error.'}));
      return;
    }
    send(res, 200, body);
  } catch (error) {
    send(res, 500, JSON.stringify({error: error.message || 'Local request failed'}));
  }
}).listen(8090, '127.0.0.1', () => console.log('Motorbike local console: http://127.0.0.1:8090'));
