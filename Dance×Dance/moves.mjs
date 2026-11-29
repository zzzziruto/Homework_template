export const MOVE_KINDS=Object.freeze(['scratch','eq','volume','tempo']);
export const MOVE_IMAGES=Object.freeze(Object.fromEntries(MOVE_KINDS.map(kind=>[kind,new URL(`./assets/moves/${kind}.png?v=20261129-moves1`,import.meta.url).href])));
// Coalesce an unsent burst to the last physical gesture, independently of audio
// patch acknowledgements and pointer-release/CUE/track-selection updates.
export class MoveSender {
 constructor({request,onError=()=>{}}){Object.assign(this,{request,onError});this.serial=0;this.generation=0;this.key=null;this.pending=null;this.inFlight=null;this.lastKind=null;}
 update(state,connected=true){
  const key=connected&&state?.phase==='playing'&&state.role==='dj'?`${state.epoch}:${state.round}`:null;
  if(key!==this.key){this.generation++;this.pending=null;this.lastKind=null;this.key=key;}
  this.context=key?{epoch:state.epoch,round:state.round}:null;
 }
 signal(kind){
  if(!this.context||!MOVE_KINDS.includes(kind)||kind===this.lastKind)return;
  this.lastKind=kind;this.pending={...this.context,kind,serial:++this.serial};this.flush();
 }
 async flush(){
  if(this.inFlight||!this.pending)return;
  const body=this.pending,token={generation:this.generation};this.pending=null;this.inFlight=token;
  try{await this.request(body);}catch(error){if(token.generation===this.generation){if(!this.pending)this.lastKind=null;this.onError(error);}}
  finally{if(this.inFlight===token){this.inFlight=null;if(this.pending)this.flush();}}
 }
}
export class MoveDisplay {
 constructor({waiting,images}){Object.assign(this,{waiting,images});this.kind=undefined;this.show(null);}
 show(kind){
  kind=MOVE_KINDS.includes(kind)?kind:null;if(kind===this.kind)return;this.kind=kind;
  this.waiting.classList.toggle('hidden',kind!==null);
  for(const image of this.images)image.classList.toggle('hidden',image.dataset.move!==kind);
 }
}
