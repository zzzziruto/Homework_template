// Reliable binary file channel. The party server carries only SDP/ICE signaling.
export const FILE_CHUNK_BYTES=12*1024;
const HIGH_WATER=256*1024;
export class PeerFileLink {
 constructor({Peer=globalThis.RTCPeerConnection,onSignal,onChunk=()=>{},onProgress=()=>{},onComplete=()=>{},onFailure=()=>{},onClose=()=>{}}){
  Object.assign(this,{onSignal,onChunk,onProgress,onComplete,onFailure,onClose});this.closed=false;this.candidates=[];this.offset=0;
  this.pc=new Peer({iceServers:[{urls:'stun:stun.cloudflare.com:3478'}]});
  this.pc.onicecandidate=({candidate})=>{if(candidate&&!this.closed)this.onSignal({candidate:candidate.toJSON()});};
  this.pc.ondatachannel=({channel})=>this.attach(channel);
  this.pc.onconnectionstatechange=()=>{if(['failed','closed'].includes(this.pc.connectionState)&&!this.closed)this.onFailure();};
 }
 async offer(bytes){this.bytes=bytes;this.attach(this.pc.createDataChannel('dance-mp3'));await this.pc.setLocalDescription(await this.pc.createOffer());if(!this.closed)this.onSignal({description:this.pc.localDescription.toJSON()});}
 async signal(message){
  if(this.closed)return;
  if(message?.description&&['offer','answer'].includes(message.description.type)&&typeof message.description.sdp==='string'&&message.description.sdp.length<20000){
   await this.pc.setRemoteDescription(message.description);
   for(const candidate of this.candidates.splice(0))await this.pc.addIceCandidate(candidate);
   if(message.description.type==='offer'){await this.pc.setLocalDescription(await this.pc.createAnswer());if(!this.closed)this.onSignal({description:this.pc.localDescription.toJSON()});}
  }else if(message?.candidate&&typeof message.candidate.candidate==='string'&&message.candidate.candidate.length<2000){
   if(this.pc.remoteDescription)await this.pc.addIceCandidate(message.candidate);else if(this.candidates.length<64)this.candidates.push(message.candidate);
  }
 }
 attach(channel){
  if(this.closed){channel.close();return;}this.channel=channel;channel.binaryType='arraybuffer';channel.bufferedAmountLowThreshold=HIGH_WATER/2;
  channel.onopen=()=>this.pump();channel.onbufferedamountlow=()=>this.pump();channel.onerror=()=>{if(!this.closed)this.onFailure();};
  channel.onclose=()=>{if(!this.closed)this.onFailure();};
  channel.onmessage=({data})=>{
   if(this.closed)return;
   if(typeof data==='string'){
    if(data.length>256)return;let message;try{message=JSON.parse(data);}catch{return;}
    if(Number.isSafeInteger(message.received)&&this.bytes&&message.received>=0&&message.received<=this.bytes.byteLength){this.onProgress(message.received/this.bytes.byteLength);if(message.complete&&message.received===this.bytes.byteLength)this.onComplete();}
   }else if(data instanceof ArrayBuffer&&data.byteLength>4&&data.byteLength<=FILE_CHUNK_BYTES+4)this.onChunk(new DataView(data).getUint32(0),new Uint8Array(data,4));
  };
  if(channel.readyState==='open')this.pump();
 }
 pump(){
  const channel=this.channel;if(this.closed||!this.bytes||channel?.readyState!=='open')return;
  try{while(this.offset<this.bytes.byteLength&&channel.bufferedAmount<HIGH_WATER){
   const size=Math.min(FILE_CHUNK_BYTES,this.bytes.byteLength-this.offset),packet=new Uint8Array(size+4);new DataView(packet.buffer).setUint32(0,this.offset/FILE_CHUNK_BYTES);
   packet.set(new Uint8Array(this.bytes,this.offset,size),4);channel.send(packet.buffer);this.offset+=size;
  }}catch{if(!this.closed)this.onFailure();}
 }
 acknowledge(received,complete=false){if(!this.closed&&this.channel?.readyState==='open')this.channel.send(JSON.stringify({received,complete}));}
 finish(received){this.acknowledge(received,true);this.closeTimer=setTimeout(()=>this.close(),1000);}
 close(){if(this.closed)return;this.closed=true;clearTimeout(this.closeTimer);this.channel?.close();this.pc.close();this.bytes=null;this.onClose();}
}
