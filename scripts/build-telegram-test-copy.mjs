import fs from 'node:fs';
import crypto from 'node:crypto';

const workflow = structuredClone(JSON.parse(fs.readFileSync('deliverables/Motorbike_Rental_Telegram.json','utf8'))[0]);
workflow.id='MotorbikeTelegramTestV1';
workflow.name='Motorbike Rental - Telegram Test Copy';
workflow.active=false;
workflow.settings.saveDataErrorExecution='all';
workflow.settings.saveDataSuccessExecution='all';
const trigger=workflow.nodes.find(n=>n.type==='n8n-nodes-base.webhook');
trigger.parameters.path='motorbike-telegram-test-command';
trigger.webhookId=crypto.randomUUID();
for(const node of workflow.nodes)if(node.type==='n8n-nodes-base.googleSheets')node.parameters.documentId.value='1PFFNwjcMqm3dLKf5cqSX0iLpXx7pSkJPdhCCAaM9f0Y';
fs.writeFileSync('backups/telegram-test-copy.json',JSON.stringify([workflow],null,2));
console.log('Built isolated Telegram test workflow.');
