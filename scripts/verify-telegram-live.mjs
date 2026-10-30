import fs from 'node:fs';

const secret = fs.readFileSync('telegram-bridge-secret.txt','utf8').trim();
const response = await fetch('http://127.0.0.1:5680/webhook/motorbike-telegram-command',{
  method:'POST',headers:{'Content-Type':'application/json','x-motorbike-key':secret},
  body:JSON.stringify({telegramUserId:'888888888',text:'status',updateId:0}),
  signal:AbortSignal.timeout(30000),
});
if (!response.ok) throw new Error(`Live Telegram webhook HTTP ${response.status}`);
const result = await response.json();
if (!/^🔒 Your Telegram ID/.test(String(result.reply || ''))) throw new Error('Unknown Telegram ID was not denied');
console.log('Live Telegram webhook is active and blocks an unknown ID.');
