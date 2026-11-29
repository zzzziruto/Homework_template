export const COUNTDOWN_MS=3000;
// Anchor the host's remaining duration to a monotonic local clock. Phone wall
// clocks and clock-ping corrections must not add seconds or restart the display.
export class CountdownDisplay {
 sync(state,now=performance.now()){
  if(state.phase!=='countdown'){this.key=null;this.endsAt=null;return;}
  const key=`${state.epoch}:${state.round}`,remaining=Number.isFinite(state.countdownMs)?Math.max(0,Math.min(COUNTDOWN_MS,state.countdownMs)):COUNTDOWN_MS;
  const endsAt=now+remaining;this.endsAt=this.key===key?Math.min(this.endsAt,endsAt):endsAt;this.key=key;
 }
 seconds(now=performance.now()){
  return this.key?Math.max(1,Math.min(3,Math.ceil((this.endsAt-now)/1000))):null;
 }
}
