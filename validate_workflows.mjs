import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const load = async file => JSON.parse(await fs.readFile(new URL(file, import.meta.url), 'utf8'));
const main = await load('./deliverables/Motorbike_Rental_WhatsApp.json');
const monthEnd = await load('./deliverables/Motorbike_Rental_Month_End.json');
const tracking = await load('./deliverables/Motorbike_Rental_Tracking.json');
const node = (workflow, name) => workflow.nodes.find(item => item.name === name);

for (const workflow of [main, monthEnd, tracking]) {
  const names = workflow.nodes.map(item => item.name);
  assert.equal(new Set(names).size, names.length, `${workflow.name} contains duplicate node names`);
}

const execute = async (code, sources, input, json = {}) => {
  const lookup = name => ({
    first: () => ({ json: sources[name]?.[0] ?? {} }),
    all: () => (sources[name] ?? []).map(json => ({ json })),
    item: { json: sources[name]?.[0] ?? {} },
  });
  const $input = { all: () => input.map(json => ({ json })) };
  return new Function('$', '$input', '$json', `return (async () => {${code}})()`)(lookup, $input, json);
};

assert.equal(main.active, false);
assert.equal(monthEnd.active, false);
assert.equal(tracking.active, false);

const parseCode = node(main, 'Authorize and parse').parameters.jsCode;
const normalized = { sender: '60111111111', text: 'out 3 Ravi', date: '2026-10-21', time: '10:02' };
let result = await execute(parseCode, { 'Normalize message': [normalized] }, [{ Name: 'Sam', Phone: '60111111111', 'Share %': '20%' }]);
assert.equal(result[0].json.command, 'out');
assert.equal(result[0].json.bike, '3');
assert.equal(result[0].json.renter, 'Ravi');

for (const command of ['take', 'finish', 'trip']) {
  result = await execute(parseCode, { 'Normalize message': [{ ...normalized, text: command + ' 3' }] }, [{ Name: 'Sam', Phone: normalized.sender }]);
  assert.equal(result[0].json.command, command);
  assert.equal(result[0].json.bike, '3');
  result = await execute(parseCode, { 'Normalize message': [{ ...normalized, text: command + ' 0' }] }, [{ Name: 'Sam', Phone: normalized.sender }]);
  assert.equal(result[0].json.command, 'help');
}
const routes = node(main, 'Route command').parameters.rules.values;
assert.equal(routes.length, 11);
for (const command of ['take','finish','trip']) {
  const index = routes.findIndex(rule => rule.outputKey === command);
  assert.equal(main.connections['Route command'].main[index][0].node, 'Read ride availability');
}
assert.equal(main.connections['Route command'].main[9][0].node, 'Read booking drafts');
assert.equal(main.connections['Route command'].main[10][0].node, 'Read booking confirmation');
assert.equal(main.connections['Route command'].main[11][0].node, 'Send WhatsApp reply');
for (const workflow of [main, tracking]) {
  assert.equal(workflow.settings.saveDataSuccessExecution, 'none');
  assert.equal(workflow.settings.saveDataErrorExecution, 'none');
}

result = await execute(parseCode, { 'Normalize message': [{ ...normalized, sender: '60999999999' }] }, [{ Name: 'Sam', Phone: '60111111111' }]);
assert.deepEqual(result, []);

result = await execute(parseCode, { 'Normalize message': [{ ...normalized, text: 'rent 3 Ravi 25:00-26:00 400' }] }, [{ Name: 'Sam', Phone: '60111111111' }]);
assert.equal(result[0].json.command, 'help');

result = await execute(parseCode, { 'Normalize message': [{ ...normalized, text: 'Ravi wants bike 3 tomorrow at ten', messageId: 'wamid.123456789', receivedAt: '2026-10-21T02:00:00Z' }] }, [{ Name: 'Sam', Phone: normalized.sender }]);
assert.equal(result[0].json.command, 'ai');
result = await execute(parseCode, { 'Normalize message': [{ ...normalized, text: 'confirm B123456789' }] }, [{ Name: 'Sam', Phone: normalized.sender }]);
assert.equal(result[0].json.command, 'confirm');
const aiCode = node(main, 'Validate AI booking').parameters.jsCode;
const aiRequest = { ...normalized, text: 'Ravi wants bike 3 tomorrow at 10', messageId: 'wamid.123456789', receivedAt: '2026-10-21T02:00:00Z', partner: 'Sam', command: 'ai' };
result = await execute(aiCode, { 'Authorize and parse': [aiRequest], 'Read booking drafts': [], 'Read booking rentals': [] }, [], { message: { content: JSON.stringify({ intent: 'booking', bike: '3', renter: 'Ravi', start: '2026-10-22T10:00', end: '' }) } });
assert.equal(result[0].json._action, 'append');
assert.match(result[0].json.reply, /Reply confirm/);
result = await execute(aiCode, { 'Authorize and parse': [aiRequest], 'Read booking drafts': [], 'Read booking rentals': [] }, [], { message: { content: JSON.stringify({ intent: 'booking', bike: '', renter: 'Ravi', start: '2026-10-22T10:00', end: '' }) } });
assert.equal(result[0].json._action, 'reply');

const stateCode = node(main, 'Find open rental or status').parameters.jsCode;
result = await execute(stateCode, { 'Authorize and parse': [{ ...normalized, command: 'out', bike: '3', renter: 'Ravi' }] }, [{ Bike: '3', Renter: 'Lee', Start: '09:00', End: '', row_number: 7 }]);
assert.equal(result[0].json._action, 'reply');
assert.match(result[0].json.reply, /already out/);

result = await execute(stateCode, { 'Authorize and parse': [{ ...normalized, command: 'out', bike: '4', renter: 'Ravi' }] }, []);
assert.equal(result[0].json._action, 'appendOut');

const summaryCode = node(main, 'Calculate live summary').parameters.jsCode;
result = await execute(summaryCode, {
  'Authorize and parse': [{ ...normalized, command: 'summary' }],
  'Read summary rentals': [{ Date: '2026-10-02', Amount: 400, End: '14:00' }],
  'Read summary expenses': [{ Date: '2026-10-03', Amount: 100 }],
  'Read partners': [{ Name: 'Sam', 'Share %': '50%' }, { Name: 'Lee', 'Share %': 0.5 }],
  'Read summary adjustments': [{ Month: '2026-10', Partner: 'Sam', Amount: 10 }],
}, [{ Setting: 'Service %', Value: '10%' }]);
assert.match(result[0].json.reply, /Income: 400\.00/);
assert.match(result[0].json.reply, /Sam: 145\.00/);
assert.match(result[0].json.reply, /Lee: 135\.00/);

const settlementCode = node(monthEnd, 'Calculate settlement').parameters.jsCode;
const settlementSources = {
  'Select previous month': [{ month: '2026-09' }],
  'Read monthly rentals': [{ Date: '2026-09-02', Amount: '1,000' }],
  'Read monthly expenses': [{ Date: '2026-09-03', Amount: 100 }],
  'Read partners': [{ Name: 'Sam', Phone: '6011', 'Share %': '50%' }, { Name: 'Lee', Phone: '', 'Share %': 0.5 }],
  'Read adjustments': [{ Month: '2026-09', Partner: 'Sam', Amount: -10 }],
  'Read settings': [{ Setting: 'Service %', Value: '10%' }],
};
result = await execute(settlementCode, settlementSources, []);
assert.equal(result.length, 2);
assert.equal(result[0].json['Final Share'], 395);
assert.equal(result[1].json['Final Share'], 405);

result = await execute(settlementCode, settlementSources, [{ Month: '2026-09', Partner: 'Sam' }]);
assert.deepEqual(result, []);

for (const workflow of [main, monthEnd, tracking]) {
  const names = new Set(workflow.nodes.map(item => item.name));
  for (const [source, connection] of Object.entries(workflow.connections)) {
    assert(names.has(source), `Missing source node ${source}`);
    for (const output of connection.main) for (const edge of output) assert(names.has(edge.node), `Missing target node ${edge.node}`);
  }
}

console.log('All offline workflow simulations passed.');
