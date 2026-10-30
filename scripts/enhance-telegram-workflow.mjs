import fs from 'node:fs';

const file = 'deliverables/Motorbike_Rental_Telegram.json';
const basic = JSON.parse(fs.readFileSync(file,'utf8'))[0];
const advanced = JSON.parse(fs.readFileSync('deliverables/Motorbike_Rental_Telegram_Advanced.json','utf8'))[0];
if (!basic || !advanced) throw new Error('Telegram workflow files are missing');
if (basic.nodes.some(n => n.name === 'Validate booking request')) throw new Error('Workflow is already enhanced');
const source = Object.fromEntries(advanced.nodes.map(n => [n.name,n]));
const names = [
  'Read booking drafts','Read booking rentals','Validate AI booking','Can draft booking',
  'Append booking draft','Read booking confirmation','Read confirmation rentals',
  'Validate booking confirmation','Can confirm booking','Update confirmed booking','Booking reply',
];
const added = structuredClone(names.map(name => source[name]));
const byName = Object.fromEntries(added.map(n => [n.name,n]));
byName['Validate AI booking'].name = 'Validate booking request';

const prior = byName['Validate AI booking'] || byName['Validate booking request'];
const old = prior.parameters.jsCode;
const validation = old.slice(old.indexOf('const bike='));
if (!validation.includes('const existing=')) throw new Error('Booking validation source changed');
const parse = `const request=$('Authorize and parse').first().json;
const raw=request.text.trim();
let match=raw.match(/^(?:book|reserve)\\s+(?:bike\\s+)?([1-9]\\d*)\\s+(?:for\\s+)?([\\p{L}][\\p{L} .'-]{1,79}?)\\s+(today|tomorrow|\\d{4}-\\d{2}-\\d{2})\\s+(?:at\\s+)?([01]\\d|2[0-3]):([0-5]\\d)(?:\\s*(?:-|to)\\s*([01]\\d|2[0-3]):([0-5]\\d))?$/iu);
if (!match) {
  const casual=raw.match(/^([\\p{L}][\\p{L} .'-]{1,79}?)\\s+(?:booked|reserved)\\s+bike\\s+([1-9]\\d*)\\s+(today|tomorrow|\\d{4}-\\d{2}-\\d{2})\\s+(?:at\\s+)?([01]\\d|2[0-3]):([0-5]\\d)(?:\\s*(?:-|to)\\s*([01]\\d|2[0-3]):([0-5]\\d))?$/iu);
  if (casual) match=[casual[0],casual[2],casual[1],casual[3],casual[4],casual[5],casual[6],casual[7]];
}
if (!match) return [{json:{_action:'reply',reply:'Use: book bike 3 for Ravi tomorrow at 10:00-14:00 (or use YYYY-MM-DD).'}}];
const dateWord=match[3].toLowerCase();
const day=dateWord==='today'?request.date:dateWord==='tomorrow'?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.parse(request.date+'T00:00:00+08:00')+86400000)):dateWord;
const parsedStart=day+'T'+match[4]+':'+match[5];
let parsedEnd='';
if (match[6]) {
  let endDay=day;
  const endTime=match[6]+':'+match[7];
  if(endTime<=match[4]+':'+match[5]) endDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.parse(day+'T00:00:00+08:00')+86400000));
  parsedEnd=endDay+'T'+endTime;
}
const result={intent:'booking',bike:match[1],renter:match[2].trim(),start:parsedStart,end:parsedEnd};
`;
prior.parameters.jsCode = parse + validation
  .replaceAll('.map(i=>i.json)', ".map(i=>({...i.json,Start:String(i.json.Start||'').replace(' ','T'),End:String(i.json.End||'').replace(' ','T')}))")
  .replaceAll("'Partner phone':request.sender", "'Telegram ID':request.sender")
  .replace("const id='B'+request.messageId.replace(/[^A-Za-z0-9]/g,'').slice(-12);", "const id='B'+request.messageId.replace(/[^A-Za-z0-9]/g,'').slice(-12);");

byName['Append booking draft'].parameters.columns.value['Telegram ID'] = (byName['Append booking draft'].parameters.columns.value['Telegram ID'] || byName['Append booking draft'].parameters.columns.value['Partner phone']).replace('Partner phone','Telegram ID');
delete byName['Append booking draft'].parameters.columns.value['Partner phone'];
byName['Validate booking confirmation'].parameters.jsCode = byName['Validate booking confirmation'].parameters.jsCode
  .replaceAll('.map(i=>i.json)', ".map(i=>({...i.json,Start:String(i.json.Start||'').replace(' ','T'),End:String(i.json.End||'').replace(' ','T')}))")
  .replace("String(booking['Partner phone']).replace(/\\D/g,'')", "String(booking['Telegram ID']).trim().replace(/\\.0$/, '')");
byName['Booking reply'].parameters.jsCode = byName['Booking reply'].parameters.jsCode.replaceAll("$('Validate AI booking')", "$('Validate booking request')");
basic.nodes.push(...added);

const auth = basic.nodes.find(n => n.name === 'Authorize and parse');
auth.parameters.jsCode = auth.parameters.jsCode.replace(
  "} else if (!['status', 'summary'].includes(command)) {",
  "} else if (['book','reserve'].includes(command) || /\\b(?:booked|reserved)\\s+bike\\b/i.test(incoming.text)) {\n  data.command = 'book';\n} else if (!['status', 'summary'].includes(command)) {"
);
if (!auth.parameters.jsCode.includes("data.command = 'book'")) throw new Error('Booking router patch failed');
auth.parameters.jsCode = auth.parameters.jsCode.replace('expense AMOUNT REASON, status, summary.', 'expense AMOUNT REASON, book BIKE RENTER DATE TIME, confirm BOOKING_ID, status, summary.');

const router=basic.nodes.find(n => n.name === 'Route command');
for (const command of ['book','confirm']) {
  const rule=structuredClone(router.parameters.rules.values[0]);
  rule.conditions.conditions[0].rightValue=command;
  rule.outputKey=command;
  router.parameters.rules.values.push(rule);
}
const edge=node=>({node,type:'main',index:0});
const one=node=>({main:[[edge(node)]]});
router.parameters.options.fallbackOutput='extra';
basic.connections['Route command'].main.splice(6,0,[edge('Read booking drafts')],[edge('Read booking confirmation')]);
basic.connections['Read booking drafts']=one('Read booking rentals');
basic.connections['Read booking rentals']=one('Validate booking request');
basic.connections['Validate booking request']=one('Can draft booking');
basic.connections['Can draft booking']={main:[[edge('Append booking draft')],[edge('Booking reply')]]};
basic.connections['Append booking draft']=one('Booking reply');
basic.connections['Read booking confirmation']=one('Read confirmation rentals');
basic.connections['Read confirmation rentals']=one('Validate booking confirmation');
basic.connections['Validate booking confirmation']=one('Can confirm booking');
basic.connections['Can confirm booking']={main:[[edge('Update confirmed booking')],[edge('Booking reply')]]};
basic.connections['Update confirmed booking']=one('Booking reply');
basic.connections['Booking reply']=one('Reply to Telegram bridge');
const response=basic.nodes.find(n=>n.name==='Reply to Telegram bridge');
response.parameters.responseBody="={{ JSON.stringify({ reply: $json.reply || ($('Booking reply').isExecuted ? $('Booking reply').first().json.reply : '') || ($('Find open rental or status').isExecuted ? $('Find open rental or status').first().json.reply : '') || $('Authorize and parse').first().json.reply || 'Done.' }) }}";
fs.writeFileSync(file,JSON.stringify([basic],null,2));
console.log(`Enhanced Telegram workflow with booking and confirmation (${basic.nodes.length} nodes).`);
