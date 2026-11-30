import {OpeningDeck} from './opening-deck.mjs';
import {MissionMotion} from './mission-motion.mjs';
import {loadGameModel} from './game-model.mjs';
import {MoveSender,MoveDisplay} from './moves.mjs?v=20261129-moves1';
import {CountdownDisplay} from './countdown.mjs?v=20261129-countdown1';
import { PartyClient } from './party-client.mjs?v=20261130-opening1';
import { createMotionSensor, MovementPulse } from './motion.mjs?v=20261130-motion-color1';
import { readAcceleration } from './recorder/recording.mjs?v=motion4';
import { COLORS } from './session.mjs?v=20261130-opening1';
import {DJMixer} from './audio/dj-mixer.mjs?v=20261130-opening1';
import {scratchVelocity} from './audio/scratch-core.mjs?v=20261129-transfer1';
import {rotationDelta,rotatedGain} from './audio/knob-rotation.mjs?v=20261129-transfer1';
import {formatTrackProgress} from './audio/playback-display.mjs?v=20261129-transfer1';
import {DJAudio} from './audio/audio-engine.mjs?v=20261130-opening1';
import {ControllerPlaylist} from './controller-playlist.mjs?v=20261130-opening1';
import {TrackFiles} from './track-files.mjs?v=20261129-transfer1';
import {TrackTransfer} from './track-transfer.mjs?v=20261130-opening1';
import {TrackSettings} from './track-settings.mjs?v=20261130-opening1';
import {icon} from './ui-icons.mjs?v=20261129-transfer1';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const APP_VERSION = '20261130-opening1';
const movementPulse = new MovementPulse();
let movementStep = 0;
const countdownDisplay=new CountdownDisplay();
const moveDisplay=new MoveDisplay({waiting:$('#move-waiting'),images:$$('[data-move]')});
const moveSender=new MoveSender({request:body=>{opening.endGuide();return client.request('move',body);},onError:error=>notify(error.message)});
const DEVICE_KEY = 'dance-together-v3-device';
function isMobileDevice(nav,coarse){
  const ua=nav.userAgent||'';
  return /Android|iPhone|iPad|iPod/i.test(ua)
    || (/Mac/i.test(nav.platform||'') && nav.maxTouchPoints>1)
    || (nav.maxTouchPoints>0 && coarse);
}
const IS_MOBILE=isMobileDevice(navigator,matchMedia('(pointer: coarse)').matches);
const controllerPlaylist=new ControllerPlaylist({storage:localStorage,mobile:IS_MOBILE});
const initialPlaylist=controllerPlaylist.initialTracks;
let device = localStorage.getItem(DEVICE_KEY);
if (!device) {
  device = Array.from(crypto.getRandomValues(new Uint8Array(18)), b => b.toString(16).padStart(2,'0')).join('');
  localStorage.setItem(DEVICE_KEY,device);
}
let state=null, online=false, joined=false, closed=false, pending={}, inFlight={}, sending=false, sendTimer;
let motionEnabled=false, motionAttempt=0, enabling=false, readyPending=false;
let mission=null, modelLoading=false, motionError='', targetKey='', sessionKey='';
let timerRound='', endsAt=0;
let wheelDrag=null, sliderDrag=null, angles={L:0,R:0}, lastServerAngles={L:null,R:null};
let retryPending=false, messageTimer, connectionTimer, visibleScreen='';
const sides=['L','R'],eqDrags=new Map();
const fileStore=new TrackFiles(),prefetched=new Map(),fileProgress=new Map(),playbackMessages=[null,null];let transfer=null;
const audioElements=sides.map(side=>$('#audio-'+side));
const engine=new DJAudio(audioElements,{async readTrack(track,signal){
 if(track.src){const response=await fetch(track.src,{signal});if(!response.ok)throw new Error('음원을 불러오지 못했어요.');return response.arrayBuffer();}
 const bytes=await fileStore.get(track.id)||await transfer?.get(track);
 if(!bytes)throw new Error('음원을 추가한 기기의 페이지를 열어주세요.');
 if(signal.aborted)throw new Error('오디오 연결이 종료됐어요.');return bytes;
}});
const mixer=new DJMixer(audioElements,{engine,canPlay:canControl,onEnded(i){if(canControl())queue({['playing'+sides[i]]:false},true);}});
const opening=new OpeningDeck({mixer,storage:localStorage,playButton:$('[data-play="L"]'),wheel:$('[data-wheel="L"]'),onError:error=>notify(error.message)});
function trackProgress(id,value,direction,stage){
 fileProgress.set(id,{value,direction,stage});trackSettings?.progress(id,value,direction);renderTransferStatus();
}
function renderTransferStatus(){
 const status=$('#audio-status');
 if(!IS_MOBILE||state?.role!=='dj'||state?.phase!=='playing'){status.classList.add('hidden');return;}
 const pending=(state.playlist||[]).filter(t=>!t.src).map(t=>({track:t,progress:fileProgress.get(t.id)}));
 const failed=pending.find(p=>p.progress?.value===null),receiving=pending.find(p=>p.progress&&p.progress.value!==null&&p.progress.value<1&&p.progress.direction!=='send');
 const current=receiving||failed,message=playbackMessages.find(Boolean);
 status.classList.toggle('hidden',!current&&!message);
 if(message&&!receiving)status.textContent=message;
 else if(current){
  const stage=current.progress?.stage,percent=current.progress?.value;
  status.textContent=stage==='missing'?'음원을 추가한 컴퓨터의 이 페이지를 열어주세요. 컴퓨터에 음원 파일이 남아 있는지도 확인해주세요.':stage==='waiting'?`컴퓨터의 음원 전송을 기다리는 중 · ${current.track.title}`:stage==='connecting'?`컴퓨터와 음원 전달을 준비하는 중 · ${current.track.title}`:receiving?`컴퓨터에서 음원 받는 중 · ${current.track.title} ${percent>0&&percent<.01?'1% 미만':Math.round(percent*100)+'%'}`:'음원을 받으려면 컴퓨터의 이 페이지를 열어주세요.';
 }
}
function prefetchTracks(){
 if(!transfer||closed)return;
 for(const track of state?.playlist||[])if(!track.src){
  const previous=prefetched.get(track.id);if(previous&&(previous.busy||Date.now()<previous.retryAt))continue;
  const task={busy:true,retryAt:Infinity};prefetched.set(track.id,task);
  transfer.get(track).then(()=>{
   if(prefetched.get(track.id)!==task)return;
   task.available=true;
   publishAvailableTracks();trackProgress(track.id,1);
  }).catch(error=>{
   task.retryAt=Date.now()+5000;
   if(!closed&&state?.playlist.some(t=>t.id===track.id)){trackProgress(track.id,null);if(state?.role==='dj')notify(error.message);}
  }).finally(()=>{task.busy=false;});
 }
}
function publishAvailableTracks(){
 if(IS_MOBILE)client.setAvailableTracks([...prefetched].filter(([,task])=>task.available).map(([id])=>id));
}
async function restoreControllerTracks(){
 if(IS_MOBILE||closed||!online||!joined||!state)return;
 try{
  const restored=await controllerPlaylist.restore(state,(tracks,baseVersion)=>client.request('playlist',{tracks,baseVersion}));
  if(restored&&!closed)accept(restored);
 }catch(error){if(!closed)notify(error.message);}
 finally{trackSettings?.refresh();}
}
function clearDJGestures(){playbackMessages.fill(null);wheelDrag=null;sliderDrag=null;eqDrags.clear();$$('.dragging').forEach(el=>el.classList.remove('dragging'));}

function notify(message) {
  if(closed)return;
  $('#toast').textContent=message; $('#toast').classList.remove('hidden');
  clearTimeout(messageTimer);messageTimer=setTimeout(()=>$('#toast').classList.add('hidden'),4000);
}
function showReconnect(show){$$('.reconnect').forEach(el=>el.classList.toggle('hidden',!show));}
function renderMission(next){
  document.documentElement.style.setProperty('--beat',next.color);
  for(const id of ['#dancer-number','#dj-number']){
    const number=$(id),text=next.goal===null?'':String(next.remaining);
    if(number.textContent!==text)number.textContent=text;
    number.setAttribute('aria-label',`남은 동작 ${next.remaining}회`);
  }
  if(next.phase==='playing'&&next.deadline!==null){
    const key=next.epoch+':'+next.round;
    const end=performance.now()+Math.min(90000,Math.max(0,(next.deadline-next.serverTime)*1000));
    endsAt=timerRound===key?Math.min(endsAt,end):end;timerRound=key;
  }else{timerRound='';endsAt=Infinity;if(next.phase==='playing')$('#mission-time').textContent='1:30';}
  drawTime();
}
function accept(next) {
  if(closed)return;
  if(state && next.epoch===state.epoch && next.revision<state.revision)return;
  const newRound=state && state.round!==next.round;
  const removed=(state?.playlist||[]).filter(track=>!track.src&&!next.playlist.some(t=>t.id===track.id));
  if(state&&(state.phase!==next.phase||state.role!==next.role||state.epoch!==next.epoch||newRound))clearDJGestures();
  countdownDisplay.sync(next);
  if(state?.phase==='playing'&&next.role==='dj'&&online&&state.epoch===next.epoch&&!newRound&&state.remaining===next.remaining+1){
    const number=$('#dj-number');
    number.getAnimations().forEach(animation=>animation.cancel());
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)number.animate([{transform:'scale(1)'},{transform:'scale(1.23)',offset:.35},{transform:'scale(1)'}],{duration:320});
  }
  state=next;
  moveSender.update(next,IS_MOBILE&&online&&!document.hidden);moveDisplay.show(next.dancerMove?.kind);
  // Mission progress must render even if an unrelated track/audio UI fails.
  renderMission(next);
  syncDancer();
  mixer.updateSession(next,IS_MOBILE&&online&&!document.hidden);
  mixer.setPlaylist(next.playlist);
  for(const track of removed){transfer?.drop(track.id);prefetched.delete(track.id);fileProgress.delete(track.id);if(!controllerPlaylist.pending?.some(t=>t.id===track.id))fileStore.remove(track.id).catch(()=>{});}
  if(removed.length)publishAvailableTracks();
  trackSettings?.sync(next.playlist,next.playlistVersion);controllerPlaylist.observe(next.playlist);
  prefetchTracks();
  render();renderTransferStatus();restoreControllerTracks();
}
function screen(id) {
  if(visibleScreen===id)return;
  if(visibleScreen==='result')clearConfetti();
  $$('.screen').forEach(el=>el.classList.toggle('hidden',el.id!==id));
  $('.topbar').classList.toggle('hidden',id==='result');
  document.body.classList.toggle('is-dancer',id==='dancer');
  visibleScreen=id;
}
function renderResult(){
  const result=$('#result'),entering=visibleScreen!=='result'||result.dataset.outcome!==state.result;
  if(visibleScreen!=='result'){
    const previous=$('.screen:not(.hidden)');
    let background=getComputedStyle(previous||document.body).backgroundColor;
    if(background==='rgba(0, 0, 0, 0)')background=getComputedStyle(document.body).backgroundColor;
    result.style.setProperty('--result-bg',background);
    result.classList.toggle('on-black',background==='rgb(0, 0, 0)');
  }
  result.dataset.role=state.role;
  result.dataset.outcome=state.result;
  $('#retry-round').disabled=retryPending||!online||state.online<2;
  screen('result');
  if(entering){
    $$('dialog[open]').forEach(el=>el.close());
    $('#toast').classList.add('hidden');
    $('#result-title').focus({preventScroll:true});
    if(state.result==='success')confetti();else clearConfetti();
  }
}
function render() {
  if(!state)return;
  if(!IS_MOBILE){
    screen('monitor');
    $('#mobile-count').textContent=`${state.online} / 2`;
    const labels={waiting:'모바일 기기를 기다리는 중',countdown:'3초 뒤 역할 배정',role:'두 모바일 기기에 역할 배정 중',preparing:'댄서의 모델과 센서 준비 중',playing:'DJ와 DANCER가 플레이 중',complete:state.result==='timeout'?'시간 종료':'둘이 함께 목표 달성!'};
    $('#mobile-phase').textContent=labels[state.phase]||'';
    $('#connection').textContent=online?'연결됨':'다시 연결하는 중…';
    return;
  }
  const phase=state.phase;
  $('#waiting-poses').classList.toggle('hidden',phase!=='waiting');
  $('#connection').textContent=online?(state.online===2?'둘이 연결됨':phase==='complete'?'친구가 나갔어요.':'친구를 기다리는 중'):'다시 연결하는 중…';
  if(phase==='waiting'||phase==='countdown'){
    screen('waiting');$('#waiting').classList.toggle('counting',phase==='countdown');
    $('#waiting-note').textContent=phase==='countdown'?'잠시 후 역할이 정해져요.':'친구와 연결하는 중...';
    $('#waiting-description').textContent=phase==='countdown'?'':'두 기기가 접속하면 시작돼요';
    countdown();
  }else if(phase==='role'){
    screen('role');$('#role-title').textContent=state.role==='dancer'?'DANCER!':'DJ!';
  }else if(phase==='preparing'||(phase==='playing'&&state.role==='dancer'&&(!mission||!motionEnabled))){
    screen('prepare');
    const dancer=state.role==='dancer',button=$('#enable-motion');
    $('#prepare-title').textContent=dancer?'댄서 준비':'댄서를 기다리는 중';
    $('#motion-message').textContent=dancer?(motionError||(modelLoading?'동작 모델을 불러오는 중…':enabling?'움직임 접근을 허용해주세요.':motionEnabled?'두 기기의 연결을 확인하는 중…':'센서를 켜고 DJ의 첫 동작을 기다려요.')):'댄서의 모델과 센서가 준비되면 시작해요.';
    button.classList.toggle('hidden',!dancer);
    button.disabled=modelLoading||enabling||!online||readyPending;
    button.textContent=!mission&&motionError?'모델 다시 불러오기':motionEnabled?'연결 다시 확인':'센서 켜기';
  }else if(phase==='complete'){
    renderResult();
  }else{
    screen(state.role==='dancer'?'dancer':'dj');
    if(state.role==='dj')renderControls();
  }
}
function countdown(){if(state?.phase==='countdown')$('#waiting-title').textContent=countdownDisplay.seconds();else if(state?.phase==='waiting')$('#waiting-title').textContent='DANCE×DANCE';}
function drawTime(){
  if(!timerRound)return;
  const seconds=Math.max(0,Math.ceil((endsAt-performance.now())/1000));
  const text=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  if($('#mission-time').textContent!==text)$('#mission-time').textContent=text;
}
const countdownTimer=setInterval(()=>{countdown();drawTime();},80);
function renderControls(){
  if(!state)return;
  const c={...state.controls,...inFlight,...pending};
  for(const side of sides)c['track'+side]=state.playlist[c['pad'+side]]?.id??null;
  mixer.apply(c);
  if(state.phase==='playing'&&state.role==='dj')opening.sync(state,c);
  $$('[data-slider]').forEach(el=>{
    if(sliderDrag?.el===el)return;
    const value=c[el.dataset.slider];
    el.querySelector('.handle').style.top=`${(1-value)*(el.dataset.slider.startsWith('tempo')?76:85)}%`;
    el.setAttribute('aria-valuenow',Math.round(value*100));
  });
  $$('[data-pad]').forEach(el=>{
    const [side,n]=el.dataset.pad;
    const track=state.playlist[+n];el.disabled=!track||!canControl();el.classList.toggle('empty',!track);el.title=track?.title||'빈 패드';
    el.setAttribute('aria-label',`${side==='L'?'왼쪽':'오른쪽'} 패드 ${+n+1} · ${track?.title||'빈 패드'}`);
    el.classList.toggle('selected',c['pad'+side]===+n);
    el.classList.toggle('pressed',c['pressed'+side]===+n);
    el.setAttribute('aria-pressed',c['pad'+side]===+n);
  });
  $$('[data-play]').forEach(el=>{
    const playing=c['playing'+el.dataset.play]&&!el.classList.contains('guide-play');el.setAttribute('aria-pressed',playing);
    el.disabled=!mixer.settings[sides.indexOf(el.dataset.play)].track||state.phase!=='playing';
    el.setAttribute('aria-label',`${el.dataset.play==='L'?'왼쪽':'오른쪽'} 데크 ${playing?'일시 정지':'재생'}`);
  });
  $$('[data-eq]').forEach(el=>{
    const gain=c[el.dataset.eq]??0;
    el.style.setProperty('--eq-angle',gain/12*135+'deg');
    el.setAttribute('aria-valuenow',gain);el.setAttribute('aria-valuetext',`${gain>0?'+':''}${gain} dB`);
  });
  sides.forEach((side,i)=>{
    const bpm=mixer.settings[i].formattedBpm,el=$('#bpm-'+side);
    const [whole,fraction]=bpm.split('.');el.innerHTML=`<strong>${whole}${fraction?`<small>.${fraction}</small>`:''}</strong>`;el.setAttribute('aria-label',`${side==='L'?'왼쪽':'오른쪽'} 데크 ${bpm} BPM`);
    const label=$('.track-label-'+(side==='L'?'left':'right')),track=mixer.settings[i].track;
    label.querySelector('span').textContent=track?.artist||'';label.querySelector('strong').textContent=track?.title||'곡을 추가해주세요.';
    const tempo=$(`[data-slider="tempo${side}"]`);
    tempo.setAttribute('aria-valuetext',`${bpm} BPM · ${mixer.settings[i].tempo.toFixed(2)}배`);
  });
  for(const side of ['L','R']){
    const value=c['angle'+side];
    if(value!==lastServerAngles[side] && wheelDrag?.side!==side)angles[side]=value;
    lastServerAngles[side]=value;
  }
}
const client=new PartyClient({device,mobile:IS_MOBILE,visible:!document.hidden,playlist:initialPlaylist,
  onState(next){if(!closed)accept(next);},
  onStatus(status){
    if(closed)return;
    online=status==='online';moveSender.update(state,IS_MOBILE&&online&&!document.hidden);
    trackSettings?.refresh();
    mixer.updateSession(state,IS_MOBILE&&online&&!document.hidden);if(!online)clearDJGestures();
    $('#connection').textContent=online?'연결됨':status==='connecting'?'연결하는 중…':status==='error'?'연결을 확인해주세요.':'다시 연결하는 중…';
    showReconnect(!online&&status!=='connecting');
    if(state&&!closed){syncDancer();render();}
  },
  onFull(){
    stopMotion();mixer.halt();clearDJGestures();
    joined=false;closed=true;$('#waiting-poses').classList.add('hidden');$('#waiting').classList.remove('counting');screen('waiting');$('#waiting-note').textContent='두 사람이 이미 접속 중이에요.';
    transfer?.destroy();
    $('#waiting-title').textContent='DANCE×DANCE';$('#waiting-description').textContent='기존 기기에서 나간 뒤 다시 연결해주세요.';
    $('#reconnect').classList.remove('hidden');
  }
});
const trackSettings=IS_MOBILE?null:new TrackSettings({dialog:$('#settings'),store:fileStore,canEdit:()=>controllerPlaylist.canEdit(online,closed),
 onSave:(tracks,baseVersion)=>act('playlist',{tracks,baseVersion}),onError:notify});
trackSettings?.sync(initialPlaylist);
async function connect(){
  closed=false;showReconnect(false);
  $('#waiting-poses').classList.toggle('hidden',!IS_MOBILE);
  clearTimeout(connectionTimer);connectionTimer=setTimeout(()=>{
    if(!joined&&!closed){$('#waiting-note').textContent='연결이 조금 늦어지고 있어요.';$('#waiting-description').textContent='인터넷 연결을 확인한 뒤 다시 연결해주세요.';$('#reconnect').classList.remove('hidden');}
  },15000);
  try{await client.connect();if(!closed){joined=true;if(!transfer)transfer=new TrackTransfer({party:client.party,store:fileStore,stream:()=>client.stream,onProgress:trackProgress});prefetchTracks();restoreControllerTracks();}}
  catch(error){if(closed)return;joined=false;$('#waiting-poses').classList.add('hidden');$('#waiting-note').textContent='연결을 확인해주세요.';$('#waiting-description').textContent=error.message;if(!IS_MOBILE)$('#mobile-phase').textContent=error.message;showReconnect(true);notify(error.message);}
  finally{clearTimeout(connectionTimer);}
}
document.addEventListener('visibilitychange',()=>{if(!closed){
  if(document.hidden)opening.save();
  mixer.updateSession(state,IS_MOBILE&&online&&!document.hidden);
  if(document.hidden){stopMotion();clearDJGestures();if(canControl())queue({playingR:false},true);}
  moveSender.update(state,IS_MOBILE&&online&&!document.hidden);client.setVisibility(!document.hidden);syncDancer();if(state)render();
}});
window.addEventListener('pagehide',()=>{opening.save();stopMotion();mixer.halt();mixer.engine.context?.suspend().catch(()=>{});});
$$('.reconnect').forEach(el=>el.addEventListener('click',()=>{if(closed||!online)location.reload();else connect();}));
async function act(name,body={}){const next=await client.request(name,body);if(!closed)accept(next);return next;}
function canControl(){return !closed&&IS_MOBILE&&online&&state?.phase==='playing'&&state.role==='dj';}
function queue(patch,immediate=false){
  if(!canControl())return;
  Object.assign(pending,patch);renderControls();
  clearTimeout(sendTimer);sendTimer=setTimeout(flush,immediate?0:35);
}
async function flush(){
  if(closed||sending||!Object.keys(pending).length)return;
  sending=true;const patch=pending;pending={};inFlight=patch;
  try{accept(await client.request('controls',{patch,playlistVersion:state?.playlistVersion}));}
  catch(error){notify(error.message);}
  finally{sending=false;inFlight={};renderControls();if(Object.keys(pending).length)flush();}
}

// Native pointer events are shared by mouse, touch and pen.
function polar(event,el){const r=el.getBoundingClientRect();return Math.atan2(event.clientY-r.top-r.height/2,event.clientX-r.left-r.width/2)*180/Math.PI;}
$$('[data-wheel]').forEach(el=>{
  const side=el.dataset.wheel;
  el.addEventListener('pointerdown',event=>{
    if(!canControl()||wheelDrag)return;
    const i=sides.indexOf(side);
    const ready=mixer.deckReady(i),gesture=ready?mixer.startScratch(i):null;if(ready&&!gesture)return;
    if(!ready)mixer.prepareDeck(i).catch(error=>notify(error.message));
    event.preventDefault();el.focus({preventScroll:true});el.setPointerCapture(event.pointerId);
    wheelDrag={side,pointer:event.pointerId,angle:polar(event,el),time:performance.now(),gesture};el.classList.add('dragging');
  });
  el.addEventListener('pointermove',event=>{
    if(wheelDrag?.side!==side||wheelDrag.pointer!==event.pointerId)return;
    const next=polar(event,el);let delta=next-wheelDrag.angle;
    if(delta>180)delta-=360;if(delta< -180)delta+=360;
    const now=performance.now();mixer.moveScratch(sides.indexOf(side),wheelDrag.gesture,scratchVelocity(delta,(now-wheelDrag.time)/1000));
    if(Math.abs(delta)>.05)moveSender.signal('scratch');
    angles[side]+=delta;wheelDrag.angle=next;wheelDrag.time=now;queue({['angle'+side]:angles[side]});
  });
  const release=event=>{
    if(wheelDrag?.side!==side||event.pointerId!==wheelDrag.pointer)return;
    const gesture=wheelDrag.gesture;wheelDrag=null;el.classList.remove('dragging');queue({['angle'+side]:angles[side]},true);
    mixer.endScratch(sides.indexOf(side),gesture).catch(error=>{if(canControl()){mixer.pause(sides.indexOf(side));queue({['playing'+side]:false},true);notify(error.message);}});
  };
  for(const name of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(name,release);
  el.addEventListener('keydown',event=>{
    if(!canControl()||!['ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();const i=sides.indexOf(side),ready=mixer.deckReady(i),gesture=ready?mixer.startScratch(i):null;if(ready&&!gesture)return;
    if(!ready)mixer.prepareDeck(i).catch(error=>notify(error.message));moveSender.signal('scratch');
    mixer.moveScratch(i,gesture,event.key==='ArrowLeft'?-1.5:1.5);
    angles[side]+=event.key==='ArrowLeft'?-15:15;queue({['angle'+side]:angles[side]},true);
    setTimeout(()=>mixer.endScratch(i,gesture).catch(error=>notify(error.message)),120);
  });
});
$$('[data-slider]').forEach(el=>{
  const key=el.dataset.slider;
  function move(event){
    const r=el.getBoundingClientRect(),knob=key.startsWith('tempo')?.24:.15;
    const value=Math.max(0,Math.min(1,1-(event.clientY-r.top-r.height*knob/2)/(r.height*(1-knob))));
    el.querySelector('.handle').style.top=`${(1-value)*(key.startsWith('tempo')?76:85)}%`;
    const next=key.startsWith('tempo')&&Math.abs(value-.5)<.025?.5:value,previous=pending[key]??inFlight[key]??state.controls[key];
    if(Math.abs(next-previous)>.0001)moveSender.signal(key.startsWith('tempo')?'tempo':'volume');
    el.setAttribute('aria-valuenow',Math.round(value*100));queue({[key]:next});
  }
  el.addEventListener('pointerdown',event=>{
    if(!canControl()||sliderDrag)return;
    event.preventDefault();el.focus({preventScroll:true});el.setPointerCapture(event.pointerId);sliderDrag={el,pointer:event.pointerId};
    move(event);
  });
  el.addEventListener('pointermove',event=>{if(sliderDrag?.el===el&&sliderDrag.pointer===event.pointerId)move(event);});
  const release=event=>{
    if(sliderDrag?.el!==el||sliderDrag.pointer!==event.pointerId)return;
    sliderDrag=null;
    flush();
  };
  for(const name of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(name,release);
  el.addEventListener('keydown',event=>{
    if(!canControl()||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();let value=pending[key]??inFlight[key]??state.controls[key];
    const previous=value;value=event.key==='Home'?0:event.key==='End'?1:Math.max(0,Math.min(1,value+(['ArrowUp','ArrowRight'].includes(event.key)?.03:-.03)));
    if(value!==previous)moveSender.signal(key.startsWith('tempo')?'tempo':'volume');
    queue({[key]:value},true);
  });
});
$$('[data-pad]').forEach(el=>{
  const [side,index]=el.dataset.pad;
  const down=()=>{
    if(!canControl())return;const track=state.playlist[+index];if(!track)return;
    const current=(pending['pad'+side]??inFlight['pad'+side]??state.controls['pad'+side]);
    const patch={['pad'+side]:+index,['pressed'+side]:+index};
    if(state.playlist[current]?.id!==track.id){if(side==='L')opening.rewind();Object.assign(patch,{['playing'+side]:false,['tempo'+side]:.5,['angle'+side]:0});angles[side]=0;}
    queue(patch,true);
  };
  const up=()=>queue({['pressed'+side]:null},true);
  el.addEventListener('pointerdown',event=>{if(!canControl())return;event.preventDefault();el.setPointerCapture(event.pointerId);down();});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(name,up);
  el.addEventListener('keydown',event=>{if([' ','Enter'].includes(event.key)&&!event.repeat){event.preventDefault();down();}});
  el.addEventListener('keyup',event=>{if([' ','Enter'].includes(event.key))up();});
});
$$('[data-play]').forEach(el=>el.addEventListener('click',()=>{
  if(!canControl())return;const side=el.dataset.play,key='playing'+side;
  if(side==='L'&&opening.retry(state))return;
  const i=sides.indexOf(side),playing=!(pending[key]??inFlight[key]??state.controls[key]);
  if(i===0&&!playing)opening.save();
  queue({[key]:playing,['angle'+side]:angles[side]},true);
  if(i===0)return; // renderControls starts or pauses the left deck synchronously.
  playbackMessages[i]=playing?'음원을 준비하는 중…':null;renderTransferStatus();
  if(playing)mixer.play(i).then(()=>{playbackMessages[i]=null;renderTransferStatus();}).catch(error=>{if(canControl()){mixer.pause(i);queue({[key]:false},true);playbackMessages[i]=error.message;renderTransferStatus();notify(error.message);}});
  else mixer.pause(i);
}));
$$('[data-cue]').forEach(el=>el.addEventListener('click',()=>{
  if(!canControl())return;const side=el.dataset.cue;
  mixer.cue(sides.indexOf(side));if(side==='L')opening.rewind();if(wheelDrag?.side===side)wheelDrag=null;angles[side]=0;
  $(`[data-wheel="${side}"]`).classList.remove('dragging');queue({['playing'+side]:false,['angle'+side]:0},true);
}));
$$('[data-eq]').forEach(el=>{
  const key=el.dataset.eq;let lastTap=-Infinity;
  function reset(){
    if((pending[key]??inFlight[key]??state.controls[key])!==0)moveSender.signal('eq');
    queue({[key]:0},true);
  }
  el.addEventListener('pointerdown',event=>{
    if(!canControl()||eqDrags.has(el))return;
    event.preventDefault();el.focus({preventScroll:true});el.setPointerCapture(event.pointerId);
    const r=el.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2,dead=r.width*.18;
    const now=performance.now();if(now-lastTap<300){lastTap=-Infinity;reset();return;}
    lastTap=now;
    eqDrags.set(el,{pointer:event.pointerId,cx,cy,dead,last:Math.hypot(event.clientX-cx,event.clientY-cy)<dead?null:Math.atan2(event.clientY-cy,event.clientX-cx),value:pending[key]??inFlight[key]??state.controls[key]??0});
    el.classList.add('dragging');
  });
  function move(event){
    const drag=eqDrags.get(el);if(!drag||drag.pointer!==event.pointerId)return;
    if(Math.hypot(event.clientX-drag.cx,event.clientY-drag.cy)<drag.dead){drag.last=null;return;}
    const angle=Math.atan2(event.clientY-drag.cy,event.clientX-drag.cx);
    if(drag.last!==null){const delta=rotationDelta(drag.last,angle);if(Math.abs(delta)>.01)lastTap=-Infinity;if(Math.abs(delta)>.001)moveSender.signal('eq');drag.value=rotatedGain(drag.value,delta);queue({[key]:Math.round(drag.value*10)/10});}
    drag.last=angle;
  }
  el.addEventListener('pointermove',move);el.addEventListener('pointerup',move);
  for(const name of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(name,event=>{if(eqDrags.get(el)?.pointer===event.pointerId){eqDrags.delete(el);el.classList.remove('dragging');flush();}});
  el.addEventListener('keydown',event=>{
    if(!canControl()||!['ArrowUp','ArrowRight','ArrowDown','ArrowLeft','Home','End','Enter'].includes(event.key))return;
    event.preventDefault();const value=pending[key]??inFlight[key]??state.controls[key]??0;
    const next=event.key==='Enter'?0:event.key==='Home'?-12:event.key==='End'?12:Math.max(-12,Math.min(12,value+(['ArrowUp','ArrowRight'].includes(event.key)?1:-1)));
    if(event.key!=='Enter'&&next!==value)moveSender.signal('eq');queue({[key]:next},true);
  });
});
let lastFrame=performance.now(),wheelFrame=0;
function animateWheels(now){
  if(closed)return;
  if(!mixer.elements[0].paused&&now-opening.lastSave>=750)opening.save();
  const dt=Math.min(.05,(now-lastFrame)/1000);lastFrame=now;
  for(const side of ['L','R']){
    const i=sides.indexOf(side),audio=mixer.elements[i];
    if(state?.phase==='playing'&&mixer.ready&&mixer.desired[i]&&!audio.paused&&!audio.ended&&wheelDrag?.side!==side)angles[side]+=dt*120*audio.playbackRate;
    const el=$(`[data-wheel="${side}"]`);el.firstElementChild.style.transform=`rotate(${angles[side]}deg)`;
    el.setAttribute('aria-valuenow',Math.round((angles[side]%360+360)%360));
    const duration=Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:mixer.settings[i].track?.duration||0;
    const progress=formatTrackProgress(mixer.engine.sessions[i]?.position??audio.currentTime,duration),time=$('#time-'+side);
    if(time.textContent!==progress)time.textContent=progress;
  }
  wheelFrame=requestAnimationFrame(animateWheels);
}
wheelFrame=requestAnimationFrame(animateWheels);

function dancerActive(){
  return !closed&&online&&!document.hidden&&state?.role==='dancer'&&['preparing','playing'].includes(state.phase);
}
function stopMotion(){
  movementPulse.reset();
  motionAttempt++;sensor.stop();enabling=false;targetKey='';mission?.setTarget(null);
  screenLock?.release().catch(()=>{});screenLock=null;
}
async function prepareModel(){
  if(modelLoading||mission)return;
  modelLoading=true;motionError='';
  try{
    const model=await loadGameModel();
    if(closed)model.dispose();else mission=new MissionMotion(model);
  }
  catch(error){motionError=error.message;}
  finally{modelLoading=false;if(!closed&&state){syncDancer();render();}}
}
function showDancerMovement(step){
  movementStep=step;
  $('#dancer').style.setProperty('--movement-color',COLORS[step%COLORS.length]);
}
let acknowledgingCue=false;
function syncDancer(){
  const key=state?state.epoch+':'+state.round:'';
  if(key!==sessionKey||!dancerActive()){
    if(enabling||motionEnabled||targetKey)stopMotion();
    if(key!==sessionKey){
      motionError='';
      showDancerMovement(state?.movementStep??0);
    }
    sessionKey=key;
  }
  if(!dancerActive())return;
  if(state.movementStep>movementStep)showDancerMovement(state.movementStep);
  if(!mission&&!motionError&&!modelLoading)prepareModel();
  const cue=state.phase==='playing'&&motionEnabled&&state.dancerMove?key+':'+state.cue:'';
  if(cue&&state.deadline===null&&!acknowledgingCue){
    acknowledgingCue=true;
    act('cueSeen',{epoch:state.epoch,round:state.round,cue:state.cue}).catch(error=>{if(dancerActive())notify(error.message);})
      .finally(()=>{acknowledgingCue=false;});
  }
  if(cue!==targetKey){targetKey=cue;mission?.setTarget(cue?{kind:state.dancerMove.kind}:null);}
  if(state.phase==='preparing'&&mission&&motionEnabled&&!readyPending&&!motionError&&state.online===2){
    readyPending=true;
    act('ready',{epoch:state.epoch,round:state.round}).catch(error=>{motionError=error.message;})
      .finally(()=>{readyPending=false;if(!closed&&state)render();});
  }
}
function motion(event){
  const now=performance.now();
  if(!motionEnabled||!dancerActive()||state.phase!=='playing'||now>=endsAt)return;
  if(movementPulse.detect(readAcceleration(event),now)){
    showDancerMovement(movementStep+1);
    client.publishMovement(state.epoch,state.round,movementStep);
  }
  if(!targetKey||state.deadline===null)return;
  try{
    const count=mission.sample(event,now);
    for(let i=0;i<count;i++){
      act('gesture',{epoch:state.epoch,round:state.round,cue:state.cue,kind:state.dancerMove.kind,event:crypto.randomUUID()}).catch(error=>notify(error.message));
    }
  }catch(error){stopMotion();motionError=error.message;render();}
}
const sensor=createMotionSensor(window,{onSample:motion,onStatus(status){motionEnabled=status==='on';}});
let screenLock=null,requestingLock=false;
async function keepAwake(){
  if(closed||!motionEnabled||screenLock||requestingLock||document.hidden)return;
  requestingLock=true;
  try{
    const lock=await navigator.wakeLock?.request('screen');
    if(!lock)return;
    if(closed||!motionEnabled){await lock.release();return;}
    screenLock=lock;lock.addEventListener('release',()=>{if(screenLock===lock)screenLock=null;});
  }catch{}finally{requestingLock=false;}
}
$('#enable-motion').addEventListener('click',async()=>{
  if(!dancerActive()||enabling)return;
  motionError='';
  if(!mission){prepareModel();render();return;}
  if(motionEnabled){syncDancer();render();return;}
  const attempt=++motionAttempt;enabling=true;
  try{
    const permission=sensor.enable();render();await permission;
    if(attempt!==motionAttempt||!dancerActive())return;
    keepAwake();syncDancer();
  }catch(error){if(attempt===motionAttempt)motionError=error.message;}
  finally{if(attempt===motionAttempt){enabling=false;render();}}
});
$('#retry-round').addEventListener('click',async()=>{
  if(retryPending||state?.result!=='timeout')return;
  const round=state.round;
  retryPending=true;$('#retry-round').disabled=true;
  try{await act('restart',{round});}
  catch(error){if(state?.round===round)notify(error.message);}
  finally{retryPending=false;if(!closed&&state)render();}
});
$('#help-button').addEventListener('click',()=>$('#help').showModal());
$('#help-button').innerHTML=icon('help');
if(IS_MOBILE){$('#settings-button').remove();$('#settings').remove();}
else{$('#settings-button').innerHTML=icon('gear');$('#settings-button').addEventListener('click',()=>trackSettings.open());}
$$('.close-dialog').forEach(el=>el.addEventListener('click',()=>el.closest('dialog').close()));
$('#open-network').addEventListener('click',()=>{$('#help').close();$('#network').showModal();});
async function leaveSession(){
  if(closed)return;
  closed=true;joined=false;online=false;state=null;pending={};inFlight={};moveSender.update(null,false);moveDisplay.show(null);
  mixer.dispose();clearDJGestures();
  transfer?.destroy();fileProgress.clear();$('#audio-status').classList.add('hidden');
  clearTimeout(sendTimer);clearTimeout(messageTimer);clearTimeout(connectionTimer);clearInterval(countdownTimer);
  cancelAnimationFrame(wheelFrame);clearConfetti();
  stopMotion();mission?.recognizer.model.dispose();mission=null;
  wheelDrag=null;sliderDrag=null;$$('.dragging').forEach(el=>el.classList.remove('dragging'));
  localStorage.removeItem(DEVICE_KEY);device=null;
  $('#enable-motion').classList.remove('hidden');$('#motion-message').textContent='';$('#toast').classList.add('hidden');
  $$('dialog[open]').forEach(el=>el.close());
  $('#waiting-poses').classList.add('hidden');
  $('#waiting').classList.remove('counting');screen('waiting');
  $('#waiting-note').textContent='이 기기에서 나왔어요.';$('#waiting-title').textContent='DANCE×DANCE';
  $('#waiting-description').textContent='참가 정보와 움직임 감지를 정리했어요. 연결을 종료하는 중…';
  $('#reconnect').classList.add('hidden');$('#connection').textContent='';
  try{await client.leave();}catch{} // Always disconnect, even if the host cannot acknowledge leaving.
  $('#waiting-description').textContent='참가 정보, 서버 연결, 움직임 감지를 종료했어요. 다시 연결하면 새로 시작해요.';
  $('#reconnect').classList.remove('hidden');
}
$('#leave').addEventListener('click',leaveSession);
$('#exit-result').addEventListener('click',leaveSession);

const canvas=$('#confetti'),ctx=canvas.getContext('2d');let confettiFrame=0;
function sizeCanvas(){canvas.width=innerWidth*devicePixelRatio;canvas.height=innerHeight*devicePixelRatio;ctx.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0);}
window.addEventListener('resize',sizeCanvas);sizeCanvas();
function clearConfetti(){cancelAnimationFrame(confettiFrame);ctx.clearRect(0,0,innerWidth,innerHeight);}
function confetti(){
  clearConfetti();const start=performance.now(),colors=['#ff00ef','#00e5e9','#ceff60','#ff7845','#ff98da','#ffff45','#a43dba'];
  const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
  const pieces=Array.from({length:reduced?50:280},()=>({x:Math.random()*innerWidth,y:Math.random()*innerHeight,dx:Math.random()*2-1,dy:1.2+Math.random()*2.6,angle:Math.random()*6.28,spin:Math.random()*.12-.06,w:5+Math.random()*7,h:6+Math.random()*9,color:colors[Math.floor(Math.random()*colors.length)]}));
  let previous=start;
  function frame(now){
    const dt=Math.min(2,(now-previous)/16.67);previous=now;ctx.clearRect(0,0,innerWidth,innerHeight);
    for(const p of pieces){
      if(!reduced){p.x+=p.dx*dt;p.y+=p.dy*dt;p.angle+=p.spin*dt;}
      ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.angle);ctx.fillStyle=p.color;ctx.fillRect(-p.w/2,-p.h/2,p.w,p.h);ctx.fillStyle='#ffffff70';ctx.fillRect(-p.w/2,-p.h/2,p.w,1.5);ctx.restore();
      if(p.y>innerHeight+20)p.y=-20;
    }
    if(!reduced)confettiFrame=requestAnimationFrame(frame);
  }
  confettiFrame=requestAnimationFrame(frame);
}
async function info(){
  const link=new URL('.',location.href);link.search='';link.searchParams.set('v',APP_VERSION);link.hash='';
  for(const id of ['#addresses','#mobile-links']){
    const wrap=document.createElement('div');wrap.className='share-link';
    const a=document.createElement('a');a.href=link.href;a.textContent=link.href;
    const copy=document.createElement('button');copy.type='button';copy.className='copy-link';copy.setAttribute('aria-label','링크 복사');copy.innerHTML=icon('copy');
    copy.onclick=async()=>{
     try{
      if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(link.href);
      else{const text=document.createElement('textarea');text.value=link.href;text.className='clipboard-fallback';document.body.append(text);text.select();const copied=document.execCommand('copy');text.remove();copy.focus();if(!copied)throw new Error();}
      notify('링크를 복사했어요.');
     }catch{notify('링크를 길게 누르거나 선택해 복사해주세요.');}
    };
    wrap.append(a,copy);$(id).replaceChildren(wrap);
  }
  if(!IS_MOBILE){
    const {default:makeQR}=await import('./vendor/qrcode-generator-2.0.4.mjs');
    const qr=makeQR(0,'M');qr.addData(link.href);qr.make();
    const image=new Image();image.alt='휴대폰 게임 접속 QR 코드';image.src=qr.createDataURL(5);
    $('#mobile-links').append(image);
  }
}
if(!IS_MOBILE){screen('monitor');$('#leave').classList.add('hidden');}
info();connect();
