import test from 'node:test';import assert from 'node:assert/strict';
import {fileId,mp3Tags,TrackFiles} from '../track-files.mjs';import {TrackTransfer,TRANSFER_IDLE_MS} from '../track-transfer.mjs';
function network(){
 const peers=[];return {node(stream){
  const callbacks=new Map(),files=new Map();
  const party={subscribe:(event,fn)=>callbacks.set(event,fn),unsubscribe:event=>callbacks.delete(event),emit(event,message){for(const peer of peers)queueMicrotask(()=>peer.callbacks.get(event)?.(structuredClone(message)));}};
  const store={async get(id){return files.get(id)||null;},async put(id,bytes){files.set(id,bytes);}};
  const transfer=new TrackTransfer({party,store,stream:()=>stream});const node={callbacks,files,party,store,transfer};peers.push(node);return node;
 }};
}
async function sample(){const bytes=Uint8Array.from({length:70000},(_,i)=>i%251).buffer;return {bytes,track:{id:await fileId(bytes),title:'MP3 transfer',artist:'test',bpm:119,duration:30,size:bytes.byteLength}};}
test('a selected MP3 transfers intact and a saved recipient can serve a later DJ after the owner leaves',async()=>{
 const n=network(),owner=n.node('owner'),dj=n.node('dj');const {track,bytes}=await sample();owner.files.set(track.id,bytes);
 try{
  assert.deepEqual(await dj.transfer.get(track),bytes);owner.transfer.destroy();
  const later=n.node('later');try{assert.deepEqual(await later.transfer.get(track),bytes);}finally{later.transfer.destroy();}
  assert.equal(dj.transfer.requests.size,0);
 }finally{owner.transfer.destroy();dj.transfer.destroy();}
});
test('leaving cancels missing-file requests and removes event subscriptions',async()=>{
 const node=network().node('solo'),{track}=await sample();
 const pending=assert.rejects(node.transfer.get(track),/종료/);await Promise.resolve();node.transfer.destroy();await pending;
 assert.equal(node.callbacks.size,0);assert.equal(node.transfer.requests.size,0);
});
test('removing a pending song cancels its transfer and the local store can release deleted bytes',async()=>{
 const node=network().node('solo'),{track,bytes}=await sample();
 const pending=assert.rejects(node.transfer.get(track),/삭제/);await Promise.resolve();node.transfer.drop(track.id);await pending;node.transfer.destroy();
 const store=new TrackFiles();await store.put(track.id,bytes);assert.equal((await store.get(track.id)).byteLength,bytes.byteLength);
 await store.remove(track.id);assert.equal(await store.get(track.id),null);
});
test('content hashes reject corrupted audio instead of saving or playing mismatched bytes',async()=>{
 const n=network(),owner=n.node('owner'),dj=n.node('dj'),{track,bytes}=await sample();owner.files.set(track.id,bytes);
 const emit=owner.party.emit;owner.party.emit=(event,m)=>emit(event,m.type==='chunk'&&m.index===0?{...m,data:btoa('\0'.repeat(24*1024))}:m);
 try{await assert.rejects(dj.transfer.get(track),/다시 시도/);assert.equal(dj.files.has(track.id),false);}
 finally{owner.transfer.destroy();dj.transfer.destroy();}
});
test('MP3 tags read title, artist and original BPM without inventing missing tempo',()=>{
 const frame=(id,text)=>{const body=new TextEncoder().encode('\x03'+text);return [...new TextEncoder().encode(id),0,0,0,body.length,0,0,...body];};
 const frames=[...frame('TIT2','Title'),...frame('TPE1','Artist'),...frame('TBPM','128')];
 const bytes=new Uint8Array([73,68,51,3,0,0,0,0,0,frames.length,...frames]);
 assert.deepEqual(mp3Tags(bytes.buffer),{TIT2:'Title',TPE1:'Artist',TBPM:'128'});
 assert.deepEqual(mp3Tags(new Uint8Array([255,251,0,0]).buffer),{});
});
test('a mobile can use received audio even when persistent browser storage is unavailable',async()=>{
 const store=new TrackFiles(),{track,bytes}=await sample();store.db=async()=>({transaction(){throw new Error('Storage quota exceeded');}});
 assert.equal(await store.put(track.id,bytes),false);assert.deepEqual(await store.get(track.id),bytes);
});
test('a stalled partial transfer automatically requests the file again and discards old chunks',async t=>{
 const n=network(),owner=n.node('computer'),dj=n.node('mobile'),{track,bytes}=await sample();owner.files.set(track.id,bytes);
 t.mock.timers.enable({apis:['setTimeout','setInterval','Date'],now:1000});let drop=true;
 const emit=owner.party.emit;owner.party.emit=(event,m)=>{if(drop&&m.type==='chunk'&&m.index>0)return;emit(event,m);};
 const downloading=dj.transfer.get(track);
 try{
  await new Promise(resolve=>setImmediate(resolve));assert.ok(dj.transfer.requests.get(track.id).received>0);
  const old=dj.transfer.requests.get(track.id).id;drop=false;t.mock.timers.tick(TRANSFER_IDLE_MS+3001);
  await new Promise(resolve=>setImmediate(resolve));
  assert.notEqual(dj.transfer.requests.get(track.id)?.id,old);assert.deepEqual(await downloading,bytes);
 }finally{owner.transfer.destroy();dj.transfer.destroy();}
});
