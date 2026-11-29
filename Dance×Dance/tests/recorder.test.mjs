import test from 'node:test';import assert from 'node:assert/strict';
import {RecordingSession,readAcceleration,ACTIONS} from '../recorder/recording.mjs';
import {createRecordingFile,shareRecording} from '../recorder/export.mjs';
import {RecordingStore} from '../recorder/store.mjs';
function fixture(){let now=1000,number=0;const session=new RecordingSession({now:()=>now,wallNow:()=>1700000000000+now,id:()=>`sample-${++number}`});return {session,setTime:value=>{now=value;}};}
const event=(x=0,y=0,z=0)=>({acceleration:{x,y,z},accelerationIncludingGravity:{x,y,z:9.81},interval:16.67});
test('five action names are saved with separate start-relative XYZ series and recording boundaries',()=>{
 const f=fixture();f.session.add(event(999));
 for(const [i,action] of ACTIONS.entries()){const start=1000+i*1000;f.setTime(start);f.session.start(action.id);f.setTime(start+25);f.session.add(event(i,0,-i));f.setTime(start+75);f.session.add(event(i+1,2,3));f.setTime(start+100);f.session.stop();f.session.add(event(999));}
 const data=f.session.exportData();assert.equal(data.sampleCount,5);assert.deepEqual(data.samples.map(s=>s.action),['스크래치','EQ','볼륨','점프','쉬기']);
 for(const s of data.samples){assert.deepEqual(s.points.map(p=>p.tMs),[25,75]);assert.equal(s.durationMs,100);assert.equal(s.points.length,2);assert.equal(s.endReason,'manual');assert.ok(s.startedAt&&s.endedAt);}
 assert.equal(data.accelerationUnit,'m/s²');assert.equal(data.timeUnit,'ms');
});
test('linear acceleration is preferred, gravity fallback is labelled, and missing values never become zero',()=>{
 assert.equal(readAcceleration(event()).source,'acceleration');
 const fallback=readAcceleration({acceleration:{x:null,y:null,z:null},accelerationIncludingGravity:{x:0,y:0,z:9.81}});assert.equal(fallback.source,'accelerationIncludingGravity');assert.equal(fallback.z,9.81);
 assert.equal(readAcceleration({acceleration:{x:0,y:NaN,z:0}}),null);assert.equal(readAcceleration({}),null);
});
test('invalid selection, overlapping recordings, exporting during capture, and empty samples are rejected',()=>{
 const f=fixture();assert.throws(()=>f.session.start('tempo'));assert.throws(()=>f.session.exportData());f.session.start('rest');assert.throws(()=>f.session.start('eq'));assert.throws(()=>f.session.exportData());assert.equal(f.session.stop(),null);assert.equal(f.session.samples.length,0);
});
test('resting zeroes and interrupted samples remain real samples with their captured action',()=>{
 const f=fixture();f.session.start('rest');f.session.add(event());f.setTime(1600);const sample=f.session.stop('page-hidden');assert.equal(sample.action,'쉬기');assert.equal(sample.endReason,'page-hidden');assert.equal(sample.points[0].x,0);assert.equal(sample.durationMs,600);
});
test('restored samples are included once and new sequences continue across visits',()=>{
 const f=fixture();f.session.start('eq');f.session.add(event());f.session.stop();const restored=new RecordingSession({samples:f.session.samples});restored.start('volume');restored.add(event());restored.stop();assert.deepEqual(restored.exportData().samples.map(s=>s.sequence),[1,2]);
});
test('one JSON File contains every sample and a supported share receives that file',async()=>{
 const f=fixture();for(const action of ['scratch','jump']){f.session.start(action);f.session.add(event(1,2,3));f.session.stop();}const file=createRecordingFile(f.session.exportData());let shared;
 const result=await shareRecording(file,{nav:{canShare:({files})=>files[0]===file,async share(data){shared=data;}},download(){throw new Error('Unexpected download');}});
 assert.equal(result,'shared');assert.equal(file.type,'application/json');assert.ok(file.name.endsWith('.json'));assert.equal(shared.files.length,1);assert.equal(JSON.parse(await shared.files[0].text()).samples.length,2);assert.equal(f.session.samples.length,2);
});
test('unsupported file sharing and share failures download the complete file, while cancel never downloads',async()=>{
 const file=new File(['{}'],'recordings.json',{type:'application/json'});let downloads=0;
 for(const nav of [{},{canShare:()=>false,share(){}},{canShare:()=>true,async share(){throw new Error('File not accepted');}}])assert.equal(await shareRecording(file,{nav,download:f=>{assert.equal(f,file);downloads++;}}),'downloaded');
 assert.equal(downloads,3);assert.equal(await shareRecording(file,{nav:{canShare:()=>true,async share(){throw Object.assign(new Error('Cancelled'),{name:'AbortError'});}},download(){throw new Error('Unexpected download');}}),'cancelled');
});
test('unavailable or full persistent storage cannot prevent exporting in-memory samples',async()=>{
 const store=new RecordingStore(null);assert.deepEqual(await store.load(),[]);assert.equal(await store.save({id:'test'}),false);
 const full=new RecordingStore(null);full.open=async()=>({transaction(){throw new Error('Quota exceeded');}});assert.equal(await full.save({id:'test'}),false);
 const f=fixture();f.session.start('rest');f.session.add(event());f.session.stop();assert.equal(f.session.exportData().samples.length,1);
});
