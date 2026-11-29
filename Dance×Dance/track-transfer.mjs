import {MAX_FILE_BYTES,validateTracks} from './tracks.mjs?v=20261129-tracks1';
import {fileId} from './track-files.mjs?v=20261129-tracks1';
const CHUNK=24*1024,EVENT='dance-track-file-v1';
const encode=bytes=>{let text='';for(let n=0;n<bytes.length;n+=8192)text+=String.fromCharCode(...bytes.subarray(n,n+8192));return btoa(text);};
const decode=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
export class TrackTransfer {
 constructor({party,store,stream,onProgress=()=>{}}){
  Object.assign(this,{party,store,stream,onProgress});this.requests=new Map();this.sends=new Map();this.destroyed=false;
  this.listener=m=>{this.receive(m).catch(()=>{});};party.subscribe(EVENT,this.listener);
 }
 emit(message){if(!this.destroyed)this.party.emit(EVENT,{...message,from:this.stream()});}
 async get(track){
  const local=await this.store.get(track.id);if(local)return local;
  if(this.destroyed)throw new Error('음원 전달 연결이 종료됐어요.');
  if(this.requests.has(track.id))return this.requests.get(track.id).promise;
  validateTracks([track]);
  let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});
  const request={track,promise,resolve,reject,id:crypto.randomUUID(),provider:null,parts:new Map(),received:0};
  request.retry=setInterval(()=>{if(!request.provider)this.emit({type:'request',id:request.id,track:track.id});},3000);
  request.timer=setTimeout(()=>this.fail(track.id,new Error('음원을 추가한 기기의 페이지를 열어둔 뒤 다시 시도해주세요.')),90000);
  this.requests.set(track.id,request);this.onProgress(track.id,0);this.emit({type:'request',id:request.id,track:track.id});
  return promise;
 }
 fail(id,error){
  const r=this.requests.get(id);if(!r)return;
  this.emit({type:'cancel',id:r.id,to:r.provider,track:id});this.finish(id);r.reject(error);this.onProgress(id,null);
 }
 finish(id){const r=this.requests.get(id);if(r){clearTimeout(r.timer);clearInterval(r.retry);this.requests.delete(id);}return r;}
 async receive(m){
  if(this.destroyed||!m||m.from===this.stream()||typeof m.from!=='string'||typeof m.id!=='string'||m.id.length>64
   ||typeof m.track!=='string'||!/^file-[a-f0-9]{64}$/.test(m.track)||(m.to&&m.to!==this.stream()))return;
  if(m.type==='request'){
   if(await this.store.get(m.track))this.emit({type:'offer',id:m.id,track:m.track,to:m.from});return;
  }
  if(m.type==='accept'){
   const key=m.from+':'+m.id;if(this.sends.has(key))return;
   if(this.sends.size>=3){this.emit({type:'busy',id:m.id,to:m.from,track:m.track});return;}
   const task={cancelled:false,track:m.track};this.sends.set(key,task);
   try{
    const bytes=await this.store.get(m.track);if(!bytes||bytes.byteLength>MAX_FILE_BYTES||this.destroyed||task.cancelled)return;
    for(let offset=0,index=0;offset<bytes.byteLength;offset+=CHUNK,index++){
     if(task.cancelled||this.destroyed)break;
     this.emit({type:'chunk',id:m.id,to:m.from,track:m.track,index,data:encode(new Uint8Array(bytes,offset,Math.min(CHUNK,bytes.byteLength-offset)))});
     this.onProgress(m.track,Math.min(1,(offset+CHUNK)/bytes.byteLength),'send');
     await new Promise(resolve=>{task.timer=setTimeout(resolve,12);task.wake=resolve;});
    }
   }finally{this.sends.delete(key);}return;
  }
  if(m.type==='cancel'){const task=this.sends.get(m.from+':'+m.id);if(task){task.cancelled=true;clearTimeout(task.timer);task.wake?.();}return;}
  const r=this.requests.get(m.track);if(!r||r.id!==m.id)return;
  if(m.type==='busy'&&r.provider===m.from){r.provider=null;return;}
  if(m.type==='offer'&&!r.provider){r.provider=m.from;this.emit({type:'accept',id:m.id,to:m.from,track:m.track});return;}
  if(m.type!=='chunk'||m.from!==r.provider||!Number.isInteger(m.index)||m.index<0||m.index>=Math.ceil(r.track.size/CHUNK)
   ||typeof m.data!=='string'||m.data.length>CHUNK*4/3+4||r.parts.has(m.index))return;
  let bytes;try{bytes=decode(m.data);}catch{return;}
  const expected=Math.min(CHUNK,r.track.size-m.index*CHUNK);if(bytes.length!==expected)return;
  r.parts.set(m.index,bytes);r.received+=bytes.length;this.onProgress(m.track,r.received/r.track.size);
  if(r.received!==r.track.size||r.verifying)return;r.verifying=true;
  const complete=new Uint8Array(r.track.size);for(const [index,part] of r.parts)complete.set(part,index*CHUNK);
  if(await fileId(complete)!==r.track.id){this.fail(m.track,new Error('음원 전달을 다시 시도해주세요.'));return;}
  if(this.destroyed||this.requests.get(m.track)!==r)return;
  try{
   await this.store.put(m.track,complete.buffer);
   if(this.destroyed||this.requests.get(m.track)!==r){await this.store.remove?.(m.track);return;}
   this.finish(m.track);r.resolve(complete.buffer);this.onProgress(m.track,1);
  }
  catch(error){this.fail(m.track,error);}
 }
 drop(id){
  this.fail(id,new Error('목록에서 삭제한 음원이에요.'));
  for(const task of this.sends.values())if(task.track===id){task.cancelled=true;clearTimeout(task.timer);task.wake?.();}
 }
 destroy(){
  if(this.destroyed)return;
  for(const id of this.requests.keys())this.fail(id,new Error('음원 전달 연결이 종료됐어요.'));
  this.destroyed=true;this.party.unsubscribe(EVENT,this.listener);
  for(const task of this.sends.values()){task.cancelled=true;clearTimeout(task.timer);task.wake?.();}this.sends.clear();
 }
}
