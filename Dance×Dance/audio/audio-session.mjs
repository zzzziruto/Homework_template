// Web Audio otherwise uses iOS's ambient category, which obeys the mute switch.
// Request music playback during the original DJ gesture, before creating/resuming
// the AudioContext. Older browsers may not expose the optional Audio Session API.
export function configurePlaybackSession(nav=globalThis.navigator){
 try{if(nav?.audioSession&&nav.audioSession.type!=='playback')nav.audioSession.type='playback';}catch{}
}
export function resumePlaybackContext(context,timeout=8000){
 configurePlaybackSession();
 // Call resume now, not in a later Promise callback: retain the original tap.
 const resumed=context.resume();let timer;
 return Promise.race([
  resumed,
  new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('소리가 차단됐어요. 통화·다른 음악 재생을 끝낸 뒤 재생 버튼을 다시 눌러주세요.')),timeout);})
 ]).then(()=>{
  if(context.state&&context.state!=='running')throw new Error('오디오가 일시 중단됐어요. 통화·다른 음악 재생을 끝낸 뒤 재생 버튼을 다시 눌러주세요.');
 }).finally(()=>clearTimeout(timer));
}
