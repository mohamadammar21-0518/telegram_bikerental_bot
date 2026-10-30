import fs from 'node:fs';
import crypto from 'node:crypto';

const source = JSON.parse(fs.readFileSync('deliverables/Motorbike_Rental_Local_Browser.json', 'utf8'))[0];
if (!source?.nodes?.length) throw new Error('Local browser workflow is missing');

const secretPath = 'telegram-bridge-secret.txt';
const secret = fs.existsSync(secretPath)
  ? fs.readFileSync(secretPath, 'utf8').trim()
  : crypto.randomBytes(32).toString('hex');
if (!/^[0-9a-f]{64}$/.test(secret)) throw new Error('Invalid Telegram bridge secret');
if (!fs.existsSync(secretPath)) fs.writeFileSync(secretPath, `${secret}\n`, {mode: 0o600});

const workflow = structuredClone(source);
workflow.id = 'MotorbikeTelegramV1';
workflow.name = 'Motorbike Rental - Telegram Commands';
workflow.active = false;
workflow.nodes.find(n => n.name === 'Local browser request').name = 'Telegram bridge request';
const trigger = workflow.nodes.find(n => n.name === 'Telegram bridge request');
trigger.parameters.path = 'motorbike-telegram-command';
trigger.webhookId = crypto.randomUUID();

const normalize = workflow.nodes.find(n => n.name === 'Normalize message');
normalize.parameters.jsCode = `const v=$json.body ?? {};
const key=String($json.headers?.['x-motorbike-key'] ?? '');
if (key !== '${secret}') return [];
const sender=String(v.telegramUserId ?? '').trim();
const text=String(v.text ?? '').trim().replace(/^\\/([a-z]+)(?:@[A-Za-z0-9_]+)?(?=\\s|$)/i,'$1');
if (!/^\\d{1,20}$/.test(sender) || !text || text.length > 500) return [];
const now=new Date();
const local=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
return [{json:{sender,text,messageId:String(v.updateId ?? ''),receivedAt:now.toISOString(),date:local.slice(0,10),time:local.slice(11,16)}}];`;

const authorize = workflow.nodes.find(n => n.name === 'Authorize and parse');
authorize.parameters.jsCode = authorize.parameters.jsCode
  .replace("const cleanPhone = value => String(value ?? '').replace(/\\D/g, '');\nconst partner = partners.find(p => cleanPhone(p.Phone) === incoming.sender);\n\n// Unknown numbers are deliberately ignored.\nif (!partner) return [];",
    "const cleanId = value => String(value ?? '').trim().replace(/\\.0$/, '');\nconst partner = partners.find(p => cleanId(p['Telegram ID']) === incoming.sender);\nif (!partner) return [{json:{...incoming,command:'help',reply:`Access is not enabled for Telegram ID ${incoming.sender}. Ask the sheet owner to add this ID to your row in Partners.`}}];")
  .replace('partnerPhone: incoming.sender', 'partnerTelegramId: incoming.sender');
if (!authorize.parameters.jsCode.includes("p['Telegram ID']")) throw new Error('Partner authorization patch failed');

workflow.nodes.find(n => n.name === 'Reply to local browser').name = 'Reply to Telegram bridge';
const renames = {'Local browser request':'Telegram bridge request','Reply to local browser':'Reply to Telegram bridge'};
workflow.connections = Object.fromEntries(Object.entries(workflow.connections).map(([from, value]) => [
  renames[from] || from,
  {main:value.main.map(branch => branch.map(edge => ({...edge,node:renames[edge.node] || edge.node})))},
]));

fs.writeFileSync('deliverables/Motorbike_Rental_Telegram.json', JSON.stringify([workflow], null, 2));
console.log(`Built Telegram workflow with ${workflow.nodes.length} nodes.`);
