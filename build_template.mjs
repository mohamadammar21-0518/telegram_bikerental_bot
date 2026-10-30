import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Workbook, SpreadsheetFile } from 'file:///C:/Users/User/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/@oai/artifact-tool/dist/artifact_tool.mjs';

const outputDir = new URL('./deliverables/', import.meta.url);
await fs.mkdir(outputDir, { recursive: true });

const wb = Workbook.create();
const specs = [
  ['Monthly Summary', ['Month', 'Rental Income', 'Expenses', 'Net Before Service', 'Service %', 'Service Amount', 'Distributable', 'Partner', 'Share %', 'Base Share', 'Adjustments', 'Final Share']],
  ['Rentals', ['Date', 'Bike', 'Renter', 'Start', 'End', 'Duration', 'Amount', 'Collected by']],
  ['Expenses', ['Date', 'Amount', 'Reason', 'Bike', 'Paid by']],
  ['Bookings', ['ID', 'Bike', 'Renter', 'Start', 'End', 'Status', 'Booked by', 'Partner phone', 'Created at', 'Confirmed at', 'Message ID', 'Original message']],
  ['Partners', ['Name', 'Phone', 'Share %']],
  ['Adjustments', ['Month', 'Partner', 'Amount', 'Note']],
  ['Settings', ['Setting', 'Value']],
];

for (const [name] of specs) wb.worksheets.add(name);

const navy = '#17324D';
const blue = '#2F75B5';
const paleBlue = '#DCE6F1';
const paleYellow = '#FFF2CC';
const gray = '#E7E6E6';
const font = 'Arial';

for (const [name, headers] of specs) {
  const ws = wb.worksheets.getItem(name);
  ws.showGridLines = false;
  ws.getRangeByIndexes(0, 0, 1, headers.length).values = [headers];
  ws.getRangeByIndexes(0, 0, 1, headers.length).format = {
    fill: navy,
    font: { name: font, size: 10, bold: true, color: '#FFFFFF' },
    horizontalAlignment: 'center',
    verticalAlignment: 'center',
    wrapText: true,
    borders: { preset: 'inside', style: 'thin', color: '#FFFFFF' },
  };
  ws.getRangeByIndexes(0, 0, 200, headers.length).format.font = { name: font, size: 10, color: '#222222' };
  ws.getRangeByIndexes(0, 0, 200, headers.length).format.verticalAlignment = 'center';
  ws.getRangeByIndexes(0, 0, 1, headers.length).format.rowHeight = 30;
  ws.freezePanes.freezeRows(1);
}

const partners = wb.worksheets.getItem('Partners');
partners.getRange('A2:C6').values = [
  ['Partner 1', '', 0.2],
  ['Partner 2', '', 0.2],
  ['Partner 3', '', 0.2],
  ['Partner 4', '', 0.2],
  ['Partner 5', '', 0.2],
];
partners.getRange('B2:C6').format.fill = paleYellow;
partners.getRange('C2:C100').format.numberFormat = '0.0%';
partners.getRange('A1:C6').format.borders = { preset: 'outside', style: 'thin', color: '#A6A6A6' };
partners.getRange('A1:C100').format.autofitColumns();
partners.getRange('A:A').format.columnWidth = 18;
partners.getRange('B:B').format.columnWidth = 20;
partners.getRange('C:C').format.columnWidth = 12;

const settings = wb.worksheets.getItem('Settings');
settings.getRange('A2:B2').values = [['Service %', 0.1]];
settings.getRange('B2').format.fill = paleYellow;
settings.getRange('B2').format.numberFormat = '0.0%';
settings.getRange('A1:B2').format.borders = { preset: 'outside', style: 'thin', color: '#A6A6A6' };
settings.getRange('A:A').format.columnWidth = 20;
settings.getRange('B:B').format.columnWidth = 14;

const rentals = wb.worksheets.getItem('Rentals');
rentals.getRange('A2:A2000').format.numberFormat = 'yyyy-mm-dd';
rentals.getRange('D2:E2000').format.numberFormat = 'hh:mm';
rentals.getRange('F2:F2000').format.numberFormat = '[h]" hrs "mm" min"';
rentals.getRange('G2:G2000').format.numberFormat = '#,##0.00';
rentals.getRange('A:H').format.autofitColumns();
rentals.getRange('A:A').format.columnWidth = 13;
rentals.getRange('B:B').format.columnWidth = 10;
rentals.getRange('C:C').format.columnWidth = 20;
rentals.getRange('D:F').format.columnWidth = 14;
rentals.getRange('G:G').format.columnWidth = 14;
rentals.getRange('H:H').format.columnWidth = 20;

const expenses = wb.worksheets.getItem('Expenses');
expenses.getRange('A2:A2000').format.numberFormat = 'yyyy-mm-dd';
expenses.getRange('B2:B2000').format.numberFormat = '#,##0.00';
expenses.getRange('A:E').format.autofitColumns();
expenses.getRange('A:A').format.columnWidth = 13;
expenses.getRange('B:B').format.columnWidth = 14;
expenses.getRange('C:C').format.columnWidth = 35;
expenses.getRange('D:D').format.columnWidth = 10;
expenses.getRange('E:E').format.columnWidth = 20;

const bookings = wb.worksheets.getItem('Bookings');
bookings.getRange('A:A').format.columnWidth = 17;
bookings.getRange('B:B').format.columnWidth = 10;
bookings.getRange('C:C').format.columnWidth = 20;
bookings.getRange('D:E').format.columnWidth = 22;
bookings.getRange('F:F').format.columnWidth = 22;
bookings.getRange('G:G').format.columnWidth = 18;
bookings.getRange('H:H').format.columnWidth = 19;
bookings.getRange('I:J').format.columnWidth = 22;
bookings.getRange('K:K').format.columnWidth = 38;
bookings.getRange('L:L').format.columnWidth = 45;

const adjustments = wb.worksheets.getItem('Adjustments');
adjustments.getRange('A2:A1000').format.numberFormat = 'yyyy-mm';
adjustments.getRange('C2:C1000').format.numberFormat = '#,##0.00;[Red]-#,##0.00';
adjustments.getRange('A:D').format.autofitColumns();
adjustments.getRange('A:A').format.columnWidth = 13;
adjustments.getRange('B:B').format.columnWidth = 20;
adjustments.getRange('C:C').format.columnWidth = 14;
adjustments.getRange('D:D').format.columnWidth = 35;

const summary = wb.worksheets.getItem('Monthly Summary');
summary.getRange('A2:A1000').format.numberFormat = 'yyyy-mm';
summary.getRange('B2:D1000').format.numberFormat = '#,##0.00';
summary.getRange('E2:E1000').format.numberFormat = '0.0%';
summary.getRange('F2:G1000').format.numberFormat = '#,##0.00';
summary.getRange('I2:I1000').format.numberFormat = '0.0%';
summary.getRange('J2:L1000').format.numberFormat = '#,##0.00;[Red]-#,##0.00';
summary.getRange('A:L').format.autofitColumns();
summary.getRange('A:A').format.columnWidth = 13;
summary.getRange('H:H').format.columnWidth = 20;
summary.getRange('B:G').format.columnWidth = 17;
summary.getRange('I:L').format.columnWidth = 15;
summary.tabColor = navy;
partners.tabColor = blue;
settings.tabColor = blue;

for (const name of ['Rentals', 'Expenses', 'Adjustments', 'Bookings']) {
  const ws = wb.worksheets.getItem(name);
  ws.getRangeByIndexes(1, 0, 199, specs.find(([n]) => n === name)[1].length).format.fill = '#FFFFFF';
}

wb.recalculate();

for (const [name, headers] of specs) {
  const check = await wb.inspect({
    kind: 'table',
    sheetId: name,
    range: `A1:${String.fromCharCode(64 + headers.length)}6`,
    include: 'values,formulas',
    tableMaxRows: 6,
    tableMaxCols: headers.length,
  });
  console.log(check.ndjson);
  const preview = await wb.render({ sheetName: name, autoCrop: 'all', scale: 1, format: 'png' });
  await fs.writeFile(new URL(`./deliverables/preview-${name.replaceAll(' ', '-').toLowerCase()}.png`, import.meta.url), new Uint8Array(await preview.arrayBuffer()));
}

const errors = await wb.inspect({
  kind: 'match',
  searchTerm: '#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A|#NUM!|#NULL!|#SPILL!|#CALC!',
  options: { useRegex: true, maxResults: 300 },
  summary: 'final formula error scan',
});
console.log(errors.ndjson);

const out = await SpreadsheetFile.exportXlsx(wb);
await out.save(fileURLToPath(new URL('./deliverables/Motorbike_Rental_Bot_Template.xlsx', import.meta.url)));
