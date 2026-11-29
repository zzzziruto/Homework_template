import test from 'node:test';import assert from 'node:assert/strict';
import {DJAudio} from '../audio/audio-engine.mjs';import {BUILTIN_TRACKS} from '../tracks.mjs';
function fixture({readTrack,decodeTrack}={}){
 const elements=[0,1].map(()=>Object.assign(new EventTarget(),{currentTime:0,paused:true,playbackRate:1,pause(){this.paused=true;}}));
 let reads=0,decodes=0;
 const engine=new DJAudio(elements,{
  readTrack:readTrack||(async()=>{reads++;return new ArrayBuffer(4);}),
  decodeTrack:decodeTrack||(async()=>{decodes++;return {duration:200};}),
  makeDeck:({buffer,onEnded})=>({duration:buffer.duration,paused:true,playbackRate:1,currentTime:0,preservesPitch:true,async play(){this.paused=false;},pause(){this.paused=true;},dispose(){this.paused=true;this.disposed=true;},onEnded})
 });
 engine.ready=true;engine.context={currentTime:1,async resume(){},async close(){}};engine.equalizers=[{input:{}},{input:{}}];engine.node={port:{postMessage(){}},disconnect(){}};
 return {engine,elements,get reads(){return reads;},get decodes(){return decodes;}};
}
test('the two decks reuse one decoded song, while selecting another song never stops the other deck',async()=>{
 const f=fixture();await Promise.all([f.engine.play(0),f.engine.play(1)]);
 assert.equal(f.reads,1);assert.equal(f.decodes,1);assert.ok(f.elements.every(a=>!a.paused));
 f.elements[1].currentTime=87;const right=f.elements[1];f.engine.selectTrack(0,BUILTIN_TRACKS[0]);
 assert.equal(right.paused,false);assert.equal(right.currentTime,87);assert.equal(f.elements[0].currentTime,0);
 await f.engine.play(0);assert.equal(f.reads,2);assert.equal(f.decodes,2);assert.equal(right.paused,false);
});
test('a late file/decode cannot load or play a track after selection changes or leaving',async()=>{
 for(const reason of ['select','leave','pause']){
  let finish;const started=new Promise(resolve=>{finish=resolve;});
  const f=fixture({readTrack:()=>started});const playing=f.engine.play(0);await Promise.resolve();
  if(reason==='select')f.engine.selectTrack(0,BUILTIN_TRACKS[0]);else if(reason==='leave')f.engine.dispose();else f.engine.pause(0);
  finish(new ArrayBuffer(4));await playing.catch(error=>{if(reason!=='leave')throw error;});
  assert.ok(f.elements.every(a=>a.paused),reason);
  if(reason==='select')assert.notEqual(f.engine.loadedTracks[0],'bad-romance');
 }
});
test('removing the final song releases its decoded buffer and stops the deck',async()=>{
 const f=fixture();await f.engine.play(0);const old=f.elements[0];f.engine.selectTrack(0,null);f.engine.selectTrack(1,null);
 assert.equal(old.disposed,true);assert.equal(f.engine.buffers.size,0);assert.equal(f.elements[0].duration,0);assert.equal(f.elements[0].paused,true);
 await assert.rejects(f.engine.play(0),/트랙/);
});
test('an interruption during MP3 preparation is resumed before the audible source starts',async()=>{
 let f,resumes=0;f=fixture({decodeTrack:async()=>{f.engine.context.state='interrupted';return {duration:200};}});
 f.engine.context.state='running';f.engine.context.resume=async()=>{resumes++;f.engine.context.state='running';};
 await f.engine.play(0);assert.equal(resumes,2);assert.equal(f.elements[0].paused,false);
});
test('an interruption that persists after loading cannot masquerade as successful playback',async()=>{
 let f,resumes=0;f=fixture({decodeTrack:async()=>{f.engine.context.state='interrupted';return {duration:200};}});
 f.engine.context.state='running';f.engine.context.resume=async()=>{if(++resumes===1)f.engine.context.state='running';};
 await assert.rejects(f.engine.play(0),/일시 중단/);assert.equal(f.elements[0].paused,true);
});
