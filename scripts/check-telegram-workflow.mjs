import fs from 'node:fs';
import assert from 'node:assert/strict';

const workflow=JSON.parse(fs.readFileSync('deliverables/Motorbike_Rental_Telegram.json','utf8'))[0];
const names=new Set(workflow.nodes.map(n=>n.name));
for(const node of workflow.nodes){
  if(node.type==='n8n-nodes-base.code')new Function(node.parameters.jsCode);
  for(const match of JSON.stringify(node.parameters).matchAll(/\$\('([^']+)'\)/g))assert.ok(names.has(match[1]),`${node.name}: missing ${match[1]}`);
}
const booking=workflow.nodes.find(n=>n.name==='Validate booking request').parameters.jsCode;
function draft(text,rows=[]){
  const request={text,date:'2030-01-01',receivedAt:'2030-01-01T00:00:00Z',sender:'999999999',partner:'Test',messageId:'1234567890'};
  const $=name=>({first:()=>({json:request}),all:()=>name==='Read booking drafts'?rows.map(json=>({json})):[]});
  return new Function('$',booking)($)[0].json;
}
assert.equal(draft('book bike 3 for Ravi tomorrow at 10:00-14:00')._action,'append');
assert.equal(draft('Ravi booked bike 3 tomorrow at 10:00-14:00').Start,'2030-01-02T10:00');
assert.equal(draft('book bike 3 for Ravi tomorrow at 22:00-02:00').End,'2030-01-03T02:00');
assert.equal(draft('book bike 3 for Ravi')._action,'reply');
assert.match(draft('book bike 3 for Ravi tomorrow at 10:00-14:00',[{Bike:3,Status:'Booked',Start:'2030-01-02T11:00',End:'2030-01-02T12:00'}]).reply,/conflicting/);
assert.match(draft('book bike 3 for Ravi tomorrow at 10:00-14:00',[{Bike:3,Status:'Booked',Start:'2030-01-02 11:00',End:'2030-01-02 12:00'}]).reply,/conflicting/);
console.log('Node references and booking phrase, overnight, missing-detail, and conflict tests passed.');
