import { readAcceleration } from '../recorder/recording.mjs?v=motion4';
import { describeWindow, decision, moving, GAP_MS, STEP_MS, WINDOW_MS } from './windows.mjs';

// A signal discontinuity also breaks the consumer's in-progress gesture.
export class MotionRecognizer {
  constructor(model) {
    this.model = model;
    this.reset();
  }
  reset() {
    this.points = [];
    this.lastPrediction = -Infinity;
  }
  sample(event, now) {
    const reading = readAcceleration(event);
    if (!reading) return null;
    const previous = this.points.at(-1);
    const interrupted = !!previous && (now - previous.tMs > GAP_MS || previous.source !== reading.source || now < previous.tMs);
    if (interrupted) this.reset();
    if (this.points.at(-1)?.tMs === now) return null;
    this.points.push({...reading, tMs:now});
    const start = now - WINDOW_MS;
    while (this.points.length > 1 && this.points[1].tMs <= start) this.points.shift();
    let verdict = null;
    if (this.points[0].tMs <= start && now - this.lastPrediction >= STEP_MS) {
      this.lastPrediction = now;
      const window = describeWindow(this.points, start);
      verdict = decision(window, moving(window) ? this.model.classifySync(window.features) : []);
    }
    return {reading, interrupted, verdict};
  }
}
