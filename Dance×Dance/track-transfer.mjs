import {MAX_FILE_BYTES,validateTracks} from './tracks.mjs?v=20261129-transfer1';
import {fileId} from './track-files.mjs?v=20261129-transfer1';
import {PeerFileLink,FILE_CHUNK_BYTES as CHUNK} from './peer-file-link.mjs?v=20261129-transfer1';
import {FileRelay} from './file-relay.mjs?v=20261129-transfer1';
const EVENT='dance-track-file-v2',WINDOW=8;
export const TRANSFER_IDLE_MS=12000;
const encode=bytes=>{let text='';for(let n=0;n<bytes.length;n+=8192)text+=String.fromCharCode(...bytes.subarray(n,n+8192));return btoa(text);};
const decode=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
export class TrackTransfer {
 constructor({party,store,stream,onProgress=()=>{},Peer=globalThis.RTCPeerConnection,Room=globalThis.p5party?.Room}){
  Object.assign(this,{party,store,stream,onProgress,Peer,Room});this.requests=new Map();this.sends=new Map();this.links=new Set();this.destroyed=false;
  this.listener=m=>{this.receive(m).catch(()=>{const r=this.requests.get(m?.track);if(r?.id===m?.id)this.useRelay(r);});};party.subscribe(EVENT,this.listener);
 }
 emit(message){if(!this.destroyed)this.party.emit(EVENT,{...message,from:this.stream()});}
 link(options){const link=new PeerFileLink({Peer:this.Peer,...options,onClose:()=>this.links.delete(link)});this.links.add(link);return link;}
 relay(owner){
  if(!this.Room||owner.relay)return owner.relay;
  const relay=new FileRelay({Room:this.Room,id:owner.id,onMessage:message=>{this.receive(message).catch(()=>{});},onError:error=>{if(owner.key)this.stopSend(owner.key);else this.fail(owner.track.id,error);},onClose:()=>this.links.delete(relay)});
  owner.relay=relay;this.links.add(relay);return relay;
 }
 fileEmit(owner,message){const data={...message,from:this.stream()};if(owner.relay)owner.relay.emit(data);else this.emit(message);}
 async get(track){
  const local=await this.store.get(track.id);if(local)return local;
  if(this.destroyed)throw new Error('음원 전달 연결이 종료됐어요.');
  if(this.requests.has(track.id))return this.requests.get(track.id).promise;
  validateTracks([track]);
  let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});
  const r={track,promise,resolve,reject,id:crypto.randomUUID(),provider:null,parts:new Map(),received:0,lastData:Date.now(),startedAt:Date.now()};
  r.retry=setInterval(()=>{
   if(r.verifying)return;
   if(r.provider&&(!r.relay||r.relay.connected)&&Date.now()-r.lastData>TRANSFER_IDLE_MS){
    this.emit({type:'cancel',id:r.id,to:r.provider,track:track.id});r.peer?.close();r.peer=null;r.relay?.close();r.relay=null;
    r.id=crypto.randomUUID();r.provider=null;r.lastData=Date.now();
    // Keep verified-size partial chunks across provider changes and request retries.
   }
   if(!r.provider){this.onProgress(track.id,r.received/track.size,undefined,Date.now()-r.startedAt>15000?'missing':'waiting');this.emit({type:'request',id:r.id,track:track.id});}
  },3000);
  r.timer=setTimeout(()=>this.fail(track.id,new Error('음원을 추가한 컴퓨터의 페이지와 인터넷 연결을 확인한 뒤 다시 시도해주세요.')),300000);
  this.requests.set(track.id,r);this.onProgress(track.id,0,undefined,'waiting');this.emit({type:'request',id:r.id,track:track.id});return promise;
 }
 fail(id,error){const r=this.requests.get(id);if(!r)return;this.emit({type:'cancel',id:r.id,to:r.provider,track:id});this.finish(id);r.reject(error);this.onProgress(id,null);}
 finish(id,success=false){const r=this.requests.get(id);if(r){clearTimeout(r.timer);clearInterval(r.retry);this.requests.delete(id);r.relay?.close();if(success)r.peer?.finish(r.received);else r.peer?.close();}return r;}
 sendProgress(id,complete=false){const active=[...this.sends.values()].filter(task=>task.track===id);this.onProgress(id,active.length?Math.min(...active.map(task=>task.progress||0)):complete?1:null,'send');}
 stopSend(key,complete=false){const task=this.sends.get(key);if(!task)return;this.sends.delete(key);clearInterval(task.retry);clearTimeout(task.directTimer);task.peer?.close();task.relay?.close();this.sendProgress(task.track,complete);}
 useRelay(r){
  if(this.requests.get(r.track.id)!==r)return;
  const peer=r.peer;r.peer=null;peer?.close();r.lastData=Date.now();this.relay(r);this.emit({type:'relay',id:r.id,to:r.provider,track:r.track.id});
 }
 startRelay(task){
  if(!this.sends.has(task.key)||task.mode==='relay')return;
  clearTimeout(task.directTimer);task.mode='relay';const peer=task.peer;task.peer=null;peer?.close();
  this.emit({type:'relay',id:task.id,to:task.to,track:task.track});
  const relay=this.relay(task);if(relay)relay.ready.then(()=>this.pump(task));else this.pump(task);
 }
 pump(task){
  if(task.mode!=='relay'||this.destroyed||!this.sends.has(task.key)||(task.relay&&!task.relay.connected))return;
  const now=Date.now();
  for(const [index,sentAt] of task.pending)if(now-sentAt>=3000)this.sendChunk(task,index);
  while(task.next<Math.ceil(task.bytes.byteLength/CHUNK)&&task.pending.size<WINDOW)this.sendChunk(task,task.next++);
 }
 sendChunk(task,index){
  task.pending.set(index,Date.now());const offset=index*CHUNK;
  this.fileEmit(task,{type:'chunk',id:task.id,to:task.to,track:task.track,index,data:encode(new Uint8Array(task.bytes,offset,Math.min(CHUNK,task.bytes.byteLength-offset)))});
 }
 async receive(m){
  if(this.destroyed||!m||m.from===this.stream()||typeof m.from!=='string'||typeof m.id!=='string'||m.id.length>64
   ||typeof m.track!=='string'||!/^file-[a-f0-9]{64}$/.test(m.track)||(m.to&&m.to!==this.stream()))return;
  const key=m.from+':'+m.id,task=this.sends.get(key),r=this.requests.get(m.track),current=r?.id===m.id&&r.provider===m.from;
  if(m.type==='request'){
   if(await this.store.get(m.track))this.emit({type:'offer',id:m.id,track:m.track,to:m.from,direct:!!this.Peer});return;
  }
  if(m.type==='accept'){
   if(task){this.pump(task);return;}
   if(this.sends.size>=3){this.emit({type:'busy',id:m.id,to:m.from,track:m.track});return;}
   const bytes=await this.store.get(m.track);if(!bytes||bytes.byteLength>MAX_FILE_BYTES||this.destroyed)return;
   const send={key,id:m.id,to:m.from,track:m.track,bytes,progress:0,pending:new Map(),acked:new Set(),next:0,lastAck:Date.now()};this.sends.set(key,send);this.sendProgress(m.track);
   send.retry=setInterval(()=>{if(Date.now()-send.lastAck>120000)this.stopSend(key);else this.pump(send);},1000);
   if(this.Peer&&m.direct){
    send.mode='direct';
    try{
     send.peer=this.link({onSignal:signal=>this.emit({type:'signal',id:m.id,to:m.from,track:m.track,signal}),onFailure:()=>this.startRelay(send),onProgress:value=>{clearTimeout(send.directTimer);send.lastAck=Date.now();send.progress=Math.min(.99,value);this.sendProgress(m.track);},onComplete:()=>this.stopSend(key,true)});
     send.directTimer=setTimeout(()=>this.startRelay(send),10000);
     send.peer.offer(bytes).catch(()=>this.startRelay(send));
    }catch{this.startRelay(send);}
   }else this.startRelay(send);
   return;
  }
  if(m.type==='cancel'){this.stopSend(key);return;}
  if(m.type==='complete'){if(task&&m.track===task.track)this.stopSend(key,true);return;}
  if(m.type==='ack'){
   if(!task||m.track!==task.track||!Number.isInteger(m.index)||!task.pending.has(m.index))return;
   task.pending.delete(m.index);task.acked.add(m.index);task.lastAck=Date.now();task.progress=Math.max(task.progress,Math.min(.99,task.acked.size/Math.ceil(task.bytes.byteLength/CHUNK)));this.sendProgress(m.track);this.pump(task);return;
  }
  if(m.type==='relay'){if(task)this.startRelay(task);else if(current){const peer=r.peer;r.peer=null;peer?.close();this.relay(r);}return;}
  if(m.type==='signal'){
   const peer=task?.peer||(current?r.peer:null);if(peer)await peer.signal(m.signal);return;
  }
  if(!r||r.id!==m.id)return;
  if(m.type==='busy'&&current){r.peer?.close();r.peer=null;r.provider=null;return;}
  if(m.type==='offer'&&!r.provider){
   r.provider=m.from;r.lastData=Date.now();this.onProgress(m.track,r.received/r.track.size,undefined,'connecting');
   if(this.Peer&&m.direct)try{r.peer=this.link({onSignal:signal=>this.emit({type:'signal',id:r.id,to:r.provider,track:m.track,signal}),onFailure:()=>this.useRelay(r),onChunk:(index,bytes)=>{this.chunk(r,index,bytes,true).catch(error=>this.fail(m.track,error));}});}catch{}
   this.emit({type:'accept',id:m.id,to:m.from,track:m.track,direct:!!r.peer});return;
  }
  if(m.type!=='chunk'||!current||typeof m.data!=='string'||m.data.length>CHUNK*4/3+4)return;
  let bytes;try{bytes=decode(m.data);}catch{return;}await this.chunk(r,m.index,bytes,false);
 }
 async chunk(r,index,bytes,direct){
  if(this.requests.get(r.track.id)!==r||!Number.isInteger(index)||index<0||index>=Math.ceil(r.track.size/CHUNK))return;
  const expected=Math.min(CHUNK,r.track.size-index*CHUNK);if(bytes.length!==expected)return;
  if(!r.parts.has(index)){r.parts.set(index,bytes);r.received+=bytes.length;this.onProgress(r.track.id,r.received/r.track.size);}
  r.lastData=Date.now();
  if(direct)r.peer?.acknowledge(r.received);else this.fileEmit(r,{type:'ack',id:r.id,to:r.provider,track:r.track.id,index});
  if(r.received!==r.track.size||r.verifying)return;r.verifying=true;
  const complete=new Uint8Array(r.track.size);for(const [i,part] of r.parts)complete.set(part,i*CHUNK);
  if(await fileId(complete)!==r.track.id){this.fail(r.track.id,new Error('음원 전달을 다시 시도해주세요.'));return;}
  if(this.destroyed||this.requests.get(r.track.id)!==r)return;
  try{
   await this.store.put(r.track.id,complete.buffer);
   if(this.destroyed||this.requests.get(r.track.id)!==r){await this.store.remove?.(r.track.id);return;}
   this.emit({type:'complete',id:r.id,to:r.provider,track:r.track.id});this.finish(r.track.id,true);r.resolve(complete.buffer);this.onProgress(r.track.id,1);
  }catch(error){this.fail(r.track.id,error);}
 }
 drop(id){this.fail(id,new Error('목록에서 삭제한 음원이에요.'));for(const [key,task] of this.sends)if(task.track===id)this.stopSend(key);}
 destroy(){
  if(this.destroyed)return;for(const id of this.requests.keys())this.fail(id,new Error('음원 전달 연결이 종료됐어요.'));
  this.destroyed=true;this.party.unsubscribe(EVENT,this.listener);for(const key of this.sends.keys())this.stopSend(key);for(const link of this.links)link.close();
 }
}
