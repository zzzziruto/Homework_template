import {MAX_FILE_BYTES} from './tracks.mjs?v=20261129-transfer1';
export async function fileId(bytes){
 const digest=await crypto.subtle.digest('SHA-256',bytes);
 return 'file-'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
export class TrackFiles {
 constructor(){this.memory=new Map();this.database=null;}
 async db(){
  if(!this.database)this.database=new Promise((resolve,reject)=>{
   const request=indexedDB.open('dance-track-files',1);
   request.onupgradeneeded=()=>request.result.createObjectStore('files');
   request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  }).catch(()=>null);
  return this.database;
 }
 async get(id){
  if(this.memory.has(id))return this.memory.get(id);
  const db=await this.db();if(!db)return null;
  const blob=await new Promise((resolve,reject)=>{
   const request=db.transaction('files').objectStore('files').get(id);
   request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  }).catch(()=>null);
  if(!blob)return null;const bytes=await blob.arrayBuffer();this.memory.set(id,bytes);return bytes;
 }
 async put(id,bytes){
  this.memory.set(id,bytes);const db=await this.db();if(!db)return false;
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('files','readwrite');tx.objectStore('files').put(new Blob([bytes],{type:'audio/mpeg'}),id);
   tx.oncomplete=()=>resolve(true);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  }).catch(()=>false); // A storage quota failure must not stop verified audio playback.
 }
 async remove(id){
  this.memory.delete(id);const db=await this.db();if(!db)return;
  await new Promise((resolve,reject)=>{
   const tx=db.transaction('files','readwrite');tx.objectStore('files').delete(id);
   tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
  });
 }
}
function id3Text(bytes){
 if(!bytes.length)return '';const encoding=bytes[0],text=bytes.subarray(1);
 try{return new TextDecoder(encoding===1?'utf-16':encoding===2?'utf-16be':encoding===3?'utf-8':'iso-8859-1').decode(text).replaceAll('\0','').trim();}catch{return '';}
}
export function mp3Tags(buffer){
 const data=new Uint8Array(buffer),tags={};if(String.fromCharCode(...data.subarray(0,3))!=='ID3'||![3,4].includes(data[3]))return tags;
 const sizeAt=(at,sync)=>{let size=0;for(let n=0;n<4;n++)size=size*(sync?128:256)+(data[at+n]||0);return size;};
 const end=Math.min(data.length,10+sizeAt(6,true));
 for(let at=10;at+10<=end;){
  const key=String.fromCharCode(...data.subarray(at,at+4)),size=sizeAt(at+4,data[3]===4);
  if(!size||at+10+size>end)break;
  if(['TIT2','TPE1','TBPM'].includes(key))tags[key]=id3Text(data.subarray(at+10,at+10+size));
  at+=10+size;
 }
 return tags;
}
export async function inspectMP3(file){
 if(!/\.mp3$/i.test(file.name))throw new Error('MP3 파일을 선택해주세요.');
 if(file.size<1||file.size>MAX_FILE_BYTES)throw new Error('MP3는 한 곡당 30MB까지 추가할 수 있어요.');
 const bytes=await file.arrayBuffer(),tags=mp3Tags(bytes);
 const Decoder=window.OfflineAudioContext||window.webkitOfflineAudioContext;
 const decoder=new Decoder(1,1,22050);let audio;
 try{audio=await decoder.decodeAudioData(bytes.slice(0));}catch{throw new Error('이 MP3를 읽을 수 없어요. 다른 파일을 선택해주세요.');}
 if(audio.duration<=0||audio.duration>3600)throw new Error('1시간 이내의 MP3를 선택해주세요.');
 const parts=file.name.replace(/\.mp3$/i,'').split('_');
 return {bytes,track:{id:await fileId(bytes),title:(tags.TIT2||parts[0]).slice(0,120),artist:(tags.TPE1||parts[1]||'').slice(0,120),bpm:Number.parseFloat(tags.TBPM)||null,duration:audio.duration,size:bytes.byteLength}};
}
