import test from 'node:test';import assert from 'node:assert/strict';
import {ControllerPlaylist} from '../controller-playlist.mjs';import {defaultTracks} from '../tracks.mjs';
const KEY='dance-track-list-v1';
function storage(tracks){const values=new Map(tracks?[[KEY,JSON.stringify(tracks)]]:[]);return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};}
test('the computer restores its saved song list instead of losing it to an earlier mobile session',async()=>{
 const saved=defaultTracks().reverse(),store=storage(saved),controller=new ControllerPlaylist({storage:store,mobile:false});
 const state={playlist:defaultTracks(),playlistVersion:9};controller.observe(state.playlist);
 assert.deepEqual(JSON.parse(store.getItem(KEY)),saved);assert.equal(controller.canEdit(true,false),false);
 let received;
 const latest=await controller.restore(state,async(tracks,baseVersion)=>{received={tracks,baseVersion};return {...state,playlist:tracks,playlistVersion:10};});
 assert.deepEqual(received,{tracks:saved,baseVersion:9});assert.deepEqual(latest.playlist,saved);assert.equal(controller.canEdit(true,false),true);
});
test('mobile devices cannot seed or save configuration from old local song lists',async()=>{
 const saved=defaultTracks().reverse(),store=storage(saved),controller=new ControllerPlaylist({storage:store,mobile:true});
 assert.deepEqual(controller.initialTracks,defaultTracks());controller.observe([]);assert.deepEqual(JSON.parse(store.getItem(KEY)),saved);
 assert.equal(controller.canEdit(true,false),false);let calls=0;await controller.restore({playlist:[]},()=>{calls++;});assert.equal(calls,0);
});
test('a new computer remembers the server list and empty saved lists remain valid',async()=>{
 const store=storage(),controller=new ControllerPlaylist({storage:store,mobile:false});controller.observe([]);
 const reopened=new ControllerPlaylist({storage:store,mobile:false});assert.deepEqual(reopened.initialTracks,[]);
 await reopened.restore({playlist:[]},()=>{throw new Error('Must not request an unchanged playlist');});assert.equal(reopened.canEdit(true,false),true);
});
test('a failed restore keeps the computer source list and waits before retrying',async t=>{
 t.mock.timers.enable({apis:['Date'],now:1000});const saved=defaultTracks().reverse(),store=storage(saved),controller=new ControllerPlaylist({storage:store,mobile:false}),state={playlist:[],playlistVersion:1};
 await assert.rejects(controller.restore(state,async()=>{throw new Error('Disconnected');}));controller.observe([]);
 assert.deepEqual(JSON.parse(store.getItem(KEY)),saved);let calls=0;await controller.restore(state,()=>{calls++;});assert.equal(calls,0);
 t.mock.timers.tick(3001);await controller.restore(state,async tracks=>({playlist:tracks,playlistVersion:2}));assert.equal(controller.canEdit(true,false),true);
});

test('only the old untouched default gains the HEAT pad on upgrade',()=>{
 const old=defaultTracks().slice(0,3);
 assert.deepEqual(new ControllerPlaylist({storage:storage(old),mobile:false}).initialTracks,defaultTracks());
 assert.deepEqual(new ControllerPlaylist({storage:storage(old.reverse()),mobile:false}).initialTracks,old);
});

test('removing HEAT from the new four-pad default survives a desktop reload',()=>{
 const store=storage(),controller=new ControllerPlaylist({storage:store,mobile:false}),three=defaultTracks().slice(0,3);
 controller.observe(three);
 assert.deepEqual(new ControllerPlaylist({storage:store,mobile:false}).initialTracks,three);
});
