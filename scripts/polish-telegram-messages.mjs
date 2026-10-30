import fs from 'node:fs';

const file = 'deliverables/Motorbike_Rental_Telegram.json';
const workflow = JSON.parse(fs.readFileSync(file, 'utf8'))[0];
const node = name => {
  const found = workflow.nodes.find(item => item.name === name);
  if (!found) throw new Error(`Missing node: ${name}`);
  return found;
};

const auth = node('Authorize and parse');
let code = auth.parameters.jsCode;
const replace = (before, after) => {
  if (!code.includes(before)) throw new Error(`Missing expected authorization text: ${before}`);
  code = code.replace(before, after);
};
replace('Access is not enabled for Telegram ID ${incoming.sender}. Ask the sheet owner to add this ID to your row in Partners.',
  '🔒 Your Telegram ID is ${incoming.sender}. Ask Ammar to add it beside your name in the Partners sheet, then send status.');
replace('Bike ${data.bike} given to ${data.renter} at ${data.time}',
  '✅ Bike ${data.bike} is out\\nRenter: ${data.renter}\\nStarted: ${data.time}\\nSend: in ${data.bike} AMOUNT when it returns.');
replace('Bike ${data.bike} rental saved. ${data.amount.toFixed(2)} collected by ${data.partner}',
  '✅ Rental saved\\nBike ${data.bike} · ${data.renter}\\n${data.start}–${data.end}\\nRM ${data.amount.toFixed(2)} collected by ${data.partner}');
replace('Expense ${data.amount.toFixed(2)} saved for ${data.reason}. Paid by ${data.partner}',
  '✅ Expense saved\\nRM ${data.amount.toFixed(2)} · ${data.reason}\\nPaid by ${data.partner}');
replace("} else if (!['status', 'summary'].includes(command)) {\n  data.command = 'help'; data.reply = 'Commands: out BIKE RENTER, in BIKE AMOUNT, rent BIKE RENTER HH:MM-HH:MM AMOUNT, expense AMOUNT REASON, book BIKE RENTER DATE TIME, confirm BOOKING_ID, status, summary.';",
  "} else if (['help', 'menu'].includes(command)) {\n  data.command = 'help'; data.reply = '🏍️ Motorbike Rental Bot\\n\\nCheck bikes: status\\nThis month: summary\\n\\nGive a bike: out 3 Ravi\\nReturn and collect: in 3 400\\nRecord a past rental: rent 3 Ravi 10:00-14:00 400\\nRecord a cost: expense 50 repair bike 2\\nReserve a bike: book bike 3 for Ravi tomorrow at 10:00-14:00\\nConfirm a reservation: confirm BOOKING_ID\\n\\nYour name is detected from your Telegram ID. Money amounts are in RM. Times use Malaysia time.';\n} else if (!['status', 'summary'].includes(command)) {\n  data.command = 'help'; data.reply = 'I did not understand that. Send help to see examples.';");
auth.parameters.jsCode = code;

const rental = node('Find open rental or status');
code = rental.parameters.jsCode;
const oldStatus = `const active = rows.filter(r => !r.End);
const reply = active.length
  ? 'Bikes out now:\\n' + active.map(r => \`Bike \${r.Bike} — \${r.Renter} since \${r.Start}\`).join('\\n')
  : 'All bikes are in.';`;
const newStatus = `const active = rows.filter(r => !r.End);
const reply = active.length
  ? '🏍️ Bikes out now (' + active.length + ')\\n\\n' + active.map(r => \`Bike \${r.Bike} — \${r.Renter}\\nOut since \${r.Start}\\n\`).join('\\n').trim() + '\\n\\nTo return a bike, send: in BIKE AMOUNT'
  : '✅ All bikes are in.\\n\\nTo record a new rental, send: out BIKE RENTER';`;
if (!code.includes(oldStatus)) throw new Error('Status code changed; review before patching');
code = code.replace(oldStatus, newStatus);
code = code.replace('Bike ${request.bike} returned after ${Math.floor(minutes / 60)} hr ${minutes % 60} min. ${request.amount.toFixed(2)} collected by ${request.partner}.',
  '✅ Bike ${request.bike} returned\\nDuration: ${Math.floor(minutes / 60)} hr ${minutes % 60} min\\nRM ${request.amount.toFixed(2)} collected by ${request.partner}');
rental.parameters.jsCode = code;

const summary = node('Calculate live summary');
code = summary.parameters.jsCode;
code = code.replace('`${partner.Name}: ${(distributable * share + adjustment).toFixed(2)}`',
  '`${partner.Name}: RM ${(distributable * share + adjustment).toFixed(2)}`');
code = code.replace('`${month} summary so far`', "`📊 ${month} summary so far`");
code = code.replace('`Income: ${income.toFixed(2)}`', '`Income: RM ${income.toFixed(2)}`');
code = code.replace('`Expenses: ${costs.toFixed(2)}`', '`Expenses: RM ${costs.toFixed(2)}`');
code = code.replace('`Service (${(servicePct * 100).toFixed(1)}%): ${service.toFixed(2)}`', '`Service (${(servicePct * 100).toFixed(1)}%): RM ${service.toFixed(2)}`');
code = code.replace('`Distributable: ${distributable.toFixed(2)}`', '`To split: RM ${distributable.toFixed(2)}`');
code = code.replace('  ...partnerLines,', "  '',\n  'Partner shares (including adjustments):',\n  ...partnerLines,");
code = code.replace('`Open rentals: ${openCount}`', "'',\n  `Open rentals: ${openCount}`,\n  'Based on records saved so far; final settlement is at month end.'");
summary.parameters.jsCode = code;

fs.writeFileSync(file, JSON.stringify([workflow], null, 2));
console.log('Polished Telegram messages and help command.');
