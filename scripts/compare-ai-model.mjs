import {interpret,makePlan,MODEL} from '../telegram-bridge/conversation.mjs';

const now=new Date('2026-10-28T02:00:00Z');
const cases=[
  ['booking',[{role:'user',content:'Book at 9 a.m. by Ravi for three hours today'}]],
  ['correction',[{role:'user',content:'Book at 9 a.m. by Ravi for three hours today'},{role:'assistant',content:'Please check: Ravi, 2026-10-28 09:00 to 12:00. Reply yes to save or send a correction.'},{role:'user',content:'Actually make it tomorrow at ten'}]],
  ['expense',[{role:'user',content:'I paid 50 to fix the tyre'}]],
  ['return',[{role:'user',content:'the bike came back and we collected 400'}]],
];
for(const [name,messages] of cases){
  const start=performance.now();
  try {
    const result=makePlan(await interpret(messages,now),now);
    console.log(JSON.stringify({model:MODEL,case:name,seconds:Math.round((performance.now()-start)/100)/10,kind:result.kind,command:result.command||'',reply:result.reply.slice(0,100)}));
  } catch(error) {
    console.log(JSON.stringify({model:MODEL,case:name,seconds:Math.round((performance.now()-start)/100)/10,error:error.message}));
  }
}
