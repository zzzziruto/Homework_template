import { labels, names, prepareDataset, decision, WINDOW_MS } from './windows.mjs';
import { network, fit, bundle, EPOCHS } from './model.mjs';
import { downloadRecording } from '../recorder/export.mjs';

const $ = id => document.getElementById(id);
const status = text => { $('status').textContent = text; };
const display = {...names, still:'정지', unsure:'불확실'};
let split, model, report;

async function readFile(file) {
  $('dataset').disabled = true;
  $('train').disabled = true;
  $('report').hidden = true;
  model?.dispose();
  model = split = report = null;
  $('counts').textContent = '';
  try {
    split = prepareDataset(JSON.parse(await file.text()));
    $('counts').textContent = '원본 기록 · 학습 ' + split.train.length + '개 / 검증 ' + split.validation.length + '개';
    $('train').disabled = false;
    status('학습을 시작할 수 있어요.');
  } catch (error) { status(error.message); }
  finally { $('dataset').disabled = false; }
}

$('dataset').onchange = () => {
  const file = $('dataset').files[0];
  if (file) readFile(file);
};

function cell(row, tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  row.append(el);
  return el;
}
function showReport() {
  const table = $('matrix');
  while (table.rows.length) table.deleteRow(0);
  const header = table.insertRow();
  cell(header, 'th', '실제 ↓');
  for (const label of labels) cell(header, 'th', names[label]);
  let total = 0, correct = 0, rejected = 0;
  for (const actual of labels) {
    const windows = report.filter(r => r.label === actual).flatMap(r => r.windows);
    const row = table.insertRow();
    cell(row, 'th', names[actual]).scope = 'row';
    for (const predicted of labels) {
      const count = windows.filter(w => w.best.label === predicted).length;
      cell(row, 'td', count).className = predicted === actual ? 'correct' : count ? 'missed' : '';
      if (predicted === actual) correct += count;
    }
    total += windows.length;
    rejected += windows.filter(w => !labels.includes(w.verdict)).length;
  }
  $('summary').textContent = '1순위 정확도 ' + (100 * correct / total).toFixed(1) + '% · ' + total + '구간 중 ' + correct + '구간 일치';
  $('accepted').textContent = '아이폰의 움직임·확신도 조건을 적용하면 검증 구간 중 ' + rejected + '개는 정지 또는 불확실로 보류돼요.';
  $('record').replaceChildren(...report.map((r, i) => new Option(names[r.label] + ' · 기록 ' + r.sequence, i)));
  selectRecord();
  $('report').hidden = false;
}
function selectRecord() {
  $('segment').max = report[Number($('record').value)].windows.length - 1;
  $('segment').value = 0;
  preview();
}
function preview() {
  const r = report[Number($('record').value)], w = r.windows[Number($('segment').value)];
  $('preview').textContent = (w.start / 1000).toFixed(1) + '–' + ((w.start + WINDOW_MS) / 1000).toFixed(1) +
    '초 · 실제 ' + names[r.label] + ' / 예측 ' + names[w.best.label] + ' ' +
    Math.round(w.best.confidence * 100) + '% / 아이폰 판정 ' + display[w.verdict];
}
$('record').onchange = selectRecord;
$('segment').oninput = preview;

$('train').onclick = async () => {
  $('dataset').disabled = $('train').disabled = true;
  $('report').hidden = true;
  status('학습을 준비하고 있어요…');
  try {
    model?.dispose();
    model = await network();
    await fit(model, split.train, epoch => status('학습 중 · ' + (epoch + 1) + ' / ' + EPOCHS));
    report = [];
    for (const r of split.validation.filter(r => r.windows.length)) {
      status('검증 기록 테스트 중 · ' + (report.length + 1) + ' / ' + split.validation.length);
      await new Promise(resolve => requestAnimationFrame(resolve));
      const windows = r.windows.map(w => {
        const results = model.classifySync(w.features);
        return {start:w.start, best:results[0], verdict:decision(w, results)};
      });
      report.push({...r, windows});
    }
    showReport();
    status('학습과 검증을 마쳤어요.');
  } catch (error) { status('학습을 완료하지 못했어요. ' + error.message); }
  finally { $('dataset').disabled = $('train').disabled = false; }
};
$('save').onclick = async () => {
  $('save').disabled = $('train').disabled = $('dataset').disabled = true;
  try {
    const data = await bundle(model);
    downloadRecording(new File([JSON.stringify(data)], 'DanceDance-motion-model.json', {type:'application/json'}));
    status('모델 JSON을 저장했어요.');
  } catch (error) { status('모델을 저장하지 못했어요. ' + error.message); }
  finally { $('save').disabled = $('train').disabled = $('dataset').disabled = false; }
};
