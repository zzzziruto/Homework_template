export const ACTIONS=Object.freeze([{id:'scratch',name:'스크래치'},{id:'eq',name:'EQ'},{id:'volume',name:'볼륨'},{id:'tempo',name:'템포'}]);
const vector=value=>value&&[value.x,value.y,value.z].every(Number.isFinite)?{x:value.x,y:value.y,z:value.z}:null;
export function readAcceleration(event){
 const linear=vector(event.acceleration),gravity=vector(event.accelerationIncludingGravity),value=linear||gravity;
 return value?{...value,source:linear?'acceleration':'accelerationIncludingGravity',accelerationIncludingGravity:gravity,sensorIntervalMs:Number.isFinite(event.interval)&&event.interval>0?event.interval:null}:null;
}
const ms=value=>Math.round(Math.max(0,value)*1000)/1000;
export class RecordingSession {
 constructor({samples=[],now=()=>performance.now(),wallNow=()=>Date.now(),id=()=>crypto.randomUUID()}={}){Object.assign(this,{now,wallNow,id});this.samples=samples.map(sample=>sample.actionId==='jump'?{...sample,actionId:'tempo',action:'템포'}:sample).sort((a,b)=>a.sequence-b.sequence);this.active=null;}
 start(actionId){
  if(this.active)throw new Error('진행 중인 기록을 먼저 종료해주세요.');const action=ACTIONS.find(a=>a.id===actionId);if(!action)throw new Error('동작을 먼저 선택해주세요.');
  this.started=this.now();this.active={id:this.id(),sequence:Math.max(0,...this.samples.map(s=>s.sequence))+1,actionId:action.id,action:action.name,startedAt:new Date(this.wallNow()).toISOString(),points:[]};return this.active;
 }
 add(event){
  if(!this.active)return false;const reading=readAcceleration(event);if(!reading)return false;
  this.active.points.push({tMs:ms(this.now()-this.started),...reading});return true;
 }
 duration(){return this.active?ms(this.now()-this.started):0;}
 stop(reason='manual'){
  if(!this.active)return null;const sample={...this.active,endedAt:new Date(this.wallNow()).toISOString(),durationMs:this.duration(),endReason:reason};this.active=null;
  if(!sample.points.length)return null;this.samples.push(sample);return sample;
 }
 exportData(){
  if(this.active)throw new Error('기록 종료 후 내보내주세요.');if(!this.samples.length)throw new Error('먼저 동작을 기록해주세요.');
  return {schemaVersion:1,app:'Dance×Dance motion recorder',exportedAt:new Date(this.wallNow()).toISOString(),accelerationUnit:'m/s²',timeUnit:'ms',timeReference:'sample-start',sampling:'devicemotion events (no resampling)',coordinateFrame:'device',sampleCount:this.samples.length,samples:this.samples};
 }
}
