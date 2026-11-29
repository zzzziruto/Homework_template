import { MotionRecognizer } from './training/recognizer.mjs';
import { WINDOW_MS } from './training/windows.mjs';

// The model identifies the type of movement. A separate edge detector finds
// the completed cycles within that movement, including consecutive repetitions.
class Repetitions {
  constructor() {
    this.smooth = [0,0,0];
    this.baseline = null;
    this.axis = null;
    this.phase = 0;
    this.lowSince = null;
    this.airborne = false;
    this.last = -Infinity;
  }
  jump(gravity, now) {
    const force = Math.hypot(gravity.x, gravity.y, gravity.z);
    if (force < 7) {
      this.lowSince ??= now;
      if (now - this.lowSince >= 50) { this.airborne = true; this.flightAt = now; }
    } else this.lowSince = null;
    if (!this.airborne) return false;
    if (now - this.flightAt > 500) this.airborne = false;
    if (!this.airborne || force < 12) return false;
    this.airborne = false;
    return true;
  }
  cycle(reading, now, dt) {
    const values = [reading.x, reading.y, reading.z];
    // Even gravity-free acceleration can have a DC offset: a rotating phone
    // measures sustained centripetal acceleration in its own coordinate frame.
    this.baseline ??= reading.source==='accelerationIncludingGravity'?[...values]:[0,0,0];
    const drift = 1-Math.exp(-dt/360);
    values.forEach((v,i) => {
      this.baseline[i] += (v-this.baseline[i])*drift;
      values[i] -= this.baseline[i];
    });
    const blend = 1-Math.exp(-dt/60);
    this.smooth = this.smooth.map((prev,i) => prev + blend*(values[i]-prev));
    if (this.phase && now-this.started > 2600) this.phase = 0;
    if (!this.phase) {
      this.axis = this.smooth.reduce((best,v,i,a) => Math.abs(v)>Math.abs(a[best]) ? i : best, 0);
      const value = this.smooth[this.axis];
      if (Math.abs(value) >= 2.2) { this.sign = Math.sign(value); this.phase = 1; this.started = now; }
      return false;
    }
    const v = this.sign * this.smooth[this.axis];
    if (this.phase === 1 && v < -2 && now-this.started >= 85) this.phase = 2;
    if (this.phase !== 2 || v < -0.5 || now-this.started < 250) return false;
    this.phase = 0;
    return true;
  }
  sample(kind, reading, now) {
    const dt = Math.min(120, now-(this.previous ?? now-17));
    this.previous = now;
    const edge = kind === 'tempo' && reading.accelerationIncludingGravity
      ? this.jump(reading.accelerationIncludingGravity, now) : this.cycle(reading, now, dt);
    if (!edge || now-this.last < 300) return false;
    this.last = now;
    return true;
  }
}

export class MissionMotion {
  constructor(model) {
    this.recognizer = new MotionRecognizer(model);
    this.setTarget(null);
  }
  setTarget(target) {
    if (this.target === target) return;
    this.target = target;
    this.recognizer.reset();
    this.resetCycles();
  }
  resetCycles() {
    this.cycles = new Repetitions();
    this.pending = [];
    this.streak = 0;
  }
  sample(event, now) {
    if (!this.target) return 0;
    const sample = this.recognizer.sample(event, now);
    if (!sample) return 0;
    if (sample.interrupted) this.resetCycles();
    if (this.cycles.sample(this.target.kind, sample.reading, now)) this.pending.push(now);
    this.pending = this.pending.filter(time => time >= now-WINDOW_MS);
    if (!sample.verdict) return 0;
    if (sample.verdict !== this.target.kind) {
      this.streak = 0;
      this.pending = [];
      return 0;
    }
    if (++this.streak < 2) return 0;
    const count = this.pending.length;
    this.pending = [];
    return count;
  }
}
