import fs from 'node:fs';
const file='deliverables/Motorbike_Rental_Telegram.json';
const workflow=JSON.parse(fs.readFileSync(file,'utf8'))[0];
const get=name=>{const n=workflow.nodes.find(x=>x.name===name);if(!n)throw new Error('Missing '+name);return n;};
const auth=get('Authorize and parse');
let code=auth.parameters.jsCode;
const replacements=[
  ['✅ Bike ${data.bike} is out','✅ Motorbike is out'],
  ['Bike ${data.bike} · ${data.renter}','Renter: ${data.renter}'],
  ['• Ravi took bike 3','• Ravi took the bike'],
  ['• bike 3 came back and paid 400','• the bike came back and paid 400'],
  ['• spent RM50 repairing bike 2','• spent RM50 repairing the bike'],
  ['Talk naturally:','Type naturally or send a voice note:'],
  ['Give a bike: out 3 Ravi','Give the bike: out Ravi'],
  ['Return and collect: in 3 400','Return and collect: in 400'],
  ['Record a past rental: rent 3 Ravi 10:00-14:00 400','Record a completed rental: rent Ravi 10:00-14:00 400'],
  ['Record a cost: expense 50 repair bike 2','Record a cost: expense 50 repair'],
  ['Reserve a bike: book bike 3 for Ravi tomorrow at 10:00-14:00','Reserve it: book Ravi tomorrow at 10:00-14:00'],
];
for(const [from,to] of replacements) code=code.replaceAll(from,to);
auth.parameters.jsCode=code;

const rental=get('Find open rental or status');
code=rental.parameters.jsCode
  .replace("const rows = $input.all().map(i => i.json).filter(r => r.Bike);","const rows = $input.all().map(i => i.json).filter(r => r.Bike && String(r.Bike) === '3');")
  .replaceAll('Bike ${request.bike} is already out','The motorbike is already out')
  .replaceAll('Bike ${request.bike} already has an open rental','The motorbike already has an open rental')
  .replaceAll('Bike ${request.bike} has no open rental','The motorbike has no open rental')
  .replaceAll('✅ Bike ${request.bike} returned','✅ Motorbike returned')
  .replace("'🏍️ Bikes out now (' + active.length + ')\\n\\n' + active.map(r => `Bike ${r.Bike} — ${r.Renter}\\nOut since ${r.Start}\\n`).join('\\n').trim() + '\\n\\nTo return a bike, send: in BIKE AMOUNT'","'🏍️ Motorbike is out\\n\\n' + active.map(r => `${r.Renter}\\nOut since ${r.Start}`).join('\\n') + '\\n\\nTo return it, send: in AMOUNT'")
  .replace("'✅ All bikes are in.\\n\\nTo record a new rental, send: out BIKE RENTER'","'✅ The motorbike is available.\\n\\nTo record a rental, send: out RENTER'");
rental.parameters.jsCode=code;
const summary=get('Calculate live summary');
summary.parameters.jsCode=summary.parameters.jsCode.replace(
  "const rentals = $('Read summary rentals').all().map(i => i.json).filter(r => String(r.Date || '').startsWith(month));",
  "const rentals = $('Read summary rentals').all().map(i => i.json).filter(r => String(r.Date || '').startsWith(month) && String(r.Bike) === '3');"
);
fs.writeFileSync(file,JSON.stringify([workflow],null,2));
console.log('Configured Telegram messages for one motorbike (internal ID 3).');
