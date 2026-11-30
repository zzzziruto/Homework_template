import test from 'node:test';
import assert from 'node:assert/strict';
import {PROTOCOL,createSession,stepSession,viewSession} from '../session.mjs';
const a='a'.repeat(36),b='b'.repeat(36),c='c'.repeat(36),d='d'.repeat(36);
const peer=(id,at=0,kind='mobile',stream=id)=>({protocol:PROTOCOL,id,stream,kind,active:true,joinedAt:at,ping:at,observedAt:at,command:null});
function fixture(random=()=>0,playlist){let s=createSession('test-epoch',0,playlist);const peers=[peer(a),peer(b)];let time=0;
 const tick=(at=time)=>{time=at;for(const p of peers)p.observedAt=at;const n=stepSession(s,peers,at,random);if(n)s=n;return s;};
 const send=(id,name,body={},at=time)=>{const p=peers.find(p=>p.id===id);p.command={seq:(s.acks[p.stream]?.seq||0)+1,epoch:s.epoch,round:s.round,name,body};return tick(at);};
 const context=()=>({epoch:s.epoch,round:s.round});
 const ready=(at=time)=>send(a,'ready',context(),at);
 const move=(kind,at=time)=>{
  send(b,'move',{...context(),kind,serial:(s.dancerMove?.serial||0)+1},at);
  return send(a,'cueSeen',{...context(),cue:s.cue},at);
 };
 const hit=(event,at=time,patch={})=>send(a,'gesture',{...context(),cue:s.cue,kind:s.dancerMove?.kind,event,...patch},at);
 return {peers,tick,send,ready,move,hit,get state(){return s;}};
}
test('a computer observes; two phones automatically count down and get exactly one role each',()=>{
 const f=fixture();f.peers.splice(1);f.peers.push(peer(c,0,'observer'));assert.equal(f.tick().phase,'waiting');assert.equal(f.state.members.length,1);
 f.peers.push(peer(b,1));assert.equal(f.tick(1).phase,'countdown');assert.ok(f.state.members.every(m=>m.role===null));
 assert.equal(f.state.deadline,3001);assert.equal(viewSession(f.state,b,1).countdownMs,3000);
 f.tick(1001);assert.equal(viewSession(f.state,b,1001).countdownMs,2000);f.tick(2001);assert.equal(viewSession(f.state,b,2001).countdownMs,1000);
 assert.equal(f.tick(3000).phase,'countdown');assert.equal(f.tick(3001).phase,'role');assert.deepEqual(f.state.members.map(m=>m.role).sort(),['dancer','dj']);
 assert.equal(f.tick(5000).phase,'role');assert.equal(f.tick(5001).phase,'preparing');assert.equal(viewSession(f.state,a,5001).role,'dancer');
});
test('each fifth of the random range selects its shared goal at play start',()=>{
 const goals=[30,35,40,45,50];
 for(const [index,goal] of goals.entries()){
  for(const offset of [0,.9999]){
   const draws=[0,(index+offset)/goals.length,.25]; // Role assignment, then mission goal.
   const f=fixture(()=>{assert.ok(draws.length);return draws.shift();});
   f.tick();f.tick(5000);assert.equal(f.state.goal,null);
   f.ready();f.ready();assert.equal(draws.length,0);
   for(const id of [a,b]){
    const view=viewSession(f.state,id);
    assert.equal(view.goal,goal);assert.equal(view.remaining,goal);
   }
   f.move('scratch');f.hit('first');f.move('tempo');
   f.peers[0]=peer(a,5500,'mobile',d);f.tick(5500);f.ready();
   assert.equal(f.state.goal,goal);assert.equal(f.state.remaining,goal-1);
   f.hit('second');assert.equal(f.state.remaining,goal-2);
  }
 }
});
test('the opening draw covers exactly the configured pads, including uploaded tracks',()=>{
 const defaults=createSession('preset').playlist;
 const upload={id:'file-'+'c'.repeat(64),title:'Custom song',artist:'Artist',bpm:128,duration:200,size:5000};
 for(const playlist of [[upload],[defaults[2],upload],defaults,[upload,...defaults]]){
  for(const [pad,track] of playlist.entries()){
   for(const offset of [0,.9999]){
    const draws=[0,.5,(pad+offset)/playlist.length];
    const f=fixture(()=>{assert.ok(draws.length);return draws.shift();},playlist);
    f.tick();f.tick(5000);f.ready();f.ready();f.tick(150000);
    assert.equal(f.state.openingTrack,track.id);assert.equal(f.state.controls.trackL,track.id);
    assert.equal(f.state.controls.padL,pad);assert.equal(f.state.controls.playingL,true);
    assert.equal(f.state.controls.playingR,false);assert.equal(f.state.deadline,null);
    f.move('volume');const deadline=f.state.deadline;
    f.move('tempo',151000);assert.equal(f.state.deadline,deadline);
    assert.equal(f.state.openingTrack,track.id);assert.equal(draws.length,0);
   }
  }
 }
});
test('an empty playlist starts silent and still accepts a first move',()=>{
 const draws=[0,.5],f=fixture(()=>{assert.ok(draws.length);return draws.shift();},[]);
 f.tick();f.tick(5000);f.ready();
 assert.equal(f.state.openingTrack,null);assert.equal(f.state.controls.playingL,false);
 assert.equal(f.state.controls.playingR,false);assert.equal(f.state.deadline,null);
 f.move('volume');assert.equal(f.state.deadline-f.state.startedAt,90000);
});
test('a timeout retry draws again once the new round starts',()=>{
 const draws=[0,.45,0,0,.85,.99];
 const f=fixture(()=>draws.shift());
 f.tick();f.tick(5000);f.ready();assert.equal(f.state.remaining,40);
 assert.equal(f.state.openingTrack,'let-me-love-you');f.move('volume');f.tick(95000);assert.equal(f.state.result,'timeout');
 f.send(b,'restart',{round:f.state.round});
 f.tick(100000);f.ready();f.ready();
 assert.equal(f.state.goal,50);assert.equal(f.state.remaining,50);assert.equal(f.state.openingTrack,'lush-life');f.move('tempo');
 assert.equal(f.state.deadline-f.state.startedAt,90000);assert.equal(draws.length,0);
});
test('only fresh dancer movement in the active round changes the shared display color',()=>{
 const f=fixture();f.tick();f.tick(5000);f.ready();
 const [dancer,dj]=f.peers;
 const movement={epoch:f.state.epoch,round:f.state.round,step:2};
 dj.movement=movement;f.tick();assert.equal(f.state.movementStep,0);
 dancer.movement=movement;f.tick();
 for(const id of [a,b])assert.equal(viewSession(f.state,id).color,'#00e5e9');
 assert.equal(f.state.remaining,30);
 dancer.movement={...movement,step:1};f.move('scratch');f.hit('correct');
 assert.equal(f.state.remaining,29);assert.equal(f.state.movementStep,2);
 const end=f.state.deadline;f.tick(end);
 dancer.movement={...movement,step:4};f.tick(end+1);assert.equal(f.state.movementStep,2);
 f.send(b,'restart',{round:f.state.round});f.tick(end+5001);f.ready();f.tick(end+5100);
 assert.equal(f.state.movementStep,0);assert.equal(viewSession(f.state,b).color,'#ff00ff');
});
test('a third device cannot replace active players and a second tab does not count as a phone',()=>{
 const f=fixture();f.tick();f.peers.push(peer(c,1),peer(a,2,'mobile',d));f.tick(2);
 assert.deepEqual(f.state.members.map(m=>m.id),[a,b]);assert.equal(f.state.members.find(m=>m.id===a).stream,d);
});
test('counts are shared, duplicate commands are ignored and a success remains final after the deadline',()=>{
 const f=fixture();f.tick();f.tick(5000);f.ready();f.move('scratch');
 const first=f.hit('one',5320);assert.equal(first.remaining,29);
 f.tick(5700);assert.equal(f.state.remaining,29);
 f.hit('one',6020);assert.equal(f.state.remaining,29);
 for(let i=1;i<30;i++)f.hit('gesture-'+i,6020+i*320);
 assert.equal(f.state.remaining,0);assert.equal(f.state.phase,'complete');assert.equal(viewSession(f.state,b).remaining,0);
 const finished=f.state.finishedAt;
 f.tick(95001);f.hit('after-timeout',95002);f.send(b,'restart',{round:1});
 assert.equal(f.state.result,'success');assert.equal(f.state.deadline,null);
 assert.equal(f.state.finishedAt,finished);assert.equal(f.state.round,1);assert.equal(f.state.remaining,0);
 assert.equal(viewSession(f.state,a).result,viewSession(f.state,b).result);
});
test('only the DJ writes controls; rejected patches do not partially update shared state',()=>{
 const f=fixture();f.tick();f.tick(5000);f.ready();f.move('scratch');
 f.send(a,'controls',{patch:{tempoL:.9}},5200);assert.match(f.state.acks[a].error,/DJ만/);assert.equal(f.state.controls.tempoL,.5);
 f.send(b,'controls',{patch:{tempoL:.9,pressedR:2,angleR:160}},5300);assert.equal(f.state.controls.tempoL,.9);assert.equal(f.state.controls.pressedR,2);
 f.send(b,'controls',{patch:{tempoL:.1,volumeL:'bad'}},5400);assert.ok(f.state.acks[b].error);assert.equal(f.state.controls.tempoL,.9);
 f.send(b,'gesture',{event:'wrong'},5500);assert.match(f.state.acks[b].error,/댄서/);assert.equal(f.state.remaining,30);
});
test('reload resumes the same phone without resetting the shared game',()=>{
 const f=fixture();f.tick();f.tick(5000);f.ready();f.move('scratch');f.hit('one',5400);
 f.peers[0]={...peer(a,5500,'mobile',d)};f.tick(5500);assert.equal(f.state.remaining,29);assert.equal(f.state.members.find(m=>m.id===a).role,'dancer');
});
test('leave keeps the departing stream out; reconnect and replacement start a new countdown',()=>{
 const f=fixture();f.tick();f.tick(5000);f.ready();f.move('scratch');f.send(a,'leave',{},5200);assert.equal(f.state.members.length,1);assert.equal(f.state.phase,'waiting');
 f.tick(5300);assert.equal(f.state.members.length,1);
 f.peers[0]=peer(a,5400,'mobile',d);f.tick(5400);assert.equal(f.state.members.length,2);assert.equal(f.state.phase,'countdown');
});
test('a missing phone cancels countdown and an expired phone frees its slot',()=>{
 const f=fixture();f.tick();f.peers.splice(1);f.tick(16000);assert.equal(f.state.phase,'waiting');assert.ok(f.state.members.every(m=>m.role===null));
 f.peers.push(peer(c,61000));f.tick(61000);assert.deepEqual(f.state.members.map(m=>m.id),[a,c]);assert.equal(f.state.phase,'countdown');
});
test('commands from a previous round cannot change a new round',()=>{
 const f=fixture();f.tick();f.tick(5000);f.ready();f.move('scratch');f.peers[0].command={seq:f.state.acks[a].seq+1,epoch:'test-epoch',round:0,name:'gesture',body:{event:'old'}};f.tick(5300);
 assert.equal(f.state.remaining,30);assert.match(f.state.acks[a].error,/새 라운드/);
});
test('a new host can advance a late clock without assigning two identical roles',()=>{
 const f=fixture();f.tick();f.tick(20000);assert.equal(f.state.phase,'preparing');assert.equal(new Set(f.state.members.map(m=>m.role)).size,2);
});
function complete(f){f.tick();f.tick(5000);f.ready();f.move('scratch');for(let i=0;i<30;i++)f.hit('complete-'+i,5320+i*320);}
test('either role can leave completion and the other phone keeps its completion screen until it leaves',()=>{
 for(const first of [a,b]){
  const f=fixture();complete(f);const second=first===a?b:a;const role=viewSession(f.state,second).role;
  f.send(first,'leave',{},40000);f.tick(40100);
  assert.equal(viewSession(f.state,first).admitted,false);assert.equal(f.state.members.length,1);
  assert.equal(viewSession(f.state,second).phase,'complete');assert.equal(viewSession(f.state,second).role,role);
  f.send(second,'leave',{},40200);f.tick(40300);
  assert.equal(f.state.members.length,0);assert.equal(f.state.phase,'waiting');
 }
});
test('a replacement after completion starts a fresh round with fresh roles and counts',()=>{
 const f=fixture();complete(f);const round=f.state.round;f.send(a,'leave',{},40000);
 f.peers[0]=peer(c,40100);f.tick(40100);
 assert.equal(f.state.phase,'countdown');assert.equal(f.state.round,round+1);assert.equal(f.state.goal,null);
 assert.deepEqual(f.state.members.map(m=>m.id),[b,c]);assert.ok(f.state.members.every(m=>m.role===null));
});
test('an explicit inactive profile releases its slot without waiting for the stale-device timeout',()=>{
 const f=fixture();complete(f);f.peers[0].active=false;f.tick(40000);
 assert.deepEqual(f.state.members.map(m=>m.id),[b]);assert.equal(viewSession(f.state,b).phase,'complete');
});
test('DJ EQ is shared per deck, bounded to ±12 dB, and rejected atomically for other roles',()=>{
 const f=fixture();f.tick();f.tick(5000);f.ready();f.move('scratch');
 f.send(b,'controls',{patch:{eqHiL:8,eqMidR:-99}},5200);
 assert.equal(f.state.controls.eqHiL,8);assert.equal(f.state.controls.eqHiR,0);assert.equal(f.state.controls.eqMidR,-12);
 f.send(a,'controls',{patch:{eqLowL:5}},5300);assert.equal(f.state.controls.eqLowL,0);assert.ok(f.state.acks[a].error);
 f.send(b,'controls',{patch:{eqHiL:1,eqLowR:'bad'}},5400);assert.equal(f.state.controls.eqHiL,8);
 f.send(b,'controls',{patch:{padL:2,pressedR:2}},5500);assert.equal(f.state.controls.padL,2);assert.equal(f.state.controls.pressedR,2);
});

test('only a live pair and the ready dancer can start one deadline; expiry wins over a simultaneous hit',()=>{
 const f=fixture();f.tick();f.tick(5000);f.tick(95000);
 assert.equal(f.state.phase,'preparing');assert.equal(f.state.deadline,null);
 f.send(b,'ready',{epoch:f.state.epoch,round:1});assert.equal(f.state.deadline,null);
 f.peers[1].visible=false;f.ready();assert.equal(f.state.deadline,null);
 f.peers[1].visible=true;f.ready();assert.equal(f.state.deadline,null);
 f.send(b,'move',{epoch:f.state.epoch,round:1,kind:'volume',serial:1});f.tick(95500);assert.equal(f.state.deadline,null);
 f.send(a,'cueSeen',{epoch:f.state.epoch,round:1,cue:f.state.cue});const deadline=f.state.deadline;
 assert.equal(deadline,185500);f.ready(96000);assert.equal(f.state.deadline,deadline);
 f.hit('wrong-volume',96000,{kind:'tempo'});assert.equal(f.state.remaining,30);
 f.move('scratch');f.hit('correct');assert.equal(f.state.remaining,29);
 const old=f.state.cue;f.move('scratch');assert.equal(f.state.cue,old);
 f.move('tempo');f.hit('wrong',96000,{kind:'scratch'});f.move('scratch');f.hit('stale',96000,{cue:old});
 assert.equal(f.state.remaining,29);
 f.hit('too late',deadline);assert.equal(f.state.result,'timeout');assert.equal(f.state.finishedAt,deadline);
 assert.equal(f.state.remaining,29);assert.equal(f.state.phase,'complete');
});
test('a simultaneous new DJ direction supersedes an old dancer command regardless of player order',()=>{
 const f=fixture();f.tick();f.tick(5000);f.ready();f.move('eq');
 const context={epoch:f.state.epoch,round:f.state.round};
 f.peers[1].command={...context,seq:2,name:'move',body:{...context,kind:'tempo',serial:2}};
 f.hit('late');assert.equal(f.state.dancerMove.kind,'tempo');assert.equal(f.state.remaining,30);
});

test('a sleeping participant keeps its slot and deadline throughout an active mission',()=>{
 const f=fixture();f.tick();f.tick(5000);f.ready();f.move('scratch');const end=f.state.deadline;
 f.peers.pop();f.tick(end-500);assert.equal(f.state.members.length,2);
 f.peers.push(peer(b,end-300,'mobile',d));f.tick(end-300);
 assert.equal(f.state.phase,'playing');assert.equal(f.state.deadline,end);
 f.tick(end);assert.equal(f.state.result,'timeout');
});

test('both timeout retry buttons start just one fresh mission with the same two players',()=>{
 const f=fixture();f.tick();f.tick(5000);f.ready();f.move('tempo');f.hit('one');
 const end=f.state.deadline;f.tick(end);
 assert.equal(f.state.result,'timeout');assert.equal(f.state.remaining,29);assert.equal(f.state.deadline,null);
 f.hit('late',end+1);assert.equal(f.state.remaining,29);
 for(const p of f.peers)p.command={seq:f.state.acks[p.stream].seq+1,epoch:f.state.epoch,round:1,name:'restart',body:{round:1}};
 f.tick(end+2);assert.equal(f.state.round,2);assert.equal(f.state.phase,'countdown');
 assert.deepEqual(f.state.members.map(m=>m.id),[a,b]);assert.equal(f.state.goal,null);assert.equal(f.state.result,null);
 f.tick(end+5002);f.ready();assert.equal(f.state.deadline,null);f.move('volume');assert.equal(f.state.deadline-f.state.startedAt,90000);
});
