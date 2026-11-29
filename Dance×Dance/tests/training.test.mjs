import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareDataset, labels, describeWindow, moving, decision, ScoreGate } from '../training/windows.mjs';
import { RecordingSession } from '../recorder/recording.mjs';

function series(length) {
  return Array.from({length}, (_, i) => ({tMs:i*20, x:5*Math.sin(i/4), y:Math.cos(i/8), z:0, source:'acceleration'}));
}
function fixture() {
  return {samples:labels.flatMap(label => [0,1,2,3,4].map(i => ({
    id:label+i, actionId:label === 'tempo' ? 'jump' : label, points:series(i ? 72 : 241)
  })))};
}
test('stratified splits are disjoint and stable before overlapping windows are extracted', () => {
  const data = fixture();
  data.samples.push({actionId:'rest', id:'rest', points:series(72)});
  const {train, validation} = prepareDataset(data);
  assert.equal(train.length,16);
  assert.equal(validation.length,4);
  const all = [...train,...validation];
  assert.equal(new Set(all.map(r=>r.id)).size,20);
  assert.deepEqual(validation.map(r=>r.label),labels);
  assert.deepEqual(prepareDataset({samples:data.samples.reverse()}).validation,validation);
  assert.equal(all.find(r=>r.id==='scratch0').windows.length,13);
  assert.equal(all.find(r=>r.id==='scratch1').windows.length,1);
  data.samples.push(data.samples.find(s=>s.actionId==='scratch'));
  assert.throws(()=>prepareDataset(data),/중복/);
});
test('stillness including gravity, sensor gaps and source changes never create a motion window for scoring', () => {
  const points=series(72);
  assert.ok(moving(describeWindow(points,0)));
  assert.equal(describeWindow(points.filter(p=>p.tMs<400 || p.tMs>800),0),null);
  const changed=points.map(p=>({...p,source:p.tMs<400?'acceleration':'accelerationIncludingGravity'}));
  assert.equal(describeWindow(changed,0),null);
  const staticWindow = describeWindow(points.map(p=>({...p,x:0.03,y:0,z:9.81})),0);
  assert.equal(decision(staticWindow,[{label:'eq',confidence:1}]),'still');
  const quietTail=describeWindow(points.map(p=>p.tMs<900?p:{...p,x:0,y:0}),0);
  assert.equal(moving(quietTail),false);
});
test('uncertainty breaks a streak, repeated overlapping windows credit only one point', () => {
  const active=describeWindow(series(72),0);
  const results=p=>[{label:'scratch',confidence:p},{label:'eq',confidence:1-p}];
  assert.equal(decision(active,results(.64)),'unsure');
  assert.equal(decision(active,results(.95)),'scratch');
  const gate=new ScoreGate();
  assert.deepEqual(['still','scratch','unsure','scratch','scratch','scratch','unsure','scratch','scratch','still','scratch','scratch'].map(k=>gate.update(k)),
    [0,0,0,0,1,0,0,0,0,0,0,1]);
});
test('saved jump recordings export as tempo and historical rest recordings remain available', () => {
  const session=new RecordingSession({samples:[{sequence:1,actionId:'jump',action:'점프'},{sequence:2,actionId:'rest',action:'쉬기'}]});
  assert.deepEqual(session.exportData().samples.map(s=>[s.actionId,s.action]),[['tempo','템포'],['rest','쉬기']]);
  assert.throws(()=>session.start('rest'));
});
