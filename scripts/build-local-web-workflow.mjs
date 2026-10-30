import fs from 'node:fs';
import crypto from 'node:crypto';

const source = JSON.parse(fs.readFileSync('backups/live-workflows-after-2026-10-26.json', 'utf8'));
const original = source.find(w => w.name === 'Motorbike Rental - WhatsApp Commands');
if (!original) throw new Error('Saved WhatsApp workflow missing');

const keep = new Set([
  'WhatsApp Trigger', 'Normalize message', 'Read partners', 'Authorize and parse',
  'Route command', 'Read rentals', 'Find open rental or status', 'Needs rental update',
  'Needs OUT append', 'Needs complete append', 'Append OUT rental',
  'Append complete rental', 'Update rental', 'Append expense',
  'Read summary rentals', 'Read summary expenses', 'Read summary adjustments',
  'Read summary settings', 'Calculate live summary', 'Send WhatsApp reply',
]);
const nodes = structuredClone(original.nodes.filter(n => keep.has(n.name)));
const byName = Object.fromEntries(nodes.map(n => [n.name, n]));
const secret = fs.existsSync('local-web-secret.txt')
  ? fs.readFileSync('local-web-secret.txt', 'utf8').trim()
  : crypto.randomBytes(24).toString('hex');
byName['WhatsApp Trigger'].name = 'Local browser request';
byName['WhatsApp Trigger'].type = 'n8n-nodes-base.webhook';
byName['WhatsApp Trigger'].typeVersion = 2;
byName['WhatsApp Trigger'].parameters = {
  httpMethod: 'POST', path: 'motorbike-local-command',
  responseMode: 'responseNode', options: {},
};
byName['Normalize message'].parameters.jsCode = `const v=$json.body ?? {};
const key=String($json.headers?.['x-motorbike-key'] ?? '');
if (key !== '${secret}') return [];
const sender=String(v.phone ?? '').replace(/\\D/g,'');
const text=String(v.text ?? '').trim();
if (!sender || !text) return [];
const now=new Date();
const local=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
return [{json:{sender,text,messageId:crypto.randomUUID?.() ?? String(Date.now()),receivedAt:now.toISOString(),date:local.slice(0,10),time:local.slice(11,16)}}];`;
// n8n's Code sandbox does not expose Node's crypto module.
byName['Normalize message'].parameters.jsCode = byName['Normalize message'].parameters.jsCode.replace("crypto.randomUUID?.() ?? String(Date.now())", "String(Date.now())");
byName['Authorize and parse'].parameters.jsCode = byName['Authorize and parse'].parameters.jsCode.replace(
  "data.command = 'ai';",
  "data.command = 'help'; data.reply = 'Commands: out BIKE RENTER, in BIKE AMOUNT, rent BIKE RENTER HH:MM-HH:MM AMOUNT, expense AMOUNT REASON, status, summary.';"
);
byName['Route command'].parameters.rules.values = byName['Route command'].parameters.rules.values.slice(0, 6);
byName['Send WhatsApp reply'].name = 'Reply to local browser';
byName['Send WhatsApp reply'].type = 'n8n-nodes-base.respondToWebhook';
byName['Send WhatsApp reply'].typeVersion = 1.1;
byName['Send WhatsApp reply'].parameters = {
  respondWith: 'json',
  responseBody: "={{ JSON.stringify({ reply: $json.reply || ($('Find open rental or status').isExecuted ? $('Find open rental or status').first().json.reply : '') || $('Authorize and parse').first().json.reply || 'Done.' }) }}",
  options: { responseHeaders: { entries: [{ name: 'Content-Type', value: 'application/json' }] } },
};

const link = node => ({node, type:'main', index:0});
const single = node => ({main:[[link(node)]]});
const connections = {
  'Local browser request': single('Normalize message'),
  'Normalize message': single('Read partners'),
  'Read partners': single('Authorize and parse'),
  'Authorize and parse': single('Route command'),
  'Route command': {main:[
    [link('Read rentals')], [link('Read rentals')], [link('Read rentals')],
    [link('Append expense')], [link('Read rentals')], [link('Read summary rentals')],
    [link('Reply to local browser')],
  ]},
  'Read rentals': single('Find open rental or status'),
  'Find open rental or status': single('Needs rental update'),
  'Needs rental update': {main:[[link('Update rental')],[link('Needs OUT append')]]},
  'Needs OUT append': {main:[[link('Append OUT rental')],[link('Needs complete append')]]},
  'Needs complete append': {main:[[link('Append complete rental')],[link('Reply to local browser')]]},
  'Append OUT rental': single('Reply to local browser'),
  'Append complete rental': single('Reply to local browser'),
  'Update rental': single('Reply to local browser'),
  'Append expense': single('Reply to local browser'),
  'Read summary rentals': single('Read summary expenses'),
  'Read summary expenses': single('Read summary adjustments'),
  'Read summary adjustments': single('Read summary settings'),
  'Read summary settings': single('Calculate live summary'),
  'Calculate live summary': single('Reply to local browser'),
};
const workflow = {
  id: 'MotorbikeLocalWebV1', name: 'Motorbike Rental - Local Browser Commands',
  active: false, nodes, connections, settings: {...original.settings,
    saveExecutionProgress:false, saveManualExecutions:false, saveDataSuccessExecution:'none',
    saveDataErrorExecution:'none'},
};
fs.writeFileSync('deliverables/Motorbike_Rental_Local_Browser.json', JSON.stringify([workflow], null, 2));
fs.writeFileSync('local-web-secret.txt', secret + '\n');
console.log(`Built local workflow with ${nodes.length} nodes. Secret saved in local-web-secret.txt.`);
