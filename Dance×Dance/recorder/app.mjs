import {createMotionSensor} from '../motion.mjs?v=20261129-transfer1';
import {RecordingSession,readAcceleration,ACTIONS} from './recording.mjs?v=20261129-recorder1';
import {RecordingStore} from './store.mjs?v=20261129-recorder1';
import {createRecordingFile,shareRecording,downloadRecording} from './export.mjs?v=20261129-recorder1';
const $=selector=>document.querySelector(selector),store=new RecordingStore();
let permissionAttempt=0,signalPaused=false;
let session=new RecordingSession(),ready=false,checking=false,loading=true,saving=0,exporting=false,lastReading=-Infinity,lastDraw=-Infinity;
const selected=()=>document.querySelector('input[name="action"]:checked')?.value;
const message=(id,text)=>{$(id).textContent=text;};
function controls(){
 const active=!!session.active,fresh=ready&&performance.now()-lastReading<2500;
 $('#enable-sensor').disabled=loading||checking||active||exporting;
 $('#enable-sensor').textContent=checking?'센서 신호 확인 중…':ready?'센서 다시 확인':'센서 켜기';
 $('#actions').disabled=loading||!ready||active||exporting;
 $('#start-recording').disabled=loading||!fresh||!selected()||active||exporting;
 $('#stop-recording').disabled=!active;
 $('#export-recordings').disabled=loading||active||exporting||saving>0||session.samples.length===0;
 document.body.classList.toggle('recording',active);
}
function readout(){
 message('#record-action',session.active?.action||ACTIONS.find(a=>a.id===selected())?.name||'동작을 선택해주세요');
 message('#record-time',(session.duration()/1000).toFixed(1)+'초');
 message('#record-points',(session.active?.points.length||0)+'개 센서값');
}
function samples(){
 message('#sample-count',session.samples.length+'개');$('#empty-recordings').hidden=!!session.samples.length;
 const rows=session.samples.map(sample=>{
  const row=document.createElement('li'),description=document.createElement('div'),title=document.createElement('strong'),date=document.createElement('small'),stats=document.createElement('span');
  title.textContent=`${sample.sequence}. ${sample.action}`;date.textContent=new Date(sample.startedAt).toLocaleString('ko-KR');stats.textContent=`${(sample.durationMs/1000).toFixed(1)}초 · ${sample.points.length}개`;
  if(sample.endReason!=='manual')date.textContent+=' · 자동 종료';description.append(title,date);row.append(description,stats);return row;
 });$('#sample-list').replaceChildren(...rows);
}
function storageStatus(){message('#storage-status',store.persistent?'완료한 기록은 이 기기에 보관돼요.':'현재 페이지에 임시 보관 중이에요. 닫기 전에 JSON으로 내보내주세요.');}
async function stopRecording(reason='manual'){
 if(!session.active)return;
 const sample=session.stop(reason);readout();samples();controls();
 if(!sample){message('#record-status','기록 중 들어온 센서값이 없어 샘플을 저장하지 않았어요. 다시 기록해주세요.');return;}
 message('#record-status',reason==='manual'?`${sample.action} 샘플을 기록했어요. 다른 동작을 선택하거나 다시 시작해주세요.`:'화면 전환 또는 센서 중단으로 샘플을 자동 종료했어요.');
 saving++;controls();const saved=await store.save(sample);saving--;storageStatus();controls();
 if(!saved)message('#record-status','샘플은 기록됐지만 기기에 보관하지 못했어요. 페이지를 닫기 전에 내보내주세요.');
}
const sensor=createMotionSensor(window,{onSample(event){
 const value=readAcceleration(event);if(!value)return;const now=performance.now();lastReading=now;session.add(event);
 if(now-lastDraw>=100){lastDraw=now;for(const key of ['x','y','z'])message('#axis-'+key,value[key].toFixed(2));message('#sensor-source',value.source==='acceleration'?'m/s² · 중력 제외 가속도':'m/s² · 중력 포함 가속도');}
 },onStatus(status){if(status==='off')ready=false;}});
$('#enable-sensor').addEventListener('click',async()=>{
 if(checking||session.active)return;const attempt=++permissionAttempt;if(sensor.enabled)sensor.stop();checking=true;ready=false;message('#sensor-status','접근을 허용한 뒤 휴대폰을 가볍게 움직여주세요.');controls();
 try{
  // enable() requests iOS permission synchronously, inside this original tap.
  await sensor.enable();if(attempt!==permissionAttempt)return;ready=true;message('#sensor-status','센서가 켜졌어요. 기록할 동작을 선택해주세요.');
 }catch(error){if(attempt===permissionAttempt)message('#sensor-status',error.message);}finally{if(attempt===permissionAttempt){checking=false;controls();}}
});
$('#actions').addEventListener('change',()=>{readout();controls();message('#record-status','준비되면 기록 시작을 눌러주세요.');});
$('#start-recording').addEventListener('click',()=>{
 if(!ready||performance.now()-lastReading>=2500){message('#record-status','센서 신호를 다시 확인해주세요.');return;}
 try{session.start(selected());signalPaused=false;readout();controls();message('#record-status','기록 중이에요. 동작을 마치면 기록 종료를 눌러주세요.');}catch(error){message('#record-status',error.message);}
});
$('#stop-recording').addEventListener('click',()=>stopRecording());
$('#export-recordings').addEventListener('click',async()=>{
 if(exporting||saving||session.active)return;
 try{
  const file=createRecordingFile(session.exportData());exporting=true;controls();
  // No await between the export tap and navigator.share(): retain activation.
  const result=await shareRecording(file,{download:downloadRecording});
  message('#export-status',result==='shared'?'공유 메뉴로 JSON 파일을 전달했어요. 기록은 그대로 보관돼요.':result==='cancelled'?'공유를 취소했어요. 기록은 그대로 남아 있어요.':'JSON 파일 다운로드를 요청했어요. Safari의 다운로드 목록을 확인해주세요.');
 }catch(error){message('#export-status','파일을 내보내지 못했어요. 다시 눌러주세요. '+error.message);}finally{exporting=false;controls();}
});
function pause(){permissionAttempt++;if(session.active)stopRecording('page-hidden');sensor.stop();ready=false;checking=false;message('#sensor-status','기록을 계속하려면 센서 켜기를 눌러주세요.');controls();}
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});window.addEventListener('pagehide',pause);
setInterval(()=>{
 if(session.active){
  const paused=performance.now()-lastReading>3000;
  if(paused!==signalPaused){signalPaused=paused;message('#record-status',paused?'센서 신호를 기다리는 중이에요. 기록 종료 버튼으로 샘플을 마칠 수 있어요.':'기록 중이에요. 동작을 마치면 기록 종료를 눌러주세요.');}
  readout();
 }controls();
},100);
controls();
store.load().then(records=>{session=new RecordingSession({samples:records});loading=false;storageStatus();samples();readout();controls();});
