// Update only the existing command workflow; add/update the tracking companion.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const run = args => {
  const r=spawnSync('docker',args,{encoding:'utf8'});
  if(r.status!==0) throw new Error(r.stderr || r.stdout || 'Docker command failed');
  return r.stdout;
};
const stamp=new Date().toISOString().replace(/[:.]/g,'-');
const backup=path.resolve('backups','before-tracking-'+stamp);
fs.mkdirSync(backup,{recursive:true});
run(['exec','motorbike-n8n','n8n','export:workflow','--all','--output=/tmp/tracking-before.json']);
run(['cp','motorbike-n8n:/tmp/tracking-before.json',path.join(backup,'workflows.json')]);
const existing=JSON.parse(fs.readFileSync(path.join(backup,'workflows.json'),'utf8'));
const main=JSON.parse(fs.readFileSync('deliverables/Motorbike_Rental_WhatsApp.json','utf8'));
const tracking=JSON.parse(fs.readFileSync('deliverables/Motorbike_Rental_Tracking.json','utf8'));
for (const next of [main,tracking]) {
  const matches=existing.filter(w=>w.name===next.name);
  if(matches.length>1) throw new Error('Ambiguous existing workflow: '+next.name);
  const prev=matches[0];
  if(prev?.active) throw new Error('Refusing to overwrite an active workflow: '+prev.name);
  if(prev) {
    const unexpected=prev.nodes.filter(n=>!next.nodes.some(x=>x.name===n.name));
    if(unexpected.length) throw new Error('Existing workflow has additional nodes; review before replacement: '+unexpected.map(n=>n.name).join(', '));
    next.id=prev.id;
    for(const n of next.nodes) {
      const old=prev.nodes.find(x=>x.name===n.name);
      if(old?.credentials) n.credentials=old.credentials;
      if(old?.parameters.documentId) n.parameters.documentId=old.parameters.documentId;
      if(old?.parameters.phoneNumberId) n.parameters.phoneNumberId=old.parameters.phoneNumberId;
    }
    if(next===main) {
      const source=prev.nodes.find(n=>n.name==='Read rentals');
      for(const name of ['Read ride availability','Read booking drafts','Read booking rentals','Read booking confirmation','Read confirmation rentals','Append booking draft','Update confirmed booking']) {
        const target=next.nodes.find(n=>n.name===name);
        if(source?.credentials) target.credentials=source.credentials;
        if(source?.parameters.documentId) target.parameters.documentId=source.parameters.documentId;
      }
    }
  } else next.id='MotorbikeTrackingV1';
  next.active=false;
}
const file=path.join(backup,'tracking-import.json');
fs.writeFileSync(file,JSON.stringify([main,tracking],null,2));
run(['cp',file,'motorbike-n8n:/tmp/tracking-import.json']);
console.log(run(['exec','motorbike-n8n','n8n','import:workflow','--input=/tmp/tracking-import.json','--activeState=false']));
run(['exec','motorbike-n8n','n8n','export:workflow','--all','--output=/tmp/tracking-after.json']);
run(['cp','motorbike-n8n:/tmp/tracking-after.json',path.join(backup,'after.json')]);
const after=JSON.parse(fs.readFileSync(path.join(backup,'after.json'),'utf8'));
for(const expected of [main,tracking]) {
  const actual=after.find(w=>w.id===expected.id);
  if(!actual || actual.active || actual.nodes.length!==expected.nodes.length || new Set(actual.nodes.map(n=>n.name)).size!==actual.nodes.length) throw new Error('Import verification failed');
  console.log(actual.name+': '+actual.nodes.length+' unique nodes, inactive, ID '+actual.id);
}
console.log('Recovery export: '+path.join(backup,'workflows.json'));
