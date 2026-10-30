import fs from 'node:fs';

const source = JSON.parse(fs.readFileSync('backups/final-workflows-2026-10-27.json','utf8'));
const original = source.find(w => w.name === 'Motorbike Rental - Month End Settlement');
if (!original) throw new Error('Month-end workflow missing');
const workflow = structuredClone(original);
workflow.id = 'MotorbikeTelegramSettlementV1';
workflow.name = 'Motorbike Rental - Telegram Month End Settlement';
workflow.active = false;
const byName = Object.fromEntries(workflow.nodes.map(node => [node.name,node]));
byName['Calculate settlement'].parameters.jsCode = byName['Calculate settlement'].parameters.jsCode
  .replace("Phone: String(partner.Phone || '').replace(/\\D/g, ''),", "'Telegram ID': String(partner['Telegram ID'] || '').trim().replace(/\\.0$/, ''),")
  .replace('if (existing.length) return [];', '')
  .replace(/\}\);\s*$/, "}).filter(item => !existing.some(row => row.Partner === item.json.Partner));");
byName['Has partner phone'].name = 'Has partner Telegram ID';
byName['Has partner phone'].parameters.conditions.conditions[0].leftValue = "={{$('Calculate settlement').item.json['Telegram ID'] !== ''}}";
byName['Message partner'].name = 'Message partner on Telegram';
byName['Message partner'].type = 'n8n-nodes-base.telegram';
byName['Message partner'].typeVersion = 1.2;
byName['Message partner'].parameters = {
  resource:'message', operation:'sendMessage',
  chatId:"={{$('Calculate settlement').item.json['Telegram ID']}}",
  text:"={{$('Calculate settlement').item.json.reply}}",
  additionalFields:{appendAttribution:false},
};
delete byName['Message partner'].credentials;
workflow.connections = Object.fromEntries(Object.entries(workflow.connections).map(([from,value]) => [
  from === 'Has partner phone' ? 'Has partner Telegram ID' : from,
  {main:value.main.map(branch => branch.map(edge => ({...edge,node:edge.node === 'Has partner phone' ? 'Has partner Telegram ID' : edge.node === 'Message partner' ? 'Message partner on Telegram' : edge.node})))},
]));
workflow.settings = {...workflow.settings,saveDataSuccessExecution:'none',saveDataErrorExecution:'none'};
fs.writeFileSync('deliverables/Motorbike_Rental_Telegram_Month_End.json',JSON.stringify([workflow],null,2));
console.log('Built Telegram month-end settlement workflow.');
