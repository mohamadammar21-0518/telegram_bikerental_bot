import fs from 'node:fs';

const key=fs.readFileSync('telegram-bridge-secret.txt','utf8').trim();
const reply=await fetch('http://127.0.0.1:5680/webhook/motorbike-telegram-test-command',{
  method:'POST',headers:{'Content-Type':'application/json','x-motorbike-key':key},
  body:JSON.stringify({telegramUserId:'999999999',text:'book bike 978001 for Ravi tomorrow at 10:00-14:00',updateId:Date.now()}),
  signal:AbortSignal.timeout(45000),
});
console.log('HTTP',reply.status,'body',JSON.stringify((await reply.text()).slice(0,1000)));
