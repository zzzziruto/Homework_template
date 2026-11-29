import test from 'node:test';
import assert from 'node:assert/strict';
import { MissionMotion } from '../mission-motion.mjs';

function fixture(label) {
  const model = {label, confidence:.99, classifySync() {
    return [{label:this.label, confidence:this.confidence}, {label:'other',confidence:1-this.confidence}];
  }};
  const motion = new MissionMotion(model);
  let now = 0, count = 0;
  function run(ms, value) {
    for (let t = 0; t < ms; t += 20) {
      const x = value(t);
      count += motion.sample({acceleration:{x,y:0,z:0},accelerationIncludingGravity:{x:0,y:0,z:9.8+x}},now);
      now += 20;
    }
  }
  const quiet = () => run(1800,()=>0);
  return {model, motion, run, quiet, get count(){return count;}};
}
test('consecutive rotations and reciprocating movements each count once per completed cycle', () => {
  for (const kind of ['scratch','eq','volume']) {
    const f=fixture(kind);f.motion.setTarget({kind});f.quiet();
    f.run(3000,t=>9*Math.sin(2*Math.PI*t/1000));
    f.run(300,()=>0);
    assert.equal(f.count,3,kind);
  }
});
test('continuous jumps require distinct flights and landings, and an uncertain prediction cannot score', () => {
  const f=fixture('tempo');f.motion.setTarget({kind:'tempo'});f.quiet();
  const jump=t=>t%700<240?-8:t%700<450?12:0;
  f.model.confidence=.6;f.run(2100,jump);assert.equal(f.count,0);
  f.quiet();f.model.confidence=.99;f.run(2100,jump);f.run(400,()=>0);assert.equal(f.count,3);
  f.quiet();assert.equal(f.count,3);
});
test('a target change drops a pending landing and its classifier history', () => {
  const f=fixture('tempo');f.motion.setTarget({kind:'tempo'});f.quiet();
  f.run(180,()=>-8);
  f.motion.setTarget({kind:'scratch'});f.run(200,()=>12);f.quiet();
  f.motion.setTarget({kind:'tempo'});f.run(400,()=>12);f.quiet();
  assert.equal(f.count,0);
});
