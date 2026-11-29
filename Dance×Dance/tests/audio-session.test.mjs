import test from 'node:test';import assert from 'node:assert/strict';
import {configurePlaybackSession,resumePlaybackContext} from '../audio/audio-session.mjs';
test('music requests the playback category instead of leaving iOS Web Audio in ambient mode',()=>{
 const session={type:'auto'};configurePlaybackSession({audioSession:session});assert.equal(session.type,'playback');
 configurePlaybackSession({});configurePlaybackSession({get audioSession(){throw new Error('Not supported');}});
});
test('resume is called within the original gesture and a running context resolves',async()=>{
 let called=false;const pending=resumePlaybackContext({state:'running',resume(){called=true;return Promise.resolve();}});
 assert.equal(called,true);await pending;
});
test('a blocked resume fails with a retry instruction instead of waiting forever',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const result=assert.rejects(resumePlaybackContext({state:'suspended',resume:()=>new Promise(()=>{})},8000),/재생 버튼/);
 t.mock.timers.tick(8001);await result;
});
test('a resolved resume that leaves the context interrupted must not report successful playback',async()=>{
 await assert.rejects(resumePlaybackContext({state:'interrupted',resume:async()=>{}}),/일시 중단/);
});
