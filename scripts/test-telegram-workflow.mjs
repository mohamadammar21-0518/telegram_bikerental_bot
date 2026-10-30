import fs from 'node:fs';

const secret = fs.readFileSync('telegram-bridge-secret.txt','utf8').trim();
const endpoint = 'http://127.0.0.1:5680/webhook/motorbike-telegram-test-command';
let updateId = Date.now();
const run = async (telegramUserId,text) => {
  const response = await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','x-motorbike-key':secret},body:JSON.stringify({telegramUserId,text,updateId:++updateId}),signal:AbortSignal.timeout(45000)});
  if (!response.ok) throw new Error(`${text}: HTTP ${response.status}`);
  const result = await response.json();
  if (!result.reply) throw new Error(`${text}: empty reply`);
  return result.reply;
};
if (!process.argv.includes('--booking-only')) {
const denied = await run('888888888','status');
if (!denied.includes('Ask Ammar to add it')) throw new Error(`Unexpected access result: ${denied}`);
console.log('Unknown Telegram ID denied.');
const status = await run('999999999','/status');
if (!status.includes('Bike') && !status.includes('All bikes')) throw new Error(`Unexpected status: ${status}`);
console.log('Authorized /status works.');
const out = await run('999999999','out 997 Telegram Test');
if (!out.includes('Bike 997')) throw new Error(`Unexpected OUT: ${out}`);
console.log('OUT saved to test sheet.');
const duplicate = await run('999999999','out 997 Duplicate');
if (!duplicate.includes('already out')) throw new Error(`Duplicate OUT was not stopped: ${duplicate}`);
console.log('Duplicate OUT blocked.');
const returned = await run('999999999','in 997 1');
if (!returned.includes('Bike 997 returned')) throw new Error(`Unexpected IN: ${returned}`);
console.log('IN saved to test sheet.');
const summary = await run('999999999','summary');
if (!summary.includes('Ammar')) throw new Error(`Unexpected summary: ${summary}`);
console.log('Summary works.');
}
const bookingBike = String(900000 + (Date.now() % 100000));
const draft = await run('999999999',`book bike ${bookingBike} for Ravi tomorrow at 10:00-14:00`);
const bookingId = draft.match(/confirm (B[A-Za-z0-9]{6,20})/)?.[1];
if (!bookingId) throw new Error(`Booking draft failed: ${draft}`);
console.log('Future booking draft saved.');
const wrongPartner = await run('888888888',`confirm ${bookingId}`);
if (!wrongPartner.includes('Ask Ammar to add it')) throw new Error(`Unknown partner confirmed a booking: ${wrongPartner}`);
const confirmed = await run('999999999',`confirm ${bookingId}`);
if (!confirmed.startsWith(`Booking ${bookingId} confirmed:`)) throw new Error(`Booking confirmation failed: ${confirmed}`);
console.log('Booking confirmed.');
const duplicateBooking = await run('999999999',`book bike ${bookingBike} for Another tomorrow at 11:00-12:00`);
if (!duplicateBooking.includes('conflicting booking')) throw new Error(`Conflict was not blocked: ${duplicateBooking}`);
console.log('Conflicting booking blocked.');
