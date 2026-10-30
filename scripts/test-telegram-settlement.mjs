import fs from 'node:fs';
import assert from 'node:assert/strict';
const w=JSON.parse(fs.readFileSync('deliverables/Motorbike_Rental_Telegram_Month_End.json','utf8'))[0];
const code=w.nodes.find(n=>n.name==='Calculate settlement').parameters.jsCode;
const rows={
  'Read monthly rentals':[{Date:'2030-01-10',Amount:1000}],
  'Read monthly expenses':[{Date:'2030-01-10',Amount:100}],
  'Read partners':['A','B','C','D','E'].map((Name,i)=>({Name,'Share %':0.2,'Telegram ID':String(i+1)})),
  'Read adjustments':[], 'Read settings':[{Setting:'Service %',Value:0.1}],
};
const $=name=>({first:()=>({json:{month:'2030-01'}}),all:()=>rows[name].map(json=>({json}))});
const run=existing=>new Function('$','$input',code)($,{all:()=>existing.map(json=>({json}))});
const first=run([]);
assert.equal(first.length,5);
assert.equal(first[0].json['Final Share'],162);
const remaining=run([{Month:'2030-01',Partner:'A'}]);
assert.equal(remaining.length,4);
assert.ok(remaining.every(x=>x.json.Partner!=='A'));
assert.equal(run(first.map(x=>x.json)).length,0);
console.log('Settlement totals, partial-run recovery, and repeated-run protection passed.');
