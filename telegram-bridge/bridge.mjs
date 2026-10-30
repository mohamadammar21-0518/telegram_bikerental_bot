import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {fileURLToPath} from 'node:url';
import {createConversation,singleBikeCommand} from './conversation.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share'), 'MotorbikeRentalBot');
const token = (process.env.MOTORBIKE_TELEGRAM_TOKEN || fs.readFileSync(path.join(dataDir, 'telegram-token.txt'), 'utf8')).trim();
if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(token)) throw new Error('Telegram token is missing or invalid. Run scripts/configure-telegram.ps1.');
const secret = fs.readFileSync(path.join(root, 'telegram-bridge-secret.txt'), 'utf8').trim();
const statePath = path.join(dataDir, 'telegram-state.json');
fs.mkdirSync(dataDir, {recursive:true});
let state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : {offset:0,pending:null};
if (!Number.isSafeInteger(state.offset) || state.offset < 0) throw new Error('Invalid Telegram polling state');
state.conversations ??= {};

const saveState = () => {
  const temp = `${statePath}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(state), {mode:0o600});
  fs.renameSync(temp, statePath);
};
const api = async (method, body, timeoutMs=30000) => {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body), signal:AbortSignal.timeout(timeoutMs),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) {
    const error = new Error(`Telegram ${method}: ${result.description || response.status}`);
    error.retryAfter = Number(result.parameters?.retry_after || 0);
    error.telegramCode = result.error_code;
    throw error;
  }
  return result.result;
};
const replyFromN8n = async (telegramUserId, text, updateId) => {
  const response = await fetch('http://127.0.0.1:5680/webhook/motorbike-telegram-command', {
    method:'POST', headers:{'Content-Type':'application/json','x-motorbike-key':secret},
    body:JSON.stringify({telegramUserId,text,updateId}),signal:AbortSignal.timeout(45000),
  });
  if (!response.ok) throw new Error(`n8n command failed (HTTP ${response.status})`);
  const result = await response.json();
  if (!result || typeof result.reply !== 'string' || !result.reply.trim()) throw new Error('n8n returned no reply');
  const reply=result.reply.slice(0,4096);
  return {reply,authorized:!reply.startsWith('🔒 Your Telegram ID')};
};
const converse=createConversation({sessions:state.conversations,save:saveState,request:replyFromN8n});
const withTyping=async (chatId,work) => {
  const indicate=()=>{void api('sendChatAction',{chat_id:chatId,action:'typing'},5000).catch(()=>{});};
  indicate();
  const timer=setInterval(indicate,4000);
  timer.unref();
  try { return await work(); } finally { clearInterval(timer); }
};
const transcribeVoice = async voice => {
  if (!voice?.file_id || voice.duration > 60 || voice.file_size > 10_000_000) throw new Error('Voice note must be 60 seconds or shorter.');
  const file=await api('getFile',{file_id:voice.file_id},15000);
  if (!/^[A-Za-z0-9_./-]+$/.test(file.file_path || '') || String(file.file_path).includes('..')) throw new Error('Invalid Telegram voice file.');
  const response=await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`,{signal:AbortSignal.timeout(60000)});
  if (!response.ok) throw new Error('Could not download the voice note.');
  const audio=await response.arrayBuffer();
  const transcription=await fetch('http://127.0.0.1:8092/transcribe',{method:'POST',headers:{'Content-Type':'audio/ogg'},body:audio,signal:AbortSignal.timeout(180000)});
  const result=await transcription.json().catch(()=>({error:'Local voice transcription failed'}));
  if (!transcription.ok) throw new Error(result.error || 'Local voice transcription failed');
  if (typeof result.text!=='string' || !result.text.trim() || result.text.length>500) throw new Error('No clear speech was detected.');
  return result.text.trim();
};
const flushPending = async () => {
  if (!state.pending) return;
  try {
    await api('sendMessage',{chat_id:state.pending.chatId,text:state.pending.text});
  } catch (error) {
    if (error.telegramCode !== 403) throw error;
    console.error('Recipient blocked the bot; continuing with other messages.');
  }
  state.offset = Math.max(state.offset, state.pending.updateId + 1);
  state.pending = null;
  saveState();
};
const handle = async update => {
  if (!Number.isSafeInteger(update.update_id) || update.update_id < state.offset) return;
  const msg = update.message;
  if (!msg || msg.chat?.type !== 'private' || !msg.from?.id) {
    state.offset = update.update_id + 1;
    saveState();
    return;
  }
  let raw = String(msg.text ?? '').trim();
  let heard='';
  let text;
  let authorization;
  if (msg.voice) {
    try {
      authorization=await replyFromN8n(String(msg.from.id),'__authorize',String(update.update_id)+'a');
      if (!authorization.authorized) text=authorization.reply;
      else {
        raw=await withTyping(msg.chat.id,()=>transcribeVoice(msg.voice));
        heard=`🎙️ I heard: “${raw}”\n\n`;
      }
    } catch (error) {
      const message=String(error.message || error).replaceAll(token,'[redacted]');
      console.error('Voice note failed: '+message);
      text=/timeout|aborted/i.test(message)?'Voice transcription took too long. Please try a shorter voice note.':message;
    }
  }
  if (text) {
    // The voice note was rejected or its sender is not authorized.
  } else if (/^\/start(?:@\w+)?(?:\s|$)/i.test(raw)) {
    text = `🏍️ Welcome to Motorbike Rental Bot!\n\nYour Telegram ID: ${msg.from.id}\nAsk Ammar to add this ID beside your name in the Partners sheet. Then send status to check the motorbike.\n\nType naturally or send a voice note, for example: “Ravi took the bike” or “spent RM50 repairing the bike”. I’ll show what I heard, ask for missing details, and show a preview before saving.\n\nSend help for more examples.`;
  } else if (!raw) {
    text = 'Send a text command, such as status.';
  } else if (raw.length > 500) {
    text = 'Please keep the command under 500 characters.';
  } else {
    // Persist intent before sending a command that may write to the ledger.
    // A timeout or crash must not automatically repeat a payment or expense.
    state.inFlight = {updateId:update.update_id,chatId:msg.chat.id};
    saveState();
    try {
      text = heard + await withTyping(msg.chat.id,()=>converse({userId:String(msg.from.id),text:singleBikeCommand(raw),updateId:String(update.update_id),authorization}));
    } catch (error) {
      console.error('n8n could not confirm a command; automatic replay prevented.');
      text = 'I could not confirm whether that command finished. Check the sheet or use status/summary before sending it again, to avoid a duplicate record.';
    }
  }
  state.pending = {updateId:update.update_id,chatId:msg.chat.id,text};
  state.inFlight = null;
  saveState();
  await flushPending();
};

const healthServer = http.createServer((req,res) => {
  res.writeHead(req.url === '/health' ? 200 : 404, {'Content-Type':'application/json','Cache-Control':'no-store'});
  res.end(JSON.stringify(req.url === '/health' ? {ok:ready,mode:'polling'} : {error:'Not found'}));
});
let ready=false;
await new Promise((resolve,reject) => {healthServer.once('error',reject);healthServer.listen(8091,'127.0.0.1',resolve);});
await api('getMe',{},15000);
try {
  await api('setMyCommands',{commands:[
    {command:'start',description:'Show your Telegram ID and setup steps'},
    {command:'help',description:'See rental commands and natural message examples'},
    {command:'status',description:'See bikes currently out'},
    {command:'summary',description:'See this month’s totals and shares'},
  ]},15000);
} catch (error) {
  console.error('Could not update Telegram command menu; text commands still work.');
}
const webhook = await api('getWebhookInfo',{},15000);
if (webhook.url) {
  await api('deleteWebhook',{drop_pending_updates:false},15000);
  console.log('Previous Telegram webhook removed so local polling can receive messages.');
}

if (state.inFlight && !state.pending) {
  state.pending={...state.inFlight,text:'The bot restarted while processing your last command. Check the sheet or use status/summary before retrying it.'};
  state.inFlight=null;
  saveState();
}
ready=true;

console.log('Telegram bridge polling started with local AI conversation support.');
for (;;) {
  try {
    await flushPending();
    const updates = await api('getUpdates',{offset:state.offset,limit:20,timeout:20,allowed_updates:['message']},30000);
    for (const update of updates) await handle(update);
  } catch (error) {
    console.error(String(error.message || error).replaceAll(token,'[redacted]'));
    await new Promise(resolve => setTimeout(resolve,Math.max(2000,Number(error.retryAfter || 0)*1000)));
  }
}
