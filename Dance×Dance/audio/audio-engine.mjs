import {configurePlaybackSession,resumePlaybackContext} from './audio-session.mjs?v=20261129-transfer1';
import {BufferDeck} from './buffer-deck.mjs?v=20261129-transfer1';
import {createThreeBandEQ,eqGain,EQ_BANDS} from './eq.mjs?v=20261129-transfer1';
import {TEST_TRACK} from './deck-settings.mjs?v=20261129-transfer1';
export class DJAudio {
 constructor(elements,{readTrack=async(track,signal)=>{const response=await fetch(track.src,{signal});if(!response.ok)throw new Error('음원을 불러오지 못했어요. 다시 시도해주세요.');return response.arrayBuffer();},makeDeck=options=>new BufferDeck(options),decodeTrack}={}){this.elements=elements;this.ready=false;this.loading=null;this.context=null;this.node=null;this.gains=[];this.equalizers=[];this.eqValues=[{hi:0,mid:0,low:0},{hi:0,mid:0,low:0}];this.scratching=[false,false];this.token=0;this.pending=new Map();this.positions=[0,0];this.sessions=[null,null];this.intent=[false,false];this.volumes=[.7,.5];this.tempos=[1,1];this.operations=[0,0];this.disposed=false;this.abort=new AbortController();
  // Keep original event targets while the shared array receives buffer decks.
  this.originalElements=[...elements];this.tracks=[TEST_TRACK,TEST_TRACK];this.loadedTracks=[null,null];this.deckLoads=[null,null];this.buffers=new Map();this.bufferLoads=new Map();this.decodeQueue=Promise.resolve();
  Object.assign(this,{readTrack,makeDeck,decodeTrack});
 }
 checkOpen(){if(this.disposed)throw new Error('오디오 연결이 종료됐어요. 다시 접속해주세요.');}
 unlock(){
  this.checkOpen();configurePlaybackSession();
  // Create and resume synchronously inside the user's original tap (iOS).
  if(!this.context){
   const Context=window.AudioContext||window.webkitAudioContext;
   if(!Context)throw new Error('이 브라우저는 오디오 조작을 지원하지 않아요. Safari 또는 Chrome으로 열어주세요.');
   this.context=new Context({latencyHint:'interactive'});
   this.master=this.context.createDynamicsCompressor();this.master.threshold.value=-3;this.master.knee.value=6;this.master.ratio.value=12;this.master.attack.value=.003;this.master.release.value=.12;
   this.analyser=this.context.createAnalyser();this.analyser.fftSize=256;
   this.master.connect(this.analyser);this.analyser.connect(this.context.destination);
   this.elements.forEach((audio,i)=>{
    const gain=this.context.createGain();gain.gain.value=0;
    const equalizer=createThreeBandEQ(this.context,this.eqValues[i]);equalizer.output.connect(gain);gain.connect(this.master);
    this.equalizers[i]=equalizer;this.gains[i]=gain;
   });
  }
  const resume=resumePlaybackContext(this.context);
  if(this.ready)return resume;
  if(this.loading)return Promise.all([resume,this.loading]).then(()=>{});
  this.loading=(async()=>{
   this.checkOpen();
   if(!this.context.audioWorklet)throw new Error('스크래치 기능을 위해 최신 Safari 또는 Chrome에서 열어주세요.');
   if(!this.node){
    await Promise.all([
     this.context.audioWorklet.addModule(new URL('./scratch-worklet.mjs?v=20261129-transfer1',import.meta.url)),
     this.context.audioWorklet.addModule(new URL('../vendor/soundtouch-processor-2.1.1.js?v=20261129-transfer1',import.meta.url))
    ]);
    this.checkOpen();
    this.node=new AudioWorkletNode(this.context,'dj-scratch',{numberOfInputs:0,numberOfOutputs:2,outputChannelCount:[2,2]});
    // Keep the scratch processor running for playhead movement, but never send
    // its scrub audio to the speakers. Normal playback uses the per-deck gains.
    this.scratchOutput=this.context.createGain();this.scratchOutput.gain.value=0;
    this.node.connect(this.scratchOutput,0);this.node.connect(this.scratchOutput,1);
    this.scratchOutput.connect(this.master);
    this.node.port.onmessage=({data:m})=>{
     if(m.type==='position')this.receivePositions(m.positions);
     if(m.type==='stopped'){const request=this.pending.get(m.token);if(request){clearTimeout(request.timer);this.pending.delete(m.token);request.resolve(m.session===request.session&&Number.isFinite(m.position)?m.position:request.fallback);}}
     if(m.type==='loaded')this.onLoaded?.();
    };
   }
   // Each deck supplies its own duration; scratch audio is intentionally silent.
   const channels=[new Float32Array(1)];
   await new Promise((resolve,reject)=>{
    this.rejectLoad=reject;this.loadTimer=setTimeout(()=>reject(new Error('오디오 준비가 늦어지고 있어요. 다시 시도해주세요.')),20000);
    this.onLoaded=()=>{clearTimeout(this.loadTimer);this.rejectLoad=null;resolve();};
    this.node.port.postMessage({type:'load',channels,rate:1000},channels.map(c=>c.buffer));
   });
   this.checkOpen();
   this.ready=true;this.volumes.forEach((v,i)=>this.volume(i,v));this.tempos.forEach((v,i)=>this.tempo(i,v));
  })().catch(error=>{this.elements.forEach(a=>a.pause());this.gains.forEach(g=>g.gain.value=0);throw error;}).finally(()=>{this.loading=null;});
  return Promise.all([resume,this.loading]).then(()=>{});
 }
 selectTrack(i,track){
  if(this.tracks[i]?.id===track?.id)return;
  this.pause(i);this.cancelScratch(i);this.elements[i].dispose?.();
  this.tracks[i]=track;this.loadedTracks[i]=null;
  this.elements[i]={currentTime:0,duration:track?.duration||0,paused:true,ended:false,playbackRate:1,preservesPitch:true,pause(){}};
  for(const id of this.buffers.keys())if(!this.tracks.some(t=>t?.id===id))this.buffers.delete(id);
 }
 async bufferFor(track){
  if(this.buffers.has(track.id))return this.buffers.get(track.id);
  if(this.bufferLoads.has(track.id))return this.bufferLoads.get(track.id);
  const loading=(async()=>{
   const bytes=await this.readTrack(track,this.abort.signal);this.checkOpen();
   const decode=this.decodeQueue.then(async()=>{
    this.checkOpen();if(!this.tracks.some(t=>t?.id===track.id))return null;
    if(this.decodeTrack)return this.decodeTrack(bytes.slice(0));
    const Decoder=window.OfflineAudioContext||window.webkitOfflineAudioContext;
    return new Decoder(2,1,44100).decodeAudioData(bytes.slice(0));
   });
   this.decodeQueue=decode.catch(()=>{});const buffer=await decode;this.checkOpen();
   if(buffer&&this.tracks.some(t=>t?.id===track.id))this.buffers.set(track.id,buffer);
   return buffer;
  })().finally(()=>this.bufferLoads.delete(track.id));
  this.bufferLoads.set(track.id,loading);return loading;
 }
 async loadDeck(i){
  this.checkOpen();const track=this.tracks[i];if(!track)throw new Error('먼저 트랙을 추가해주세요.');
  if(this.loadedTracks[i]===track.id)return true;
  if(this.deckLoads[i]?.id===track.id)return this.deckLoads[i].promise;
  const task={id:track.id};
  task.promise=(async()=>{
   const buffer=await this.bufferFor(track);
   if(!buffer||this.disposed||this.tracks[i]?.id!==track.id)return false;
   this.elements[i].dispose?.();
   this.elements[i]=this.makeDeck({context:this.context,buffer,destination:this.equalizers[i].input,onEnded:()=>this.originalElements[i].dispatchEvent(new Event('ended'))});
   this.loadedTracks[i]=track.id;this.node.port.postMessage({type:'timeline',deck:i,duration:buffer.duration});this.tempo(i,this.tempos[i]);return true;
  })().finally(()=>{if(this.deckLoads[i]===task)this.deckLoads[i]=null;});
  this.deckLoads[i]=task;return task.promise;
 }
 async play(i,position){
  this.checkOpen();if(!this.ready)throw new Error('먼저 소리를 켜주세요.');
  const operation=++this.operations[i];this.intent[i]=true;await resumePlaybackContext(this.context);
  if(operation!==this.operations[i]||!this.intent[i]||this.scratching[i])return;
  if(!await this.loadDeck(i)||operation!==this.operations[i]||!this.intent[i]||this.scratching[i])return;
  // A long file transfer can outlast a phone audio interruption. Resume again
  // after loading, and recheck cancellation before creating the audible source.
  if(this.context.state&&this.context.state!=='running')await resumePlaybackContext(this.context);
  if(operation!==this.operations[i]||!this.intent[i]||this.disposed)return;
  if(Number.isFinite(position))this.elements[i].currentTime=position;
  await this.elements[i].play();if(!this.intent[i]||this.disposed)this.elements[i].pause();
 }
 pause(i){this.operations[i]++;this.intent[i]=false;this.elements[i].pause();}
 volume(i,value){this.volumes[i]=value;if(this.ready){const gain=this.gains[i].gain;if(value===0){gain.cancelScheduledValues?.(this.context.currentTime);if(gain.setValueAtTime)gain.setValueAtTime(0,this.context.currentTime);else gain.value=0;}else gain.setTargetAtTime(value*.65,this.context.currentTime,.012);}}
 tempo(i,value){
  this.tempos[i]=value;const audio=this.elements[i];
  // Shared-state renders must not keep restarting Safari's rate/pitch pipeline.
  if(audio.preservesPitch!==true)audio.preservesPitch=true;
  if('webkitPreservesPitch' in audio&&audio.webkitPreservesPitch!==true)audio.webkitPreservesPitch=true;
  if(audio.playbackRate!==value)audio.playbackRate=value;
 }
 eq(i,band,value){
  if(!Object.hasOwn(EQ_BANDS,band))throw new Error('알 수 없는 EQ 밴드예요.');
  const gain=eqGain(value);this.eqValues[i][band]=gain;this.equalizers[i]?.setGain(band,gain);return gain;
 }
 receivePositions(positions){
  positions?.forEach((update,i)=>{
   const session=this.sessions[i];
   // Inactive or late messages from another gesture must never overwrite this gesture.
   if(!session||update?.session!==session.id||!Number.isFinite(update.position))return;
   session.position=update.position;this.positions[i]=update.position;
  });
 }
 scratchStart(i){
  if(!this.ready||!this.loadedTracks[i]||this.scratching[i])return;
  const position=this.elements[i].currentTime; // Capture before pausing mobile media.
  const session={id:++this.token,start:position,position,moved:false};
  this.sessions[i]=session;this.positions[i]=position;this.scratching[i]=true;
  this.elements[i].pause();
  this.node.port.postMessage({type:'start',deck:i,position,session:session.id});
 }
 scratchMove(i,rate){
  if(!this.scratching[i]||!Number.isFinite(rate)||Math.abs(rate)<.015)return;
  this.sessions[i].moved=true;
  this.node.port.postMessage({type:'move',deck:i,rate,session:this.sessions[i].id});
 }
 async scratchStop(i,resume){
  if(!this.scratching[i])return;this.scratching[i]=false;
  const session=this.sessions[i],token=++this.token;
  const position=await new Promise(resolve=>{
   const timer=setTimeout(()=>{this.pending.delete(token);resolve(session.position);},1200);
   this.pending.set(token,{resolve,timer,deck:i,session:session.id,fallback:session.position});
   this.node.port.postMessage({type:'stop',deck:i,token,session:session.id});
  });
  if(this.sessions[i]!==session)return;
  // A tap/hold without a drag is only a pause: don't issue any media seek at all.
  if(session.moved||Math.abs(this.elements[i].currentTime-session.start)>.05){
   const safe=session.moved&&Number.isFinite(position)?position:session.start;
   this.elements[i].currentTime=Math.max(0,Math.min(safe,(this.elements[i].duration||this.duration)-.01));
  }
  this.sessions[i]=null;
  if(resume&&this.intent[i])await this.play(i);
 }
 cancelScratch(i){
  const session=this.sessions[i];this.sessions[i]=null;this.scratching[i]=false;
  if(session)this.node?.port.postMessage({type:'stop',deck:i,token:++this.token,session:session.id});
  for(const [token,request] of this.pending)if(request.deck===i){clearTimeout(request.timer);this.pending.delete(token);request.resolve(request.fallback);}
 }
 cue(i){this.pause(i);this.cancelScratch(i);this.elements[i].currentTime=0;this.positions[i]=0;}
 async stopAll(){for(let i=0;i<2;i++){this.pause(i);this.cancelScratch(i);}}
 dispose(){
  if(this.disposed)return;this.stopAll();this.disposed=true;this.ready=false;this.abort.abort();
  clearTimeout(this.loadTimer);this.rejectLoad?.(new Error('오디오 연결이 종료됐어요.'));this.rejectLoad=null;
  this.node?.disconnect();this.scratchOutput?.disconnect();this.context?.close().catch(()=>{});
  this.elements.forEach(a=>a.dispose?.());this.buffers.clear();this.originalElements.forEach(a=>{a.removeAttribute?.('src');a.load?.();});
 }
}
