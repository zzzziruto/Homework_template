import test from 'node:test';import assert from 'node:assert/strict';
import {CountdownDisplay,COUNTDOWN_MS} from '../countdown.mjs';
import {PROTOCOL,createSession,stepSession,viewSession} from '../session.mjs';
const state=(patch={})=>({epoch:'pair',round:1,phase:'countdown',countdownMs:COUNTDOWN_MS,...patch});
test('a two-second phone clock error cannot make the countdown start at five',()=>{
 const peers=['a','b'].map(c=>({protocol:PROTOCOL,id:c.repeat(36),stream:c.repeat(36),kind:'mobile',active:true,joinedAt:0,observedAt:0}));
 const session=stepSession(createSession('pair',0),peers,0),view=viewSession(session,peers[1].id,-2000);
 assert.equal(Math.ceil(view.deadline-view.serverTime),5,'Reproduce the old clock-derived display');
 const display=new CountdownDisplay();display.sync(view,0);assert.deepEqual([0,1000,2000].map(now=>display.seconds(now)),[3,2,1]);
});
test('same-round snapshots and clock corrections cannot extend or reverse a running countdown',()=>{
 const display=new CountdownDisplay();display.sync(state(),0);display.sync(state({serverTime:-9999,deadline:9999}),1100);assert.equal(display.seconds(1100),2);
 display.sync(state({countdownMs:3000}),2100);assert.equal(display.seconds(2100),1);
});
test('a later host snapshot can shorten the display and the last digit stays one until the role arrives',()=>{
 const display=new CountdownDisplay();display.sync(state(),0);display.sync(state({countdownMs:800}),1000);
 assert.equal(display.seconds(1000),1);assert.equal(display.seconds(10000),1);display.sync(state({phase:'role'}),10000);assert.equal(display.seconds(10000),null);
});
test('new rounds and reconnecting after waiting get a fresh three-second countdown',()=>{
 const display=new CountdownDisplay();display.sync(state(),0);assert.equal(display.seconds(2000),1);display.sync(state({round:2}),2000);assert.equal(display.seconds(2000),3);
 display.sync(state({phase:'waiting'}),3000);display.sync(state({round:2}),4000);assert.equal(display.seconds(4000),3);
});
test('an old or oversized countdown snapshot never displays a value outside three through one',()=>{
 const display=new CountdownDisplay();display.sync(state({countdownMs:5000}),0);assert.equal(display.seconds(0),3);
 display.sync(state({countdownMs:-100}),1000);assert.equal(display.seconds(1000),1);
});
