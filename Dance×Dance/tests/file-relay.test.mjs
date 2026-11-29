import test from 'node:test';import assert from 'node:assert/strict';import {FileRelay} from '../file-relay.mjs';
function fixture(){let connect;const calls=[];class Room{constructor(url,app,id){calls.push({url,app,id});this.whenConnected=new Promise(resolve=>{connect=resolve;});}subscribe(event,listener){this.listener=listener;calls.push(['subscribe',event]);}unsubscribe(event){calls.push(['unsubscribe',event]);}emit(event,data){calls.push(['emit',event,data]);}disconnect(){calls.push(['disconnect']);}}
 return {Room,calls,connect:()=>connect()};}
test('fallback file bytes use a separate room and cannot enter the mission connection',async()=>{
 const f=fixture(),messages=[],relay=new FileRelay({Room:f.Room,id:'unique-request',onMessage:m=>messages.push(m),onError:assert.fail});
 try{relay.emit({type:'chunk'});assert.equal(f.calls.length,1);assert.equal(f.calls[0].app,'yeji-dance-file-v1');f.connect();await relay.ready;
 relay.emit({type:'chunk'});relay.room.listener({type:'ack'});assert.deepEqual(messages,[{type:'ack'}]);assert.deepEqual(f.calls.at(-1),['emit','bytes',{type:'chunk'}]);}
 finally{relay.close();}assert.equal(relay.closed,true);
});
test('leaving during relay connection also disconnects a late successful connection',async()=>{
 const f=fixture(),relay=new FileRelay({Room:f.Room,id:'cancelled',onMessage:assert.fail,onError:assert.fail});relay.close();f.connect();await relay.ready;
 assert.equal(relay.connected,false);assert.ok(f.calls.filter(c=>Array.isArray(c)&&c[0]==='disconnect').length>=2);assert.equal(f.calls.some(c=>Array.isArray(c)&&c[0]==='subscribe'),false);
});
test('a relay connection timeout fails visibly and closes pending resources',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=fixture(),errors=[],relay=new FileRelay({Room:f.Room,id:'timeout',onMessage:assert.fail,onError:error=>errors.push(error.message)});
 t.mock.timers.tick(20001);await relay.ready;assert.equal(relay.closed,true);assert.match(errors[0],/인터넷 연결/);f.connect();await Promise.resolve();
});
