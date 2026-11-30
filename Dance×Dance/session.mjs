import {MOVE_KINDS} from './moves.mjs?v=20261129-moves1';
import {COUNTDOWN_MS} from './countdown.mjs?v=20261129-countdown1';
// Pure session rules. Only the p5.party host publishes the returned state.
import {defaultTracks,reconcileTracks,validateTracks} from './tracks.mjs?v=20261130-opening1';
export const PROTOCOL=14;
export const ROUND_GOALS=Object.freeze([30,35,40,45,50]);
export const PLAY_MS=90000;
export const COLORS=['#ff00ff','#ceff60','#00e5e9','#ff98da','#ff7845'];
const copy=value=>JSON.parse(JSON.stringify(value));
const validId=value=>typeof value==='string'&&/^[a-f0-9-]{16,64}$/.test(value);
export function initialControls(){return {angleL:0,angleR:0,tempoL:.5,tempoR:.5,volumeL:.8,volumeR:.3,padL:1,padR:1,trackL:'bad-romance',trackR:'bad-romance',pressedL:null,pressedR:null,playingL:false,playingR:false,eqHiL:0,eqMidL:0,eqLowL:0,eqHiR:0,eqMidR:0,eqLowR:0};}
export function createSession(epoch,now=Date.now(),tracks=defaultTracks()){
 const playlist=validateTracks(tracks);
 return {protocol:PROTOCOL,epoch,revision:0,phase:'waiting',deadline:null,startedAt:null,finishedAt:null,openingTrack:null,goal:null,remaining:0,movementStep:0,round:1,dancerMove:null,playlist,playlistVersion:0,controls:reconcileTracks(initialControls(),playlist),members:[],acks:{},excluded:[],events:[],result:null,cue:0,hostTime:now};
}
function begin(s,now){s.phase='countdown';s.deadline=now+COUNTDOWN_MS;s.hostTime=now;s.openingTrack=null;s.goal=null;s.remaining=0;s.movementStep=0;s.dancerMove=null;s.controls=reconcileTracks(initialControls(),s.playlist);s.events=[];s.result=null;s.cue=0;s.startedAt=null;s.finishedAt=null;s.members.forEach(m=>m.role=null);}
function command(s,member,peer,c,now,bothPresent,random){
 if(c.epoch!==s.epoch)throw new Error('연결 정보가 바뀌었어요. 다시 시도해주세요.');
 if(c.name==='leave'){
  s.excluded=[...s.excluded,peer.stream].slice(-32);s.members=s.members.filter(m=>m.id!==member.id);
  // The other phone must still be able to leave from its completion screen.
  if(s.phase!=='complete'||!s.members.length){s.round++;s.phase='waiting';s.deadline=null;s.members.forEach(m=>m.role=null);}
  s.controls.pressedL=s.controls.pressedR=null;return;
 }
 if(c.round!==s.round)throw new Error('새 라운드가 시작됐어요. 다시 시도해주세요.');
 if(c.name==='restart'){
  if(s.phase!=='complete'||s.result!=='timeout'||c.body?.round!==s.round)throw new Error('시간 종료 후 다시 시작할 수 있어요.');
  if(!bothPresent)throw new Error('두 기기가 연결되면 다시 시작해주세요.');
  s.round++;begin(s,now);return;
 }
 if(c.name==='ready'){
  if(member.role!=='dancer')throw new Error('댄서 기기에서 준비해주세요.');
  if(s.phase==='preparing'&&c.body?.epoch===s.epoch&&c.body?.round===s.round&&bothPresent){
   s.goal=ROUND_GOALS[Math.floor(random()*ROUND_GOALS.length)];
   s.remaining=s.goal;
   s.phase='playing';s.hostTime=now;s.deadline=null;
  }
  return;
 }
 if(c.name==='cueSeen'){
  const seen=c.body;
  if(member.role==='dancer'&&s.phase==='playing'&&s.deadline===null&&s.dancerMove&&seen?.epoch===s.epoch
     &&seen.round===s.round&&Number.isInteger(seen.cue)&&seen.cue>0&&seen.cue<=s.cue){
   s.startedAt=now;s.deadline=now+PLAY_MS;s.hostTime=now;
  }
  return;
 }
 if(c.name==='gesture'){
  if(member.role!=='dancer')throw new Error('댄서의 움직임만 기록해요.');
  const hit=c.body;
  if(s.phase!=='playing'||s.deadline===null||!s.dancerMove||hit?.epoch!==s.epoch||hit.round!==s.round||
     hit.cue!==s.cue||hit.kind!==s.dancerMove.kind)return;
  if(typeof hit.event!=='string'||!hit.event||hit.event.length>100||s.events.includes(hit.event))return;
  s.events.push(hit.event);
  if(--s.remaining===0)finish(s,'success',now);
  return;
 }
 if(c.name==='move'){
  if(member.role!=='dj')throw new Error('DJ만 동작을 보낼 수 있어요.');
  if(s.phase!=='playing')return;
  const move=c.body;
  if(move?.epoch!==s.epoch||move?.round!==s.round)throw new Error('새 라운드가 시작됐어요.');
  if(!MOVE_KINDS.includes(move.kind)||!Number.isSafeInteger(move.serial)||move.serial<1)throw new Error('올바르지 않은 DJ 동작이에요.');
  if(s.dancerMove?.stream===peer.stream&&move.serial<=s.dancerMove.serial)return;
  if(s.dancerMove?.kind!==move.kind)s.cue++;
  s.dancerMove={kind:move.kind,serial:move.serial,stream:peer.stream};return;
 }
 if(c.name==='controls'){
  if(member.role!=='dj')throw new Error('DJ만 박스를 조작할 수 있어요.');
  if(s.phase!=='playing')return;
  const patch=c.body?.patch;if(!patch||typeof patch!=='object'||Array.isArray(patch))throw new Error('조작 정보가 올바르지 않아요.');
  if(Object.keys(patch).some(key=>key.startsWith('pad'))&&c.body.playlistVersion!==undefined&&c.body.playlistVersion!==s.playlistVersion)throw new Error('곡 목록이 바뀌었어요. 패드를 다시 눌러주세요.');
  const clean={};for(const [key,value] of Object.entries(patch)){
   if(!Object.hasOwn(s.controls,key))throw new Error('알 수 없는 컨트롤이에요.');
   if(key.startsWith('track'))throw new Error('하단 패드에서 곡을 선택해주세요.');
   if(key.startsWith('playing')){if(typeof value!=='boolean'||(value&&!s.controls['track'+key.slice(-1)]))throw new Error('재생할 트랙을 확인해주세요.');clean[key]=value;}
   else if(key.startsWith('pressed')&&value===null)clean[key]=null;
   else{
    if(typeof value!=='number'||!Number.isFinite(value))throw new Error('숫자 값이 올바르지 않아요.');
    const [low,high]=key.startsWith('eq')?[-12,12]:key.startsWith('angle')?[-1000000,1000000]:/^(pad|pressed)/.test(key)?[0,3]:[0,1];
    clean[key]=Math.max(low,Math.min(high,value));if(/^(pad|pressed)/.test(key))clean[key]=Math.trunc(clean[key]);
   }
  }
  for(const side of ['L','R'])if(Object.hasOwn(clean,'pad'+side)){
   const index=clean['pad'+side],track=s.playlist[index];if(!track)throw new Error('빈 패드에는 곡을 추가해주세요.');
   // A subsequent Play tap may share the same network batch as pad selection.
   if(track.id!==s.controls['track'+side])Object.assign(clean,{['track'+side]:track.id,['playing'+side]:clean['playing'+side]??false,['tempo'+side]:.5,['angle'+side]:0});
  }
  Object.assign(s.controls,clean);return;
 }
 throw new Error('알 수 없는 요청이에요.');
}
function finish(s,result,now){
 s.phase='complete';s.result=result;s.finishedAt=now;s.deadline=null;
 s.controls.pressedL=s.controls.pressedR=null;s.controls.playingL=s.controls.playingR=false;
}
export function stepSession(previous,profiles,now,random=Math.random){
 const s=copy(previous);const before=JSON.stringify(s);
 if(s.phase==='playing'&&s.deadline!==null&&now>=s.deadline)finish(s,'timeout',s.deadline);
 const all=profiles.filter(p=>p&&p.protocol===PROTOCOL&&validId(p.id)&&validId(p.stream)&&Number.isFinite(p.observedAt));
 // One active tab per physical device; observers never reserve either player slot.
 const mobile=new Map();for(const p of all){
  if(p.kind!=='mobile'||!p.active||s.excluded.includes(p.stream)||now-p.observedAt>=15000)continue;
  const current=mobile.get(p.id);if(!current||p.joinedAt>current.joinedAt||(p.joinedAt===current.joinedAt&&p.stream>current.stream))mobile.set(p.id,p);
 }
 let removed=false;
 for(const m of [...s.members]){
  const p=mobile.get(m.id);
  if(p){m.lastSeen=p.observedAt;m.stream=p.stream;}
  else if(all.some(p=>p.id===m.id&&p.stream===m.stream&&p.active===false)||((s.phase!=='playing'||s.deadline===null)&&now-Math.max(m.lastSeen,s.finishedAt??-Infinity)>=60000)){s.members=s.members.filter(x=>x.id!==m.id);removed=true;}
 }
 if(removed){if(s.phase!=='complete'||!s.members.length){s.phase='waiting';s.deadline=null;s.members.forEach(m=>m.role=null);s.round++;}s.controls.pressedL=s.controls.pressedR=null;}
 const newcomers=[...mobile.values()].sort((a,b)=>a.joinedAt-b.joinedAt||a.id.localeCompare(b.id));
 for(const p of newcomers){
  if(s.members.length===2)break;
  if(!s.members.some(m=>m.id===p.id)){
   if(s.phase==='complete'){s.round++;s.phase='waiting';s.deadline=null;s.members.forEach(m=>m.role=null);}
   s.members.push({id:p.id,stream:p.stream,role:null,lastSeen:p.observedAt});
  }
 }
 const bothLive=s.members.length===2&&s.members.every(m=>mobile.has(m.id));
 if(s.phase==='waiting'&&bothLive)begin(s,now);
 if((s.phase==='countdown'||s.phase==='role')&&!bothLive){s.phase='waiting';s.deadline=null;s.members.forEach(m=>m.role=null);}
 if(s.phase==='countdown'&&now>=s.deadline){
  const dancer=random()<.5?0:1;s.members.forEach((m,i)=>m.role=i===dancer?'dancer':'dj');s.phase='role';s.deadline+=2000;
 }
 if(s.phase==='role'&&now>=s.deadline){s.phase='preparing';s.deadline=null;}
 // Computers manage tracks without taking a mobile player slot.
 for(const p of all){
  const c=p.command;
  if(!p.active||s.excluded.includes(p.stream)||now-p.observedAt>=15000||c?.name!=='playlist'
   ||!Number.isSafeInteger(c.seq)||c.seq<1||c.seq<=(s.acks[p.stream]?.seq||0))continue;
  let error=null;try{
   if(c.epoch!==s.epoch)throw new Error('연결 정보가 바뀌었어요. 다시 시도해주세요.');
   if(p.kind!=='observer')throw new Error('트랙 설정은 컴퓨터에서만 변경할 수 있어요.');
   if(c.body?.baseVersion!==undefined&&c.body.baseVersion!==s.playlistVersion)throw new Error('다른 기기에서 목록을 변경했어요. 다시 시도해주세요.');
   const playlist=validateTracks(c.body?.tracks);s.controls=reconcileTracks(s.controls,playlist);s.playlist=playlist;s.playlistVersion++;
  }catch(e){error=e.message;}
  s.acks[p.stream]={seq:c.seq,error};
 }
 // Apply a simultaneous DJ cue change before evaluating any dancer report.
 for(const member of [...s.members].sort((a,b)=>Number(b.role==='dj')-Number(a.role==='dj'))){
  const p=mobile.get(member.id);if(!p||p.stream!==member.stream)continue;
  const movement=p.movement;
  if(s.phase==='playing'&&member.role==='dancer'&&movement?.epoch===s.epoch&&movement.round===s.round
     &&Number.isSafeInteger(movement.step)&&movement.step>s.movementStep)s.movementStep=movement.step;
  const c=p.command;if(!c||!Number.isSafeInteger(c.seq)||c.seq<1||c.seq<=(s.acks[p.stream]?.seq||0))continue;
  let error=null;try{command(s,member,p,c,now,bothLive&&s.members.every(m=>mobile.get(m.id)?.visible!==false&&now-m.lastSeen<5000),random);}catch(e){error=e.message;}
  s.acks[p.stream]={seq:c.seq,error};
 }
 if(s.phase==='playing'&&s.openingTrack===null){
  const dj=s.members.find(m=>m.role==='dj');
  const available=mobile.get(dj?.id)?.availableTracks||[];
  const playable=s.playlist.filter(track=>track.src||available.includes(track.id));
  if(playable.length){
   const track=playable[Math.floor(random()*playable.length)];
   s.openingTrack=track.id;
   Object.assign(s.controls,{trackL:track.id,padL:s.playlist.indexOf(track),tempoL:.5,playingL:true});
  }
 }
 if(now-s.hostTime>=1000)s.hostTime=now;
 // Keep acknowledgements bounded while retaining active and recently connected clients.
 const ackKeys=Object.keys(s.acks);if(ackKeys.length>64)for(const key of ackKeys.slice(0,ackKeys.length-64))if(!s.members.some(m=>m.stream===key))delete s.acks[key];
 if(JSON.stringify(s)===before)return null;
 s.revision=previous.revision+1;return s;
}
export function viewSession(s,id,now=Date.now()){
 return {openingTrack:s.openingTrack,result:s.result,cue:s.cue,dancerMove:s.dancerMove?copy(s.dancerMove):null,countdownMs:s.phase==='countdown'?Math.max(0,Math.min(COUNTDOWN_MS,s.deadline-s.hostTime)):null,epoch:s.epoch,phase:s.phase,deadline:s.deadline===null?null:s.deadline/1000,role:s.members.find(m=>m.id===id)?.role||null,
  admitted:s.members.some(m=>m.id===id),online:s.members.filter(m=>now-m.lastSeen<15000).length,goal:s.goal,remaining:s.remaining,round:s.round,revision:s.revision,
  serverTime:now/1000,movementStep:s.movementStep,color:COLORS[s.movementStep%COLORS.length],playlist:copy(s.playlist),playlistVersion:s.playlistVersion,controls:copy(s.controls),startedAt:s.startedAt,finishedAt:s.finishedAt};
}
