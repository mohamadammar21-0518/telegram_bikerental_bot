import fs from 'node:fs/promises';

const path = './deliverables/Motorbike_Rental_WhatsApp.json';
const w = JSON.parse(await fs.readFile(path, 'utf8'));
const node = name => w.nodes.find(n => n.name === name);
const edge = name => ({node:name,type:'main',index:0});
const added = ['Read ride availability','Prepare ride command','Tracking session service','Reply to ride command','Check partner ride','Apply partner ride guard'];
w.nodes = w.nodes.filter(n => !added.includes(n.name));
for (const name of added) delete w.connections[name];
let parser = node('Authorize and parse').parameters.jsCode;
if (!parser.includes("['take', 'finish', 'trip'].includes(command)")) {
  parser = parser.replace("if (command === 'out') {", `if (['take', 'finish', 'trip'].includes(command)) {
  if (parts.length !== 1 || !/^[1-9]\\d*$/.test(parts[0])) return fail('Use: ' + command + ' BIKE');
  data.bike = parts[0];
} else if (command === 'out') {`);
  parser = parser.replace('Commands: out, in, rent, expense, status, summary', 'Commands: out, in, rent, expense, status, summary, take, finish, trip');
}
node('Authorize and parse').parameters.jsCode = parser;
node('Normalize message').parameters.jsCode = `const v=$json;
const msg=v.messages?.[0] ?? v.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
if (!msg || msg.type !== 'text' || !msg.text?.body) return [];
const sender=String(msg.from || '').replace(/\\D/g,'');
if (!sender || !msg.id) return [];
const now=new Date();
const local=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
return [{json:{sender,text:msg.text.body.trim(),messageId:msg.id,receivedAt:now.toISOString(),date:local.slice(0,10),time:local.slice(11,16)}}];`;
const route = node('Route command');
route.parameters.rules.values = route.parameters.rules.values.filter(r => !['take','finish','trip'].includes(r.outputKey));
for (const command of ['take','finish','trip']) {
  const rule=structuredClone(route.parameters.rules.values[0]);
  rule.outputKey=command;
  rule.conditions.conditions[0].rightValue=command;
  route.parameters.rules.values.push(rule);
}
w.connections['Route command'].main = ['Read rentals','Read rentals','Read rentals','Append expense','Read rentals','Read summary rentals','Read ride availability','Read ride availability','Read ride availability','Send WhatsApp reply'].map(n=>[edge(n)]);
const code = (id,name,jsCode,position) => ({id,name,type:'n8n-nodes-base.code',typeVersion:2,parameters:{jsCode},position});
const http = (id,name,endpoint,jsonBody,position) => ({id,name,type:'n8n-nodes-base.httpRequest',typeVersion:4.2,position,
  parameters:{method:'POST',url:'http://tracking:8090/'+endpoint,authentication:'genericCredentialType',genericAuthType:'httpHeaderAuth',sendBody:true,specifyBody:'json',jsonBody,options:{timeout:15000}},
  notes:'Select an HTTP Header Auth credential: X-Tracking-Key = TRACKING_SECRET. Never put this secret in the webpage.',notesInFlow:true});
const read=structuredClone(node('Read rentals'));
Object.assign(read,{id:'track-read-rentals',name:'Read ride availability',position:[0,900],alwaysOutputData:true,executeOnce:true});
w.nodes.push(read,
  code('track-prepare','Prepare ride command',`const request=$('Authorize and parse').first().json;
return [{json:{request,openBikes:$input.all().map(i=>i.json).filter(r=>r.Bike && !r.End).map(r=>String(r.Bike))}}];`,[240,900]),
  http('track-command','Tracking session service','command','={{$json}}',[480,900]),
  code('track-reply','Reply to ride command',"return [{json:{reply:$json.reply || 'Tracking unavailable. Please try again.'}}];",[720,900]),
  http('track-guard','Check partner ride','command',"={{ {request: $('Authorize and parse').first().json} }}",[270,380]),
  code('track-apply','Apply partner ride guard',`const result=$json;
const request=$('Find open rental or status').first().json;
if (request.command === 'status') return [{json:{...request,reply:request.reply+'\\n'+result.reply}}];
return [{json:result.allowed ? request : {...request,_action:'reply',reply:result.reply}}];`,[480,380])
);
w.connections['Read ride availability']={main:[[edge('Prepare ride command')]]};
w.connections['Prepare ride command']={main:[[edge('Tracking session service')]]};
w.connections['Tracking session service']={main:[[edge('Reply to ride command')]]};
w.connections['Reply to ride command']={main:[[edge('Send WhatsApp reply')]]};
// Only out/rent/status need a ride guard; returns keep the original rental update path.
const gateName='Needs partner ride guard';
w.nodes=w.nodes.filter(n=>n.name!==gateName);
w.nodes.push({id:'track-gate',name:gateName,type:'n8n-nodes-base.if',typeVersion:2.2,position:[100,380],parameters:{conditions:{options:{typeValidation:'strict',version:2},conditions:[{leftValue:"={{['out','rent','status'].includes($json.command)}}",rightValue:true,operator:{type:'boolean',operation:'true',singleValue:true}}],combinator:'and'},options:{}}});
w.connections['Find open rental or status']={main:[[edge(gateName)]]};
w.connections[gateName]={main:[[edge('Check partner ride')],[edge('Needs rental update')]]};
w.connections['Check partner ride']={main:[[edge('Apply partner ride guard')]]};
w.connections['Apply partner ride guard']={main:[[edge('Needs rental update')]]};
// Google Sheets writes replace incoming data: explicitly recover the correct reply without evaluating an unexecuted branch.
node('Send WhatsApp reply').parameters.textBody = `={{ $json.reply || ($('Apply partner ride guard').isExecuted ? $('Apply partner ride guard').first().json.reply : '') || ($('Find open rental or status').isExecuted ? $('Find open rental or status').first().json.reply : '') || $('Authorize and parse').first().json.reply }}`;
for (const n of w.nodes.filter(n=>n.type==='n8n-nodes-base.googleSheets' && (!n.parameters.operation || n.parameters.operation==='read'))) {
  n.alwaysOutputData=true;
  n.executeOnce=true;
}
node('Find open rental or status').parameters.jsCode = node('Find open rental or status').parameters.jsCode
  .replace('const rows = $input.all().map(i => i.json);','const rows = $input.all().map(i => i.json).filter(r => r.Bike);')
  .replace('${open.Start}:00`','${open.Start}:00+08:00`');
w.active=false;
// Session URLs and positions must not be retained in execution history.
w.settings={...w.settings,saveDataErrorExecution:'none',saveDataSuccessExecution:'none',saveManualExecutions:false,saveExecutionProgress:false};
await fs.writeFile(path,JSON.stringify(w,null,2)+'\n');

const forward=http('track-forward','Validate and store tracking event','event',"={{$json.body}}",[240,0]);
forward.parameters.sendHeaders=true;
forward.parameters.headerParameters={parameters:[{name:'X-Ride-Token',value:"={{$json.headers['x-ride-token'] || ''}}"}]};
forward.parameters.options.response={response:{fullResponse:true,neverError:true,responseFormat:'json'}};
const tracking={name:'Motorbike Rental - Tracking Events',active:false,nodes:[
  {id:'track-webhook',name:'Tracking event',type:'n8n-nodes-base.webhook',typeVersion:2,position:[0,0],webhookId:'motorbike-tracking-events',parameters:{httpMethod:'POST',path:'bike-tracking',responseMode:'responseNode',options:{allowedOrigins:'https://YOUR-PROJECT.pages.dev'}}},
  forward,
  {id:'track-response',name:'Return tracking result',type:'n8n-nodes-base.respondToWebhook',typeVersion:1.4,position:[480,0],parameters:{respondWith:'json',responseBody:'={{$json.body}}',options:{responseCode:'={{$json.statusCode}}',responseHeaders:{entries:[{name:'Cache-Control',value:'no-store'}]}}}}
],connections:{'Tracking event':{main:[[edge('Validate and store tracking event')]]},'Validate and store tracking event':{main:[[edge('Return tracking result')]]}},settings:{executionOrder:'v1',timezone:'Asia/Kuala_Lumpur',saveDataErrorExecution:'none',saveDataSuccessExecution:'none',saveManualExecutions:false,saveExecutionProgress:false},pinData:{}};
await fs.writeFile('./deliverables/Motorbike_Rental_Tracking.json',JSON.stringify(tracking,null,2)+'\n');
console.log('Enhanced command workflow and tracking webhook generated.');
