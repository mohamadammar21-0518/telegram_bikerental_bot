import fs from 'node:fs/promises';

const mainPath = new URL('./deliverables/Motorbike_Rental_WhatsApp.json', import.meta.url);
const monthPath = new URL('./deliverables/Motorbike_Rental_Month_End.json', import.meta.url);
const main = JSON.parse(await fs.readFile(mainPath, 'utf8'));
const monthEnd = JSON.parse(await fs.readFile(monthPath, 'utf8'));

const byName = (workflow, name) => workflow.nodes.find((node) => node.name === name);
const sheetRead = (id, name, sheetName, position) => ({
  parameters: {
    operation: 'read',
    documentId: { __rl: true, value: 'YOUR_GOOGLE_SHEET_ID', mode: 'id' },
    sheetName: { __rl: true, value: sheetName, mode: 'name' },
    options: {},
  },
  id,
  name,
  type: 'n8n-nodes-base.googleSheets',
  typeVersion: 4.7,
  position,
});
const ifEquals = (id, name, expression, rightValue, position, type = 'string') => ({
  parameters: {
    conditions: {
      options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' },
      conditions: [{ leftValue: expression, rightValue, operator: { type, operation: 'equals' } }],
      combinator: 'and',
    },
    options: {},
  },
  id,
  name,
  type: 'n8n-nodes-base.if',
  typeVersion: 2.2,
  position,
});

byName(main, 'Authorize and parse').parameters.jsCode = `const incoming = $('Normalize message').first().json;
const partners = $input.all().map(i => i.json);
const cleanPhone = value => String(value ?? '').replace(/\\D/g, '');
const partner = partners.find(p => cleanPhone(p.Phone) === incoming.sender);

// Unknown numbers are deliberately ignored.
if (!partner) return [];

const parts = incoming.text.trim().split(/\\s+/);
const command = (parts.shift() || '').toLowerCase();
const data = { ...incoming, authorized: true, command, partner: partner.Name, partnerPhone: incoming.sender };
const fail = reply => [{ json: { ...data, command: 'help', reply } }];
const positiveAmount = value => {
  const amount = Number(String(value ?? '').replaceAll(',', ''));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
};
const validTime = value => /^(?:[01]\\d|2[0-3]):[0-5]\\d$/.test(value);

if (command === 'out') {
  if (parts.length < 2 || !/^[1-9]\\d*$/.test(parts[0])) return fail('Use: out BIKE RENTER');
  data.bike = parts.shift();
  data.renter = parts.join(' ').trim();
  if (!data.renter) return fail('Use: out BIKE RENTER');
  data.reply = \`Bike \${data.bike} given to \${data.renter} at \${data.time}\`;
} else if (command === 'in') {
  const amount = positiveAmount(parts[1]);
  if (parts.length !== 2 || !/^[1-9]\\d*$/.test(parts[0]) || amount === null) return fail('Use: in BIKE AMOUNT');
  data.bike = parts[0];
  data.amount = amount;
} else if (command === 'rent') {
  const match = parts.join(' ').match(/^(\\d+)\\s+(.+?)\\s+(\\d{2}:\\d{2})-(\\d{2}:\\d{2})\\s+([\\d,]+(?:\\.\\d+)?)$/);
  if (!match) return fail('Use: rent BIKE RENTER HH:MM-HH:MM AMOUNT');
  const amount = positiveAmount(match[5]);
  if (!/^[1-9]\\d*$/.test(match[1]) || !validTime(match[3]) || !validTime(match[4]) || amount === null) return fail('Check the bike, time, and amount. Example: rent 3 Ravi 10:00-14:00 400');
  [, data.bike, data.renter, data.start, data.end] = match;
  data.amount = amount;
  const [sh, sm] = data.start.split(':').map(Number);
  const [eh, em] = data.end.split(':').map(Number);
  let minutes = (eh * 60 + em) - (sh * 60 + sm);
  if (minutes < 0) minutes += 1440;
  data.duration = minutes / 1440;
  data.reply = \`Bike \${data.bike} rental saved. \${data.amount.toFixed(2)} collected by \${data.partner}\`;
} else if (command === 'expense') {
  const amount = positiveAmount(parts[0]);
  if (parts.length < 2 || amount === null) return fail('Use: expense AMOUNT REASON');
  data.amount = amount;
  parts.shift();
  data.reason = parts.join(' ').trim();
  const bikeMatch = data.reason.match(/\\bbike\\s*(\\d+)\\b/i);
  data.bike = bikeMatch ? bikeMatch[1] : '';
  data.reply = \`Expense \${data.amount.toFixed(2)} saved for \${data.reason}. Paid by \${data.partner}\`;
} else if (!['status', 'summary'].includes(command)) {
  return fail('Commands: out, in, rent, expense, status, summary');
}

return [{ json: data }];`;

byName(main, 'Append OUT rental').parameters.columns.value['Collected by'] = '';

byName(main, 'Find open rental or status').parameters.jsCode = `const request = $('Authorize and parse').first().json;
const rows = $input.all().map(i => i.json);
const forBike = rows.filter(r => String(r.Bike) === String(request.bike));
const open = forBike.filter(r => !r.End).sort((a, b) => Number(b.row_number || 0) - Number(a.row_number || 0))[0];

if (request.command === 'out') {
  if (open) return [{ json: { ...request, reply: \`Bike \${request.bike} is already out with \${open.Renter} since \${open.Start}.\`, _action: 'reply' } }];
  return [{ json: { ...request, _action: 'appendOut' } }];
}

if (request.command === 'rent') {
  if (open) return [{ json: { ...request, reply: \`Bike \${request.bike} already has an open rental. Use "in \${request.bike} AMOUNT" first.\`, _action: 'reply' } }];
  return [{ json: { ...request, _action: 'appendRent' } }];
}

if (request.command === 'in') {
  if (!open) return [{ json: { ...request, reply: \`Bike \${request.bike} has no open rental.\`, _action: 'reply' } }];
  const start = new Date(\`\${open.Date}T\${open.Start}:00\`);
  const end = new Date();
  let minutes = Math.max(0, Math.round((end - start) / 60000));
  if (!Number.isFinite(minutes)) minutes = 0;
  return [{ json: { ...request, ...open, row_number: open.row_number, End: request.time, Duration: minutes / 1440, Amount: request.amount, 'Collected by': request.partner, reply: \`Bike \${request.bike} returned after \${Math.floor(minutes / 60)} hr \${minutes % 60} min. \${request.amount.toFixed(2)} collected by \${request.partner}.\`, _action: 'update' } }];
}

const active = rows.filter(r => !r.End);
const reply = active.length
  ? 'Bikes out now:\\n' + active.map(r => \`Bike \${r.Bike} — \${r.Renter} since \${r.Start}\`).join('\\n')
  : 'All bikes are in.';
return [{ json: { ...request, reply, _action: 'reply' } }];`;

byName(main, 'Needs rental update').parameters.conditions.conditions[0] = {
  leftValue: '={{$json._action}}',
  rightValue: 'update',
  operator: { type: 'string', operation: 'equals' },
};

const summaryCode = `const request = $('Authorize and parse').first().json;
const month = request.date.slice(0, 7);
const rentals = $('Read summary rentals').all().map(i => i.json).filter(r => String(r.Date || '').startsWith(month));
const expenses = $('Read summary expenses').all().map(i => i.json).filter(r => String(r.Date || '').startsWith(month));
const partners = $('Read partners').all().map(i => i.json).filter(p => p.Name);
const adjustments = $('Read summary adjustments').all().map(i => i.json).filter(a => String(a.Month || '').startsWith(month));
const settings = $input.all().map(i => i.json);
const number = value => Number(String(value ?? 0).replaceAll(',', '')) || 0;
const percent = value => String(value ?? '').includes('%') ? number(String(value).replace('%', '')) / 100 : number(value);
const income = rentals.reduce((sum, row) => sum + number(row.Amount), 0);
const costs = expenses.reduce((sum, row) => sum + number(row.Amount), 0);
const servicePct = percent(settings.find(row => row.Setting === 'Service %')?.Value);
const net = income - costs;
const service = Math.max(0, net * servicePct);
const distributable = net - service;
const partnerLines = partners.map(partner => {
  const share = percent(partner['Share %']);
  const adjustment = adjustments.filter(row => row.Partner === partner.Name).reduce((sum, row) => sum + number(row.Amount), 0);
  return \`\${partner.Name}: \${(distributable * share + adjustment).toFixed(2)}\`;
});
const openCount = rentals.filter(row => !row.End).length;
const reply = [
  \`\${month} summary so far\`,
  \`Income: \${income.toFixed(2)}\`,
  \`Expenses: \${costs.toFixed(2)}\`,
  \`Service (\${(servicePct * 100).toFixed(1)}%): \${service.toFixed(2)}\`,
  \`Distributable: \${distributable.toFixed(2)}\`,
  ...partnerLines,
  \`Open rentals: \${openCount}\`,
].join('\\n');
return [{ json: { ...request, reply } }];`;

main.nodes = main.nodes.filter(node => !['Read Monthly Summary', 'Format summary', 'Needs OUT append', 'Needs complete append', 'Read summary rentals', 'Read summary expenses', 'Read summary adjustments', 'Read summary settings', 'Calculate live summary'].includes(node.name));
main.nodes.push(
  ifEquals('if-out', 'Needs OUT append', '={{$json._action}}', 'appendOut', [700, 360]),
  ifEquals('if-rent', 'Needs complete append', '={{$json._action}}', 'appendRent', [920, 440]),
  sheetRead('sum-rentals', 'Read summary rentals', 'Rentals', [40, 650]),
  sheetRead('sum-expenses', 'Read summary expenses', 'Expenses', [260, 650]),
  sheetRead('sum-adjustments', 'Read summary adjustments', 'Adjustments', [480, 650]),
  sheetRead('sum-settings', 'Read summary settings', 'Settings', [700, 650]),
  { parameters: { jsCode: summaryCode }, id: 'sum-code', name: 'Calculate live summary', type: 'n8n-nodes-base.code', typeVersion: 2, position: [920, 650] },
);

main.connections = {
  'WhatsApp Trigger': { main: [[{ node: 'Normalize message', type: 'main', index: 0 }]] },
  'Normalize message': { main: [[{ node: 'Read partners', type: 'main', index: 0 }]] },
  'Read partners': { main: [[{ node: 'Authorize and parse', type: 'main', index: 0 }]] },
  'Authorize and parse': { main: [[{ node: 'Route command', type: 'main', index: 0 }]] },
  'Route command': { main: [
    [{ node: 'Read rentals', type: 'main', index: 0 }],
    [{ node: 'Read rentals', type: 'main', index: 0 }],
    [{ node: 'Read rentals', type: 'main', index: 0 }],
    [{ node: 'Append expense', type: 'main', index: 0 }],
    [{ node: 'Read rentals', type: 'main', index: 0 }],
    [{ node: 'Read summary rentals', type: 'main', index: 0 }],
    [{ node: 'Send WhatsApp reply', type: 'main', index: 0 }],
  ] },
  'Read rentals': { main: [[{ node: 'Find open rental or status', type: 'main', index: 0 }]] },
  'Find open rental or status': { main: [[{ node: 'Needs rental update', type: 'main', index: 0 }]] },
  'Needs rental update': { main: [[{ node: 'Update rental', type: 'main', index: 0 }], [{ node: 'Needs OUT append', type: 'main', index: 0 }]] },
  'Needs OUT append': { main: [[{ node: 'Append OUT rental', type: 'main', index: 0 }], [{ node: 'Needs complete append', type: 'main', index: 0 }]] },
  'Needs complete append': { main: [[{ node: 'Append complete rental', type: 'main', index: 0 }], [{ node: 'Send WhatsApp reply', type: 'main', index: 0 }]] },
  'Update rental': { main: [[{ node: 'Send WhatsApp reply', type: 'main', index: 0 }]] },
  'Append OUT rental': { main: [[{ node: 'Send WhatsApp reply', type: 'main', index: 0 }]] },
  'Append complete rental': { main: [[{ node: 'Send WhatsApp reply', type: 'main', index: 0 }]] },
  'Append expense': { main: [[{ node: 'Send WhatsApp reply', type: 'main', index: 0 }]] },
  'Read summary rentals': { main: [[{ node: 'Read summary expenses', type: 'main', index: 0 }]] },
  'Read summary expenses': { main: [[{ node: 'Read summary adjustments', type: 'main', index: 0 }]] },
  'Read summary adjustments': { main: [[{ node: 'Read summary settings', type: 'main', index: 0 }]] },
  'Read summary settings': { main: [[{ node: 'Calculate live summary', type: 'main', index: 0 }]] },
  'Calculate live summary': { main: [[{ node: 'Send WhatsApp reply', type: 'main', index: 0 }]] },
};

byName(main, 'Send WhatsApp reply').parameters.textBody = "={{$json.reply || $('Find open rental or status').first()?.json?.reply || $('Calculate live summary').first()?.json?.reply || $('Authorize and parse').first().json.reply}}";
main.settings = { ...main.settings, executionOrder: 'v1', timezone: 'Asia/Kuala_Lumpur', saveManualExecutions: true, saveExecutionProgress: true, saveDataErrorExecution: 'all', saveDataSuccessExecution: 'none' };

const monthTrigger = byName(monthEnd, 'Daily 23:55') || byName(monthEnd, 'First day 00:05');
monthTrigger.name = 'First day 00:05';
monthTrigger.parameters = { rule: { interval: [{ field: 'cronExpression', expression: '5 0 1 * *' }] } };
const monthSelector = byName(monthEnd, 'Only last day') || byName(monthEnd, 'Select previous month');
monthSelector.name = 'Select previous month';
monthSelector.parameters.jsCode = `const now = new Date();
const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
const month = \`\${previous.getFullYear()}-\${String(previous.getMonth() + 1).padStart(2, '0')}\`;
return [{ json: { month, runAt: now.toISOString() } }];`;

const monthCode = `const month = $('Select previous month').first().json.month;
const rentals = $('Read monthly rentals').all().map(i => i.json).filter(r => String(r.Date || '').startsWith(month));
const expenses = $('Read monthly expenses').all().map(i => i.json).filter(r => String(r.Date || '').startsWith(month));
const partners = $('Read partners').all().map(i => i.json).filter(p => p.Name);
const adjustments = $('Read adjustments').all().map(i => i.json).filter(r => String(r.Month || '').startsWith(month));
const settings = $('Read settings').all().map(i => i.json);
const existing = $input.all().map(i => i.json).filter(r => String(r.Month || '').startsWith(month));
if (existing.length) return [];
const number = value => Number(String(value ?? 0).replaceAll(',', '')) || 0;
const percent = value => String(value ?? '').includes('%') ? number(String(value).replace('%', '')) / 100 : number(value);
const shares = partners.map(p => percent(p['Share %']));
const shareTotal = shares.reduce((sum, value) => sum + value, 0);
if (Math.abs(shareTotal - 1) > 0.001) throw new Error(\`Partner shares total \${(shareTotal * 100).toFixed(2)}%; update Partners so they total 100%.\`);
const income = rentals.reduce((sum, row) => sum + number(row.Amount), 0);
const costs = expenses.reduce((sum, row) => sum + number(row.Amount), 0);
const servicePct = percent(settings.find(row => row.Setting === 'Service %')?.Value);
if (servicePct < 0 || servicePct > 1) throw new Error('Service % must be between 0% and 100%.');
const net = income - costs;
const service = Math.max(0, net * servicePct);
const distributable = net - service;
return partners.map((partner, index) => {
  const share = shares[index];
  const adjustment = adjustments.filter(row => row.Partner === partner.Name).reduce((sum, row) => sum + number(row.Amount), 0);
  const base = distributable * share;
  const final = base + adjustment;
  return { json: {
    Month: month,
    'Rental Income': income,
    Expenses: costs,
    'Net Before Service': net,
    'Service %': servicePct,
    'Service Amount': service,
    Distributable: distributable,
    Partner: partner.Name,
    'Share %': share,
    'Base Share': base,
    Adjustments: adjustment,
    'Final Share': final,
    Phone: String(partner.Phone || '').replace(/\\D/g, ''),
    reply: \`\${month} settlement: income \${income.toFixed(2)}, expenses \${costs.toFixed(2)}, service \${service.toFixed(2)}, your final share \${final.toFixed(2)}.\`,
  } };
});`;

byName(monthEnd, 'Calculate settlement').parameters.jsCode = monthCode;
byName(monthEnd, 'Write Monthly Summary').parameters.columns = {
  mappingMode: 'defineBelow',
  value: {
    Month: '={{$json.Month}}',
    'Rental Income': '={{$json["Rental Income"]}}',
    Expenses: '={{$json.Expenses}}',
    'Net Before Service': '={{$json["Net Before Service"]}}',
    'Service %': '={{$json["Service %"]}}',
    'Service Amount': '={{$json["Service Amount"]}}',
    Distributable: '={{$json.Distributable}}',
    Partner: '={{$json.Partner}}',
    'Share %': '={{$json["Share %"]}}',
    'Base Share': '={{$json["Base Share"]}}',
    Adjustments: '={{$json.Adjustments}}',
    'Final Share': '={{$json["Final Share"]}}',
  },
  matchingColumns: [],
  schema: [],
};

monthEnd.nodes = monthEnd.nodes.filter(node => !['Read prior summary', 'Has partner phone'].includes(node.name));
monthEnd.nodes.push(
  sheetRead('m-prior', 'Read prior summary', 'Monthly Summary', [600, -120]),
  ifEquals('m-phone', 'Has partner phone', "={{$('Calculate settlement').item.json.Phone !== ''}}", true, [1060, 0], 'boolean'),
);

monthEnd.connections = {
  'First day 00:05': { main: [[{ node: 'Select previous month', type: 'main', index: 0 }]] },
  'Select previous month': { main: [[{ node: 'Read monthly rentals', type: 'main', index: 0 }]] },
  'Read monthly rentals': { main: [[{ node: 'Read monthly expenses', type: 'main', index: 0 }]] },
  'Read monthly expenses': { main: [[{ node: 'Read partners', type: 'main', index: 0 }]] },
  'Read partners': { main: [[{ node: 'Read adjustments', type: 'main', index: 0 }]] },
  'Read adjustments': { main: [[{ node: 'Read settings', type: 'main', index: 0 }]] },
  'Read settings': { main: [[{ node: 'Read prior summary', type: 'main', index: 0 }]] },
  'Read prior summary': { main: [[{ node: 'Calculate settlement', type: 'main', index: 0 }]] },
  'Calculate settlement': { main: [[{ node: 'Write Monthly Summary', type: 'main', index: 0 }]] },
  'Write Monthly Summary': { main: [[{ node: 'Has partner phone', type: 'main', index: 0 }]] },
  'Has partner phone': { main: [[{ node: 'Message partner', type: 'main', index: 0 }], []] },
};
monthEnd.settings = { ...monthEnd.settings, executionOrder: 'v1', timezone: 'Asia/Kuala_Lumpur', saveManualExecutions: true, saveExecutionProgress: true, saveDataErrorExecution: 'all', saveDataSuccessExecution: 'none' };

await fs.writeFile(mainPath, JSON.stringify(main, null, 2) + '\n');
await fs.writeFile(monthPath, JSON.stringify(monthEnd, null, 2) + '\n');

// Reapply the tracking extension whenever the base workflows are regenerated.
await import('./enhance_tracking.mjs');
await import('./enhance_ai.mjs');

