import test from 'node:test';import assert from 'node:assert/strict';
import {PeerFileLink,FILE_CHUNK_BYTES} from '../peer-file-link.mjs';
function fixture(callbacks={}){
 const packets=[],signals=[],candidates=[];
 const channel={readyState:'open',bufferedAmount:0,send(data){packets.push(data);if(data instanceof ArrayBuffer)this.bufferedAmount+=data.byteLength;},close(){this.closed=true;this.onclose?.();}};
 class Peer{
  createDataChannel(){return channel;}async createOffer(){return {type:'offer',sdp:'test'};}async createAnswer(){return {type:'answer',sdp:'test'};}
  async setLocalDescription(description){this.localDescription={toJSON:()=>description};}async setRemoteDescription(description){this.remoteDescription=description;}
  async addIceCandidate(candidate){candidates.push(candidate);}close(){this.closed=true;this.connectionState='closed';this.onconnectionstatechange?.();}
 }
 const link=new PeerFileLink({Peer,onSignal:message=>signals.push(message),...callbacks});return {link,channel,packets,signals,candidates};
}
test('binary file packets respect the channel buffer and resume only when capacity is available',async()=>{
 const f=fixture();try{
  await f.link.offer(new Uint8Array(1024*1024).buffer);assert.ok(f.link.offset<1024*1024);assert.ok(f.channel.bufferedAmount<256*1024+FILE_CHUNK_BYTES+4);
  const before=f.link.offset;f.channel.bufferedAmount=0;f.channel.onbufferedamountlow();assert.ok(f.link.offset>before);
  f.packets.forEach((packet,i)=>{assert.ok(packet.byteLength<=FILE_CHUNK_BYTES+4);assert.equal(new DataView(packet).getUint32(0),i);});
 }finally{f.link.close();}
});
test('ICE candidates wait for a remote description and only validated receipt reports progress or completion',async()=>{
 const progress=[];let complete=0;const f=fixture({onProgress:v=>progress.push(v),onComplete:()=>complete++});
 try{
  await f.link.signal({candidate:{candidate:'candidate:test'}});assert.equal(f.candidates.length,0);await f.link.signal({description:{type:'offer',sdp:'test'}});assert.equal(f.candidates.length,1);
  await f.link.offer(new ArrayBuffer(100));f.channel.onmessage({data:JSON.stringify({received:101,complete:true})});assert.equal(complete,0);
  f.channel.onmessage({data:JSON.stringify({received:50})});assert.deepEqual(progress,[.5]);f.channel.onmessage({data:JSON.stringify({received:100,complete:true})});assert.equal(complete,1);
 }finally{f.link.close();}
});
test('completion acknowledges verified bytes before closing and cancellation releases all channel resources',t=>{
 t.mock.timers.enable({apis:['setTimeout']});let failures=0;const f=fixture({onFailure:()=>failures++});f.link.attach(f.channel);
 f.link.finish(100);assert.deepEqual(JSON.parse(f.packets[0]),{received:100,complete:true});t.mock.timers.tick(1001);
 assert.equal(f.link.closed,true);assert.equal(f.link.pc.closed,true);assert.equal(f.channel.closed,true);assert.equal(failures,0);
});
