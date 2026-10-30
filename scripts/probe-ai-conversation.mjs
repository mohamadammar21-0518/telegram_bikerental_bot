import {interpret, makePlan} from '../telegram-bridge/conversation.mjs';

const now=new Date();
const chat=await interpret([{role:'user',content:'Hi, what can you help me with?'}],now);
const booking=await interpret([{role:'user',content:'Book for Emir today at 9 a.m. for three hours'}],now);
console.log(JSON.stringify({chat:makePlan(chat,now),booking:makePlan(booking,now)}));
