import fs from 'node:fs';

const file='deliverables/Motorbike_Rental_Telegram.json';
const workflow=JSON.parse(fs.readFileSync(file,'utf8'))[0];
const get=name=>{
  const node=workflow.nodes.find(item=>item.name===name);
  if(!node) throw new Error('Missing '+name);
  return node;
};

const draft=get('Validate booking request');
draft.parameters.jsCode=draft.parameters.jsCode
  .replace("if (Date.parse(start+':00+08:00')<=Date.parse(request.receivedAt)) return [{json:{_action:'reply',reply:'Booking time must be in the future. Please resend the date/time.'}}];\n",'')
  .replace(
    "const rentals=$('Read booking rentals').all().map(i=>({...i.json,Start:String(i.json.Start||'').replace(' ','T'),End:String(i.json.End||'').replace(' ','T')})).filter(r=>r.Bike && !r.End);\nif(rentals.some(r=>String(r.Bike)===bike))",
    "const historical=Date.parse(start+':00+08:00')<=Date.parse(request.receivedAt);\nconst rentals=$('Read booking rentals').all().map(i=>({...i.json,Start:String(i.json.Start||'').replace(' ','T'),End:String(i.json.End||'').replace(' ','T')})).filter(r=>r.Bike && !r.End);\nif(!historical && rentals.some(r=>String(r.Bike)===bike))"
  );

const confirmation=get('Validate booking confirmation');
confirmation.parameters.jsCode=confirmation.parameters.jsCode
  .replace("if(Date.parse(String(booking.Start)+':00+08:00')<=Date.now()) return [{json:{_action:'reply',reply:'The booking time has passed. Please send a new request.'}}];\n",'')
  .replace(
    "const rentals=$('Read confirmation rentals').all().map(i=>({...i.json,Start:String(i.json.Start||'').replace(' ','T'),End:String(i.json.End||'').replace(' ','T')})).filter(r=>r.Bike&&!r.End);\nif(rentals.some(r=>String(r.Bike)===String(booking.Bike)))",
    "const historical=Date.parse(String(booking.Start)+':00+08:00')<=Date.now();\nconst rentals=$('Read confirmation rentals').all().map(i=>({...i.json,Start:String(i.json.Start||'').replace(' ','T'),End:String(i.json.End||'').replace(' ','T')})).filter(r=>r.Bike&&!r.End);\nif(!historical && rentals.some(r=>String(r.Bike)===String(booking.Bike)))"
  );

if(draft.parameters.jsCode.includes('Booking time must be in the future')) throw new Error('Draft still rejects historical bookings');
if(confirmation.parameters.jsCode.includes('booking time has passed')) throw new Error('Confirmation still rejects historical bookings');
fs.writeFileSync(file,JSON.stringify([workflow],null,2));
console.log('Historical bookings are allowed; future availability checks remain active.');
