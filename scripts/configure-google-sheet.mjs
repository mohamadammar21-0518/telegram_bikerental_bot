import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const sheetId = process.argv[2];
if (!/^[A-Za-z0-9_-]{20,}$/.test(sheetId || '')) throw new Error('Pass a valid Google Sheet ID.');
const run = args => {
  const r = spawnSync('docker', args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr || r.stdout || 'Docker command failed');
  return r.stdout;
};
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backup = path.resolve('backups', 'before-sheet-config-' + stamp);
fs.mkdirSync(backup, { recursive: true });
run(['exec', 'motorbike-n8n', 'n8n', 'export:workflow', '--all', '--output=/tmp/sheet-before.json']);
run(['cp', 'motorbike-n8n:/tmp/sheet-before.json', path.join(backup, 'workflows.json')]);
const workflows = JSON.parse(fs.readFileSync(path.join(backup, 'workflows.json'), 'utf8'));
const names = ['Motorbike Rental - WhatsApp Commands', 'Motorbike Rental - Month End Settlement'];
const selected = names.map(name => {
  const matches = workflows.filter(w => w.name === name);
  if (matches.length !== 1) throw new Error('Expected exactly one workflow named ' + name);
  const w = matches[0];
  if (w.active) throw new Error('Refusing to change an active workflow: ' + name);
  let count = 0;
  for (const n of w.nodes) {
    if (n.type !== 'n8n-nodes-base.googleSheets') continue;
    const doc = n.parameters?.documentId;
    if (!doc || !['YOUR_GOOGLE_SHEET_ID', sheetId].includes(doc.value)) throw new Error('Unexpected Sheet ID on node ' + n.name);
    doc.value = sheetId;
    count++;
  }
  if (!count) throw new Error('No Google Sheets nodes in ' + name);
  console.log(name + ': ' + count + ' Sheet references configured');
  return w;
});
const importFile = path.join(backup, 'configured.json');
fs.writeFileSync(importFile, JSON.stringify(selected, null, 2));
run(['cp', importFile, 'motorbike-n8n:/tmp/sheet-configured.json']);
console.log(run(['exec', 'motorbike-n8n', 'n8n', 'import:workflow', '--input=/tmp/sheet-configured.json', '--activeState=false']));
run(['exec', 'motorbike-n8n', 'n8n', 'export:workflow', '--all', '--output=/tmp/sheet-after.json']);
run(['cp', 'motorbike-n8n:/tmp/sheet-after.json', path.join(backup, 'after.json')]);
const after = JSON.parse(fs.readFileSync(path.join(backup, 'after.json'), 'utf8'));
for (const expected of selected) {
  const actual = after.find(w => w.id === expected.id);
  if (!actual || actual.active || actual.nodes.filter(n => n.type === 'n8n-nodes-base.googleSheets').some(n => n.parameters.documentId?.value !== sheetId)) throw new Error('Verification failed: ' + expected.name);
}
console.log('Verified inactive workflows. Recovery backup: ' + path.join(backup, 'workflows.json'));
