import test from 'node:test';import assert from 'node:assert/strict';
import {MOVE_IMAGES,MoveSender,MoveDisplay} from '../moves.mjs';
import {PROTOCOL,createSession,stepSession,viewSession} from '../session.mjs';
function fixture(){const peers=['a','b','c'].map((c,i)=>({protocol:PROTOCOL,id:c.repeat(36),stream:c.repeat(36),kind:i===2?'observer':'mobile',active:true,joinedAt:0,observedAt:0}));let state=createSession('moves',0),now=0;
 const tick=at=>{now=at;peers.forEach(p=>p.observedAt=now);state=stepSession(state,peers,now,()=>0)||state;};tick(0);tick(5000);
 const send=(i,name,body)=>{const p=peers[i];p.command={seq:(state.acks[p.stream]?.seq||0)+1,epoch:state.epoch,round:state.round,name,body};tick(now+10);};
 send(0,'ready',{epoch:state.epoch,round:state.round});return {peers,send,get state(){return state;},move(kind,serial){send(1,'move',{kind,serial,epoch:state.epoch,round:state.round});}};
}
test('the dancer waits for an actual DJ move and all four actions use the requested PNG mapping',()=>{
 const f=fixture();assert.equal(viewSession(f.state,f.peers[0].id).dancerMove,null);
 for(const [i,kind] of ['scratch','eq','volume','tempo'].entries()){f.move(kind,i+1);assert.equal(viewSession(f.state,f.peers[0].id).dancerMove.kind,kind);assert.ok(MOVE_IMAGES[kind].includes(`/assets/moves/${kind}.png`));}
 assert.equal(f.state.remaining,30);assert.equal(f.state.phase,'playing');
});
test('late gestures and audio button/control patches cannot overwrite the last tempo move',()=>{
 const f=fixture();f.move('scratch',1);f.move('volume',2);f.move('tempo',3);const latest=structuredClone(f.state.dancerMove);
 f.move('scratch',1);assert.deepEqual(f.state.dancerMove,latest);
 for(const patch of [{angleL:0},{playingL:true},{playingL:false},{padL:0},{tempoL:.5,angleR:0}]){f.send(1,'controls',{patch});assert.deepEqual(f.state.dancerMove,latest);}
});
test('dancer, observer, invalid kinds and gestures captured in an old round cannot change the silhouette',()=>{
 const f=fixture(),body={epoch:f.state.epoch,round:f.state.round,kind:'eq',serial:1};
 f.send(0,'move',body);assert.equal(f.state.dancerMove,null);assert.match(f.state.acks[f.peers[0].stream].error,/DJ/);
 f.send(2,'move',body);assert.equal(f.state.dancerMove,null);
 f.send(1,'move',{...body,kind:'play'});assert.equal(f.state.dancerMove,null);
 f.send(1,'move',{...body,round:0});assert.equal(f.state.dancerMove,null);
 f.move('eq',2);assert.equal(f.state.dancerMove.kind,'eq');
});
test('fast scratch, volume, tempo input keeps the final pending action even while an earlier request is waiting',async()=>{
 const calls=[],finish=[];const sender=new MoveSender({request:body=>{calls.push(body);return new Promise(resolve=>finish.push(resolve));}});sender.update({epoch:'pair',round:1,phase:'playing',role:'dj'});
 sender.signal('scratch');sender.signal('volume');sender.signal('tempo');assert.deepEqual(calls.map(c=>c.kind),['scratch']);finish.shift()();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(calls.map(c=>c.kind),['scratch','tempo']);assert.equal(calls[1].serial,3);finish.shift()();await new Promise(resolve=>setImmediate(resolve));
 sender.signal('tempo');assert.equal(calls.length,2);
});
test('a role/round change discards unsent actions and new moves keep their captured session context',async()=>{
 const calls=[];let finish;const sender=new MoveSender({request:body=>{calls.push(body);return calls.length===1?new Promise(resolve=>finish=resolve):Promise.resolve();}});
 sender.update({epoch:'pair',round:1,phase:'playing',role:'dj'});sender.signal('scratch');sender.signal('volume');sender.update({epoch:'pair',round:2,phase:'playing',role:'dj'});sender.signal('tempo');finish();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(calls.map(c=>[c.kind,c.round]),[['scratch',1],['tempo',2]]);
 sender.update({epoch:'pair',round:2,phase:'playing',role:'dancer'});sender.signal('eq');assert.equal(calls.length,2);
});
test('repeating a category never hides/reloads the same image or flashes the waiting text',()=>{
 let writes=0;const element=kind=>({dataset:{move:kind},classList:{toggle(){writes++;}}});const images=['scratch','eq','volume','tempo'].map(element),display=new MoveDisplay({waiting:element(),images});display.show('eq');const before=writes;
 for(let i=0;i<100;i++)display.show('eq');assert.equal(writes,before);display.show('tempo');assert.ok(writes>before);assert.equal(display.kind,'tempo');
});
