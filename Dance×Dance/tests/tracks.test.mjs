import test from 'node:test';import assert from 'node:assert/strict';
import {BUILTIN_TRACKS,defaultTracks,validateTracks,MAX_FILE_BYTES} from '../tracks.mjs';
import {PROTOCOL,createSession,stepSession} from '../session.mjs';
function fixture(){
 const peers=['a','b','c'].map((c,i)=>({protocol:PROTOCOL,id:c.repeat(36),stream:c.repeat(36),active:true,kind:i===2?'observer':'mobile',joinedAt:0,observedAt:0}));
 let state=createSession('tracks',0),now=0;
 const tick=at=>{now=at;peers.forEach(p=>p.observedAt=now);state=stepSession(state,peers,now,()=>state.phase==='preparing'?.25:0)||state;};
 const send=(i,name,body)=>{const p=peers[i];p.command={seq:(state.acks[p.stream]?.seq||0)+1,epoch:state.epoch,round:state.round,name,body};tick(now+10);};
 tick(0);tick(5000);send(0,'ready',{epoch:state.epoch,round:state.round});return {peers,send,get state(){return state;}};
}
test('track metadata is bounded to four unique local or content-addressed MP3 tracks',()=>{
 const upload={id:'file-'+'a'.repeat(64),title:'My song',artist:'Artist',bpm:120,duration:200,size:1000};
 assert.equal(validateTracks([...defaultTracks().slice(0,3),upload]).length,4);
 assert.throws(()=>validateTracks([...defaultTracks(),upload,{...upload,id:'file-'+'b'.repeat(64)}]));
 assert.throws(()=>validateTracks([upload,upload]));assert.throws(()=>validateTracks([{...upload,bpm:null}]));
 assert.throws(()=>validateTracks([{...upload,size:MAX_FILE_BYTES+1}]));
 assert.equal(validateTracks([{...upload,src:'https://unexpected.example/file.mp3'}])[0].src,undefined);
 assert.deepEqual(validateTracks([]),[]);
});
test('an observer reorders shared tracks without joining or interrupting either selected song',()=>{
 const f=fixture();f.send(1,'controls',{patch:{playingL:true,playingR:true,tempoR:.8}});
 f.send(2,'playlist',{tracks:[BUILTIN_TRACKS[1],BUILTIN_TRACKS[0],BUILTIN_TRACKS[2]],baseVersion:0});
 assert.equal(f.state.members.length,2);assert.ok(f.state.members.every(m=>m.id!==f.peers[2].id));
 assert.equal(f.state.controls.trackL,'bad-romance');assert.equal(f.state.controls.padL,0);
 assert.equal(f.state.controls.playingL,true);assert.equal(f.state.controls.playingR,true);assert.equal(f.state.controls.tempoR,.8);
 assert.equal(f.state.remaining,35);assert.equal(f.state.phase,'playing');
});
test('deleting a selected song stops only that deck and keeps the other song and tempo',()=>{
 const f=fixture();f.send(1,'controls',{patch:{padR:2}});f.send(1,'controls',{patch:{playingL:true,playingR:true,tempoL:.9,tempoR:.8}});
 f.send(2,'playlist',{tracks:[BUILTIN_TRACKS[0],BUILTIN_TRACKS[2]],baseVersion:0});
 assert.equal(f.state.controls.trackL,'let-me-love-you');assert.equal(f.state.controls.playingL,false);assert.equal(f.state.controls.tempoL,.5);
 assert.equal(f.state.controls.trackR,'lush-life');assert.equal(f.state.controls.playingR,true);assert.equal(f.state.controls.tempoR,.8);
});
test('pad selection preserves a subsequent Play tap in the same batch and empty lists cannot start sound',()=>{
 const f=fixture();f.send(1,'controls',{patch:{playingL:true,playingR:true,tempoL:1}});
 f.send(1,'controls',{patch:{padL:0,playingL:true}});
 assert.equal(f.state.controls.trackL,'let-me-love-you');assert.equal(f.state.controls.playingL,true);assert.equal(f.state.controls.tempoL,.5);assert.equal(f.state.controls.playingR,true);
 f.send(2,'playlist',{tracks:defaultTracks().slice(0,3),baseVersion:0});f.send(1,'controls',{patch:{padL:3,volumeL:0}});assert.ok(f.state.acks[f.peers[1].stream].error);assert.equal(f.state.controls.volumeL,.8);
 f.send(2,'playlist',{tracks:[],baseVersion:f.state.playlistVersion});assert.equal(f.state.controls.padL,-1);assert.equal(f.state.controls.trackL,null);assert.equal(f.state.controls.playingR,false);
 f.send(1,'controls',{patch:{volumeL:0,playingL:true}});assert.ok(f.state.acks[f.peers[1].stream].error);assert.equal(f.state.controls.volumeL,.8);
});
test('concurrent stale settings and pad requests cannot overwrite a newer playlist',()=>{
 const f=fixture();f.send(2,'playlist',{tracks:[BUILTIN_TRACKS[1]],baseVersion:0});
 f.send(2,'playlist',{tracks:defaultTracks(),baseVersion:0});assert.equal(f.state.playlist.length,1);assert.ok(f.state.acks[f.peers[2].stream].error);
 f.send(1,'controls',{patch:{padL:0},playlistVersion:0});assert.ok(f.state.acks[f.peers[1].stream].error);
});
test('a third mobile that was not admitted cannot replace the shared track settings',()=>{
 const f=fixture();f.peers.push({...f.peers[0],id:'d'.repeat(36),stream:'d'.repeat(36),joinedAt:1000});
 f.send(3,'playlist',{tracks:[],baseVersion:0});
 assert.equal(f.state.members.length,2);assert.equal(f.state.playlist.length,4);assert.match(f.state.acks[f.peers[3].stream].error,/컴퓨터/);
});
test('both dancer and DJ are forbidden from changing the computer-managed playlist',()=>{
 const f=fixture();
 for(const i of [0,1]){f.send(i,'playlist',{tracks:[],baseVersion:0});assert.match(f.state.acks[f.peers[i].stream].error,/컴퓨터/);assert.equal(f.state.playlist.length,4);}
 f.send(1,'controls',{patch:{padL:0}});assert.equal(f.state.controls.trackL,'let-me-love-you');
});
