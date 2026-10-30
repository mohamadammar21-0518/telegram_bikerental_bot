import assert from 'node:assert/strict';
import {createConversation,fastFollowup,fastInterpret,makePlan,mentionsOtherBike,singleBikeCommand} from '../telegram-bridge/conversation.mjs';

const complete={intent:'out',bike:'3',renter:'Ravi',amount:'',reason:'',date:'',start:'',end:''};
assert.equal(makePlan(complete,new Date('2026-10-28T02:00:00Z')).command,'out 3 Ravi');
assert.equal(makePlan({...complete,bike:''}).command,'out 3 Ravi');
assert.equal(singleBikeCommand('out Ravi'),'out 3 Ravi');
assert.equal(singleBikeCommand('in 400'),'in 3 400');
assert.equal(singleBikeCommand('rent Ravi 10:00-14:00 400'),'rent 3 Ravi 10:00-14:00 400');
assert.equal(singleBikeCommand('out 3 Ravi'),'out 3 Ravi');
assert.equal(singleBikeCommand('Book at 9 a.m. by Ravi for three hours today'),'Book at 9 a.m. by Ravi for three hours today');
assert.equal(makePlan({intent:'expense',bike:'2',renter:'',amount:'50',reason:'puncture repair',date:'today',start:'',end:''}).kind,'ask');
assert.equal(mentionsOtherBike('out 9 Ravi'),true);
assert.equal(mentionsOtherBike('book bike 9 for Ravi tomorrow'),true);
assert.equal(mentionsOtherBike('expense 50 repair bike 9'),true);
assert.equal(mentionsOtherBike('out 3 Ravi'),false);
assert.equal(makePlan(fastInterpret('Ravi took the bike')).command,'out 3 Ravi');
assert.equal(makePlan(fastInterpret('the bike returned and paid RM400')).command,'in 3 400.00');
assert.equal(makePlan(fastInterpret('spent RM50 on repair')).command,'expense 50.00 repair');
assert.equal(makePlan(fastInterpret('is the bike available?')).command,'status');
assert.equal(makePlan(fastInterpret('Book for Ammar today at 9 AM for three hours'),new Date('2026-10-28T02:00:00Z')).command,'book 3 Ammar 2026-10-28 09:00-12:00');
assert.equal(makePlan(fastInterpret('Reserve Ravi tomorrow at 11:30 PM for two hours'),new Date('2026-10-28T02:00:00Z')).command,'book 3 Ravi 2026-10-29 23:30-01:30');
assert.equal(fastInterpret('Ravi took the bike yesterday'),null);
const booking=fastInterpret('Book for Ammar today at 9 AM for three hours');
assert.equal(makePlan(fastFollowup('Actually make it tomorrow at ten',booking),new Date('2026-10-28T02:00:00Z')).command,'book 3 Ammar 2026-10-29 10:00-13:00');
assert.equal(makePlan(fastFollowup('today, not two days',booking),new Date('2026-10-28T02:00:00Z')).command,'book 3 Ammar 2026-10-28 09:00-12:00');
assert.equal(makePlan(fastFollowup('Actually Ravi',booking),new Date('2026-10-28T02:00:00Z')).command,'book 3 Ravi 2026-10-28 09:00-12:00');
assert.equal(makePlan(fastFollowup('No, make it 10 AM',booking),new Date('2026-10-28T02:00:00Z')).command,'book 3 Ammar 2026-10-28 10:00-13:00');
assert.equal(makePlan(fastFollowup('actually RM500',{...complete,intent:'in',amount:'400'})).command,'in 3 500.00');

const sessions={};
const writes=[];
const request=async (userId,command)=>{
  if(userId==='blocked') return {authorized:false,reply:'🔒 Your Telegram ID is blocked'};
  if(command==='__authorize') return {authorized:true,reply:'authorized'};
  writes.push(command); return {authorized:true,reply:'SAVED '+command};
};
const extracts=[
  {...complete,renter:''},
  complete,
  {intent:'in',bike:'3',renter:'',amount:'400',reason:'',date:'',start:'',end:''},
];
const talk=createConversation({sessions,save:()=>{},request,extract:async()=>extracts.shift(),now:()=>new Date('2026-10-28T02:00:00Z')});
assert.match(await talk({userId:'1',text:'Someone took the bike',updateId:'1'}),/Who is renting/);
assert.equal(writes.length,0);
assert.match(await talk({userId:'1',text:'Ravi',updateId:'2'}),/Please check/);
assert.equal(writes.length,0);
assert.match(await talk({userId:'1',text:'yes',updateId:'3'}),/SAVED out 3 Ravi/);
assert.deepEqual(writes,['out 3 Ravi']);
const saveThisTalk=createConversation({sessions:{},save:()=>{},request,extract:async()=>complete,now:()=>new Date('2026-10-28T02:00:00Z')});
await saveThisTalk({userId:'2',text:'Ravi took the bike',updateId:'7'});
assert.match(await saveThisTalk({userId:'2',text:'save this',updateId:'8'}),/SAVED out 3 Ravi/);
assert.deepEqual(writes,['out 3 Ravi','out 3 Ravi']);
await talk({userId:'1',text:'bike 3 returned paid 400',updateId:'4'});
assert.match(await talk({userId:'1',text:'cancel',updateId:'5'}),/Cancelled/);
assert.deepEqual(writes,['out 3 Ravi','out 3 Ravi']);
assert.match(await talk({userId:'blocked',text:'Ravi took bike 3',updateId:'6'}),/blocked/);
assert.match(await talk({userId:'1',text:'out 9 Ravi',updateId:'6b'}),/one motorbike/);
assert.deepEqual(writes,['out 3 Ravi','out 3 Ravi']);
let authCalls=0;
const voiceTalk=createConversation({sessions:{},save:()=>{},request:async()=>{authCalls++;return {authorized:true,reply:'authorized'};},extract:async()=>complete,now:()=>new Date('2026-10-28T02:00:00Z')});
assert.match(await voiceTalk({userId:'voice',text:'Ravi took the bike',updateId:'9',authorization:{authorized:true,reply:'authorized'}}),/Please check/);
assert.equal(authCalls,0);
let fallbackCalls=0;
const naturalTalk=createConversation({sessions:{},save:()=>{},request,extract:async()=>{fallbackCalls++;throw Error('AI should not be needed');},now:()=>new Date('2026-10-28T02:00:00Z')});
assert.match(await naturalTalk({userId:'3',text:'Book for Ammar today at 9 AM for three hours',updateId:'10'}),/Start: 2026-10-28 09:00/);
assert.match(await naturalTalk({userId:'3',text:'Actually make it tomorrow at ten',updateId:'11'}),/Start: 2026-10-29 10:00/);
assert.match(await naturalTalk({userId:'3',text:'save this',updateId:'12'}),/SAVED book 3 Ammar 2026-10-29 10:00-13:00/);
assert.equal(fallbackCalls,0);
console.log('Conversation clarification, confirmation, cancellation, and authorization tests passed.');
