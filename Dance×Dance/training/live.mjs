import { createMotionSensor } from '../motion.mjs';
import { readAcceleration } from '../recorder/recording.mjs?v=motion4';
import { describeWindow, decision, moving, ScoreGate, names, GAP_MS, STEP_MS, WINDOW_MS } from './windows.mjs';
import { restore } from './model.mjs';

const $ = id => document.getElementById(id);
const display = {...names, still:'정지', unsure:'불확실'};
let model, points = [], gate = new ScoreGate(), lastPrediction = -Infinity, score = 0;
let attempt = 0, checking = false;

function resetWindow() {
  points = [];
  gate = new ScoreGate();
  lastPrediction = -Infinity;
  $('prediction').textContent = '동작 대기 중';
}
function onSample(event) {
  const reading = readAcceleration(event);
  if (!model || !reading) return;
  const now = performance.now(), previous = points.at(-1);
  if (previous && (now - previous.tMs > GAP_MS || previous.source !== reading.source)) resetWindow();
  if (points.at(-1)?.tMs === now) return;
  points.push({...reading, tMs:now});
  const start = now - WINDOW_MS;
  while (points.length > 1 && points[1].tMs <= start) points.shift();
  if (points[0].tMs > start || now - lastPrediction < STEP_MS) return;
  lastPrediction = now;
  try {
    const window = describeWindow(points, start);
    if (!window) { resetWindow(); return; }
    const results = moving(window) ? model.classifySync(window.features) : [];
    const verdict = decision(window, results);
    $('prediction').textContent = display[verdict];
    score += gate.update(verdict);
    $('score').textContent = score;
  } catch (error) {
    stop('판정을 중지했어요. ' + error.message);
  }
}

const sensor = createMotionSensor(window, {onSample});
function controls() {
  $('sensor').disabled = !model || checking;
  $('sensor').textContent = checking ? '신호 확인 중…' : sensor.enabled ? '테스트 중지' : '센서 켜기';
}
function stop(message) {
  attempt++;
  sensor.stop();
  checking = false;
  resetWindow();
  $('signal').textContent = message;
  controls();
}
$('sensor').onclick = async () => {
  if (sensor.enabled) { stop('테스트를 멈췄어요.'); return; }
  const current = ++attempt;
  checking = true;
  controls();
  try {
    await sensor.enable();
    if (current === attempt) $('signal').textContent = '센서가 켜졌어요. 동작을 해보세요.';
  } catch (error) {
    if (current === attempt) $('signal').textContent = error.message;
  } finally {
    if (current === attempt) { checking = false; controls(); }
  }
};

async function selectModel(file) {
  stop('모델을 준비하고 있어요.');
  $('model').disabled = $('sensor').disabled = true;
  try {
    let json;
    if (file) json = JSON.parse(await file.text());
    else {
      const response = await fetch('./default-model.json');
      if (!response.ok) throw Error('기본 모델을 불러올 수 없어요.');
      json = await response.json();
    }
    const next = await restore(json);
    model?.dispose();
    model = next;
    score = 0;
    $('score').textContent = '0';
    $('model-status').textContent = file ? file.name : '기본 모델 · 4개 동작';
    $('signal').textContent = '센서 켜기를 눌러주세요.';
  } catch (error) {
    $('signal').textContent = error.message;
    if (!model) $('model-status').textContent = '모델을 열지 못했어요. 맥에서 저장한 파일을 선택해주세요.';
  } finally {
    $('model').disabled = false;
    $('model').value = '';
    controls();
  }
}
$('model').onchange = () => { if ($('model').files[0]) selectModel($('model').files[0]); };
document.addEventListener('visibilitychange', () => { if (document.hidden) stop('다시 시작하려면 센서 켜기를 눌러주세요.'); });
window.addEventListener('pagehide', () => stop('다시 시작하려면 센서 켜기를 눌러주세요.'));
setInterval(() => {
  if (sensor.enabled && points.length && performance.now() - points.at(-1).tMs > 500) {
    resetWindow();
    $('prediction').textContent = '센서 신호 대기 중';
  }
}, 500);
selectModel();
