import fs from 'node:fs';
import crypto from 'node:crypto';

const sources = JSON.parse(fs.readFileSync('backups/final-workflows-2026-10-27.json','utf8'));
const original = sources.find(w => w.name === 'Motorbike Rental - WhatsApp Commands');
const basic = JSON.parse(fs.readFileSync('deliverables/Motorbike_Rental_Telegram.json','utf8'))[0];
if (!original || !basic) throw new Error('Required workflows are missing');
const workflow = structuredClone(original);
workflow.id = 'MotorbikeTelegramAdvancedV1';
workflow.name = 'Motorbike Rental - Telegram AI and Tracking (optional)';
workflow.active = false;
const byName = Object.fromEntries(workflow.nodes.map(n => [n.name,n]));
const basicByName = Object.fromEntries(basic.nodes.map(n => [n.name,n]));
byName['WhatsApp Trigger'].name = 'Telegram bridge request';
byName['WhatsApp Trigger'].type = 'n8n-nodes-base.webhook';
byName['WhatsApp Trigger'].typeVersion = 2;
byName['WhatsApp Trigger'].webhookId = crypto.randomUUID();
byName['WhatsApp Trigger'].parameters = {httpMethod:'POST',path:'motorbike-telegram-advanced-command',responseMode:'responseNode',options:{}};
delete byName['WhatsApp Trigger'].credentials;
byName['Normalize message'].parameters = structuredClone(basicByName['Normalize message'].parameters);
const authorize = byName['Authorize and parse'];
authorize.parameters.jsCode = authorize.parameters.jsCode
  .replace("const cleanPhone = value => String(value ?? '').replace(/\\D/g, '');\nconst partner = partners.find(p => cleanPhone(p.Phone) === incoming.sender);\n\n// Unknown numbers are deliberately ignored.\nif (!partner) return [];",
    "const cleanId = value => String(value ?? '').trim().replace(/\\.0$/, '');\nconst partner = partners.find(p => cleanId(p['Telegram ID']) === incoming.sender);\nif (!partner) return [{json:{...incoming,command:'help',reply:`Access is not enabled for Telegram ID ${incoming.sender}. Ask the sheet owner to add this ID to your row in Partners.`}}];")
  .replace('partnerPhone: incoming.sender','partnerTelegramId: incoming.sender');
if (!authorize.parameters.jsCode.includes("p['Telegram ID']")) throw new Error('Telegram authorization patch failed');
byName['Send WhatsApp reply'].name = 'Reply to Telegram bridge';
byName['Send WhatsApp reply'].type = 'n8n-nodes-base.respondToWebhook';
byName['Send WhatsApp reply'].typeVersion = 1.1;
byName['Send WhatsApp reply'].parameters = {
  respondWith:'json',
  responseBody:"={{ JSON.stringify({ reply: $json.reply || ($('Apply partner ride guard').isExecuted ? $('Apply partner ride guard').first().json.reply : '') || ($('Find open rental or status').isExecuted ? $('Find open rental or status').first().json.reply : '') || $('Authorize and parse').first().json.reply || 'Done.' }) }}",
  options:{responseHeaders:{entries:[{name:'Content-Type',value:'application/json'}]}},
};
delete byName['Send WhatsApp reply'].credentials;
const renames = {'WhatsApp Trigger':'Telegram bridge request','Send WhatsApp reply':'Reply to Telegram bridge'};
workflow.connections = Object.fromEntries(Object.entries(workflow.connections).map(([from,value]) => [
  renames[from] || from,
  {main:value.main.map(branch => branch.map(edge => ({...edge,node:renames[edge.node] || edge.node})))},
]));
workflow.settings = {...workflow.settings,saveDataSuccessExecution:'none',saveDataErrorExecution:'none'};
// Bookings now identifies the requester by Telegram ID.
for (const node of workflow.nodes) {
  node.parameters = JSON.parse(JSON.stringify(node.parameters).replaceAll('Partner phone','Telegram ID'));
  if (['Validate AI booking','Validate booking confirmation'].includes(node.name)) {
    node.parameters.jsCode = node.parameters.jsCode.replaceAll('.map(i=>i.json)', ".map(i=>({...i.json,Start:String(i.json.Start||'').replace(' ','T'),End:String(i.json.End||'').replace(' ','T')}))");
  }
}
fs.writeFileSync('deliverables/Motorbike_Rental_Telegram_Advanced.json',JSON.stringify([workflow],null,2));
console.log(`Built optional advanced Telegram workflow with ${workflow.nodes.length} nodes.`);
