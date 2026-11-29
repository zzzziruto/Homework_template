import { ACTIONS } from '../recorder/recording.mjs?v=motion4';

export const labels = ACTIONS.map(action => action.id);
export const names = Object.fromEntries(ACTIONS.map(action => [action.id, action.name]));
export const WINDOW_MS = 1200;
export const STEP_MS = 300;
export const GAP_MS = 120;
const INTERVAL_MS = 40;
const mean = values => values.reduce((sum, n) => sum + n, 0) / values.length;
const rms = values => Math.sqrt(mean(values.map(n => n * n)));

function centered(values) {
  const avg = mean(values);
  return values.map(n => n - avg);
}

// Use timestamps, not the event interval field (older exports use different units).
// Training and live inference both pass through this exact interpolation and filter.
export function describeWindow(points, start) {
  const end = start + WINDOW_MS;
  if (points.length < 2 || points[0].tMs > start || points.at(-1).tMs < end) return null;
  let i = 0;
  while (i + 1 < points.length && points[i + 1].tMs <= start) i++;
  const source = points[i].source;
  const axes = [[], [], []];
  for (let t = start; t <= end; t += INTERVAL_MS) {
    while (i + 1 < points.length && points[i + 1].tMs < t) {
      if (!continuous(points[i], points[i + 1], source)) return null;
      i++;
    }
    const a = points[i], b = points[i + 1];
    if (!b || !continuous(a, b, source)) return null;
    const u = (t - a.tMs) / (b.tMs - a.tMs);
    for (const [k, key] of ['x', 'y', 'z'].entries()) {
      const v = a[key] + (b[key] - a[key]) * u;
      if (!Number.isFinite(v)) return null;
      axes[k].push(v);
    }
  }
  const signals = axes.map(centered);
  const scale = signals.map(rms);
  const energy = Math.hypot(...scale);
  const tailEnergy = Math.hypot(...axes.map(axis => rms(centered(axis.slice(-7)))));
  const features = [];
  for (const [k, signal] of signals.entries()) {
    const intensity = scale[k];
    const diff = signal.slice(1).map((v, n) => v - signal[n]);
    features.push(Math.log1p(intensity), Math.log1p(Math.max(...signal) - Math.min(...signal)),
      Math.log1p(rms(diff)), intensity / Math.max(energy, 0.01));
    // Autocorrelation at physical lags captures differences in gesture rhythm.
    for (const lag of [2, 5, 9]) {
      const products = signal.slice(lag).map((v, n) => v * signal[n]);
      features.push(mean(products) / Math.max(intensity ** 2, 0.01));
    }
  }
  for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) {
    features.push(mean(signals[i].map((v, k) => v * signals[j][k])) / Math.max(scale[i] * scale[j], 0.01));
  }
  return { features, energy, tailEnergy };
}

function continuous(a, b, source) {
  const dt = b.tMs - a.tMs;
  return dt > 0 && dt <= GAP_MS && a.source === source && b.source === source;
}

export function moving(window) {
  return window && window.energy >= 0.9 && window.tailEnergy >= 0.55;
}

// Stable per-record shuffle, independent of the original file's label/time order.
function hash(id) {
  let value = 2166136261;
  for (const c of id) value = Math.imul(value ^ c.charCodeAt(0), 16777619);
  return value >>> 0;
}

export function prepareDataset(data) {
  if (!Array.isArray(data.samples)) throw Error('기록 페이지에서 내보낸 JSON 파일을 선택해주세요.');
  const ids = new Set(), groups = new Map(labels.map(label => [label, []]));
  for (const sample of data.samples) {
    const label = sample.actionId === 'jump' ? 'tempo' : sample.actionId;
    if (!groups.has(label)) continue; // Preserve old resting samples in the recorder, omit them here.
    if (!sample.id || ids.has(sample.id)) throw Error('원본 기록 ID가 중복되거나 비어 있어요.');
    ids.add(sample.id);
    groups.get(label).push({ id: sample.id, label, points: sample.points, sequence: sample.sequence });
  }
  const train = [], validation = [];
  for (const [label, records] of groups) {
    if (records.length < 2) throw Error(names[label] + '의 독립된 기록이 두 개 이상 필요해요.');
    records.sort((a, b) => hash(a.id) - hash(b.id) || a.id.localeCompare(b.id));
    const count = Math.max(1, Math.round(records.length * 0.2));
    validation.push(...records.slice(0, count));
    train.push(...records.slice(count));
  }
  const segment = records => records.map(record => {
    const { points, ...info } = record;
    if (!Array.isArray(points) || points.some((p, i) => ![p.tMs,p.x,p.y,p.z].every(Number.isFinite) ||
        (i && p.tMs < points[i-1].tMs))) throw Error('시간 또는 가속도 값이 잘못된 기록이 있어요.');
    const series = points.filter((p, i) => !i || p.tMs > points[i-1].tMs);
    const windows = [];
    if (series.length) {
      for (let start = series[0].tMs; start + WINDOW_MS <= series.at(-1).tMs; start += STEP_MS) {
        const window = describeWindow(series, start);
        if (window) windows.push({ ...window, start });
      }
    }
    return { ...info, windows };
  });
  const result = {train: segment(train), validation: segment(validation)};
  for (const label of labels) {
    if (!result.train.some(r => r.label === label && r.windows.some(moving)) ||
        !result.validation.some(r => r.label === label && r.windows.length)) {
      throw Error(names[label] + '의 학습 또는 검증에 사용할 연속 센서 구간이 부족해요.');
    }
  }
  return result;
}

export function decision(window, results) {
  if (!moving(window)) return 'still';
  const [first, second] = results || [];
  if (!labels.includes(first?.label) || !Number.isFinite(first.confidence) || !Number.isFinite(second?.confidence) ||
      first.confidence < 0.80 || first.confidence - second.confidence < 0.25) return 'unsure';
  return first.label;
}

// Credit one stable gesture; overlapping predictions cannot repeatedly score it.
// A new bout of the same gesture requires a quiet window to re-arm it.
export class ScoreGate {
  last = null;
  streak = 0;
  credited = null;

  update(label) {
    if (label === 'still') this.credited = null;
    if (!labels.includes(label)) {
      this.last = null;
      this.streak = 0;
      return 0;
    }
    this.streak = label === this.last ? this.streak + 1 : 1;
    this.last = label;
    if (this.streak < 2 || this.credited === label) return 0;
    this.credited = label;
    return 1;
  }
}
