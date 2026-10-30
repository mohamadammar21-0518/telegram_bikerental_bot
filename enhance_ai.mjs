import fs from 'node:fs/promises';

const path = './deliverables/Motorbike_Rental_WhatsApp.json';
const w = JSON.parse(await fs.readFile(path, 'utf8'));
const byName = name => w.nodes.find(n => n.name === name);
const edge = node => ({node,type:'main',index:0});
const code = (id,name,jsCode,position) => ({id,name,type:'n8n-nodes-base.code',typeVersion:2,parameters:{jsCode},position});
const clone = (name,id,newName,position) => ({...structuredClone(byName(name)),id,name:newName,position});
const bookingNames=['Read booking drafts','Read booking rentals','Ask local AI','Validate AI booking','Can draft booking','Append booking draft','Read booking confirmation','Read confirmation rentals','Validate booking confirmation','Can confirm booking','Update confirmed booking','Booking reply'];
w.nodes=w.nodes.filter(n=>!bookingNames.includes(n.name));
for(const name of bookingNames) delete w.connections[name];

let parser=byName('Authorize and parse').parameters.jsCode;
parser=parser.replace("} else if (!['status', 'summary'].includes(command)) {\n  return fail('Commands: out, in, rent, expense, status, summary, take, finish, trip');\n}",`}
else if (command === 'confirm') {
  if (parts.length !== 1 || !/^B[A-Za-z0-9]{6,20}$/.test(parts[0])) return fail('Use: confirm BOOKING_ID');
  data.bookingId = parts[0];
} else if (!['status', 'summary'].includes(command)) {
  data.command = 'ai';
}`);
// The help message is intentionally unchanged for malformed explicit commands.
byName('Authorize and parse').parameters.jsCode=parser;

const route=byName('Route command');
route.parameters.rules.values=route.parameters.rules.values.filter(r=>!['ai','confirm'].includes(r.outputKey));
for(const command of ['ai','confirm']) {
  const rule=structuredClone(route.parameters.rules.values[0]);
  rule.outputKey=command;
  rule.conditions.conditions[0].rightValue=command;
  route.parameters.rules.values.push(rule);
}
const outputs=[...w.connections['Route command'].main.slice(0,9),w.connections['Route command'].main.at(-1)];
outputs.splice(outputs.length-1,0,[edge('Read booking drafts')],[edge('Read booking confirmation')]);
w.connections['Route command'].main=outputs;

const drafts=clone('Read rentals','ai-booking-drafts','Read booking drafts',[0,1120]);
drafts.parameters.sheetName.value='Bookings';
const rentalRead=clone('Read rentals','ai-booking-rentals','Read booking rentals',[220,1120]);
const confirmRead=clone('Read rentals','ai-confirm-bookings','Read booking confirmation',[0,1400]);
confirmRead.parameters.sheetName.value='Bookings';
const confirmRentals=clone('Read rentals','ai-confirm-rentals','Read confirmation rentals',[220,1400]);
const ai={id:'ai-ollama',name:'Ask local AI',type:'n8n-nodes-base.httpRequest',typeVersion:4.2,position:[440,1120],parameters:{method:'POST',url:'http://ollama:11434/api/chat',sendBody:true,specifyBody:'json',jsonBody:`={{ {model:'qwen2.5:1.5b',stream:false,format:'json',options:{temperature:0},messages:[{role:'system',content:'Extract an intended bike booking from the partner message. Return only JSON with keys intent, bike, renter, start, end. intent is booking or other. bike is digits only or empty. renter is a person name or empty. start and end are YYYY-MM-DDTHH:mm local Asia/Kuala_Lumpur or empty. Use current local time supplied by user message to resolve relative dates. Never invent missing bike, renter, or date/time. A booking is a future reservation, not checkout, return, expense or partner trip. If uncertain, set intent to other.'},{role:'user',content:'Current local time: '+$('Authorize and parse').first().json.date+' '+$('Authorize and parse').first().json.time+'\nMessage: '+$('Authorize and parse').first().json.text}] } }}`,options:{timeout:30000}},notes:'Optional local AI. Start Ollama and pull qwen2.5:1.5b before enabling. No paid API key is needed.',notesInFlow:true};
const validate=code('ai-validate','Validate AI booking',`const request=$('Authorize and parse').first().json;
let result;
try { result=JSON.parse($json.message?.content || ''); } catch { return [{json:{_action:'reply',reply:'I could not understand that. Try: book bike 3 for Ravi tomorrow at 10:00.'}}]; }
if (result.intent !== 'booking') return [{json:{_action:'reply',reply:'I can book a bike if you tell me the bike number, renter, and date/time. Example: book bike 3 for Ravi tomorrow at 10:00.'}}];
const bike=String(result.bike??'').trim(), renter=String(result.renter??'').trim();
const start=String(result.start??'').trim(), end=String(result.end??'').trim();
if (!/^[1-9]\\d*$/.test(bike)||!/^[\\p{L}][\\p{L} .'-]{1,79}$/u.test(renter)||!/^\\d{4}-\\d{2}-\\d{2}T(?:[01]\\d|2[0-3]):[0-5]\\d$/.test(start)||!Number.isFinite(Date.parse(start+':00+08:00'))) return [{json:{_action:'reply',reply:'Please tell me the bike number, renter, and exact booking date/time. Example: book bike 3 for Ravi tomorrow at 10:00.'}}];
if (end && (!/^\\d{4}-\\d{2}-\\d{2}T(?:[01]\\d|2[0-3]):[0-5]\\d$/.test(end)||!Number.isFinite(Date.parse(end+':00+08:00'))||end<=start)) return [{json:{_action:'reply',reply:'The return time is unclear. Please resend the booking with a valid end time.'}}];
if (Date.parse(start+':00+08:00')<=Date.parse(request.receivedAt)) return [{json:{_action:'reply',reply:'Booking time must be in the future. Please resend the date/time.'}}];
const existing=$('Read booking drafts').all().map(i=>i.json).find(r=>r['Message ID']===request.messageId);
if(existing) return [{json:{_action:'reply',reply:existing.Status==='Booked'?'That booking is already confirmed.':'I already saved a pending request. Reply confirm '+existing.ID+' if the details are right.'}}];
const rentals=$('Read booking rentals').all().map(i=>i.json).filter(r=>r.Bike && !r.End);
if(rentals.some(r=>String(r.Bike)===bike)) return [{json:{_action:'reply',reply:'Bike '+bike+' is currently out. Check status before booking it.'}}];
const bookings=$('Read booking drafts').all().map(i=>i.json).filter(r=>String(r.Bike)===bike&&r.Status==='Booked');
if(bookings.some(r=>!end || !r.End || (start<String(r.End) && end>String(r.Start)))) return [{json:{_action:'reply',reply:'Bike '+bike+' has a conflicting booking. Choose another time or bike.'}}];
const id='B'+request.messageId.replace(/[^A-Za-z0-9]/g,'').slice(-12);
const reply='Booking request: bike '+bike+' for '+renter+' on '+start.replace('T',' ')+' (Malaysia time)'+(end?' until '+end.replace('T',' '):'; return time not specified')+'. Reply confirm '+id+' to save it. This is not a checkout or payment.';
return [{json:{_action:'append',ID:id,Bike:bike,Renter:renter,Start:start,End:end,Status:'Pending confirmation','Booked by':request.partner,'Partner phone':request.sender,'Created at':request.receivedAt,'Confirmed at':'','Message ID':request.messageId,'Original message':request.text,reply}}];`,[660,1120]);
const canDraft=clone('Needs OUT append','ai-can-draft','Can draft booking',[880,1120]);
canDraft.parameters.conditions.conditions[0].rightValue='append';
const append=clone('Append expense','ai-append-draft','Append booking draft',[1100,1100]);
append.parameters.sheetName.value='Bookings';
append.parameters.columns.value=Object.fromEntries(['ID','Bike','Renter','Start','End','Status','Booked by','Partner phone','Created at','Confirmed at','Message ID','Original message'].map(k=>[k,`={{$json[${JSON.stringify(k)}]}}`]));
const confirm=code('ai-confirm-validate','Validate booking confirmation',`const request=$('Authorize and parse').first().json;
const rows=$('Read booking confirmation').all().map(i=>i.json);
const booking=rows.find(r=>r.ID===request.bookingId);
if(!booking) return [{json:{_action:'reply',reply:'Booking ID not found. Please check the ID.'}}];
if(String(booking['Partner phone']).replace(/\\D/g,'')!==request.sender) return [{json:{_action:'reply',reply:'Only the partner who requested this booking can confirm it.'}}];
if(booking.Status==='Booked') return [{json:{_action:'reply',reply:'Booking '+booking.ID+' is already confirmed.'}}];
if(booking.Status!=='Pending confirmation') return [{json:{_action:'reply',reply:'This booking cannot be confirmed.'}}];
if(Date.now()-Date.parse(booking['Created at'])>30*60*1000) return [{json:{_action:'reply',reply:'This booking request expired. Please send it again.'}}];
if(Date.parse(String(booking.Start)+':00+08:00')<=Date.now()) return [{json:{_action:'reply',reply:'The booking time has passed. Please send a new request.'}}];
const rentals=$('Read confirmation rentals').all().map(i=>i.json).filter(r=>r.Bike&&!r.End);
if(rentals.some(r=>String(r.Bike)===String(booking.Bike))) return [{json:{_action:'reply',reply:'Bike '+booking.Bike+' is currently out. Booking not confirmed.'}}];
if(rows.some(r=>r.ID!==booking.ID&&r.Status==='Booked'&&String(r.Bike)===String(booking.Bike)&&(!booking.End||!r.End||(String(booking.Start)<String(r.End)&&String(booking.End)>String(r.Start))))) return [{json:{_action:'reply',reply:'That bike now has a conflicting booking. Please choose another time.'}}];
return [{json:{...booking,_action:'update',Status:'Booked','Confirmed at':request.receivedAt,reply:'Booking '+booking.ID+' confirmed: bike '+booking.Bike+' for '+booking.Renter+' at '+String(booking.Start).replace('T',' ')+'. This does not check out the bike or record payment.'}}];`,[440,1400]);
const canConfirm=clone('Needs rental update','ai-can-confirm','Can confirm booking',[660,1400]);
const update=clone('Update rental','ai-update-booking','Update confirmed booking',[880,1380]);
update.parameters.sheetName.value='Bookings';
update.parameters.columns.value={row_number:'={{$json.row_number}}',Status:'={{$json.Status}}','Confirmed at':'={{$json["Confirmed at"]}}'};
const reply=code('ai-booking-reply','Booking reply',`const current=$json.reply;
const confirmed=$('Validate booking confirmation').isExecuted?$('Validate booking confirmation').first().json.reply:'';
const draft=$('Validate AI booking').isExecuted?$('Validate AI booking').first().json.reply:'';
return [{json:{reply:current||confirmed||draft||'Please try again.'}}];`,[1280,1250]);
w.nodes.push(drafts,rentalRead,confirmRead,confirmRentals,ai,validate,canDraft,append,confirm,canConfirm,update,reply);
Object.assign(w.connections,{
  'Read booking drafts':{main:[[edge('Read booking rentals')]]},
  'Read booking rentals':{main:[[edge('Ask local AI')]]},
  'Ask local AI':{main:[[edge('Validate AI booking')]]},
  'Validate AI booking':{main:[[edge('Can draft booking')]]},
  'Can draft booking':{main:[[edge('Append booking draft')],[edge('Booking reply')]]},
  'Append booking draft':{main:[[edge('Booking reply')]]},
  'Read booking confirmation':{main:[[edge('Read confirmation rentals')]]},
  'Read confirmation rentals':{main:[[edge('Validate booking confirmation')]]},
  'Validate booking confirmation':{main:[[edge('Can confirm booking')]]},
  'Can confirm booking':{main:[[edge('Update confirmed booking')],[edge('Booking reply')]]},
  'Update confirmed booking':{main:[[edge('Booking reply')]]},
  'Booking reply':{main:[[edge('Send WhatsApp reply')]]},
});
await fs.writeFile(path,JSON.stringify(w,null,2)+'\n');
console.log('AI booking and confirmation paths generated.');
