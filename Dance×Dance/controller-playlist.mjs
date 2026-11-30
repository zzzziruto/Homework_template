import {defaultTracks,validateTracks} from './tracks.mjs?v=20261130-opening1';
const KEY='dance-track-list-v2';
const LEGACY_KEY='dance-track-list-v1';
export class ControllerPlaylist {
 constructor({storage,mobile}){
  Object.assign(this,{storage,mobile});let saved=null;
  const defaults=defaultTracks();
  if(!mobile)try{
   const current=storage.getItem(KEY),raw=current??storage.getItem(LEGACY_KEY);
   if(raw!==null)saved=validateTracks(JSON.parse(raw));
   // Only upgrade the three-pad preset when importing an older installation.
   if(current===null&&saved?.length===3&&saved.every((track,i)=>track.id===defaults[i].id))saved=defaults;
  }catch{}
  this.initialTracks=saved??defaults;this.pending=saved;this.restoring=false;this.retryAfter=0;
 }
 observe(tracks){
  if(this.mobile||this.pending!==null)return;
  try{this.storage.setItem(KEY,JSON.stringify(tracks));}catch{}
 }
 canEdit(connected,closed){return !this.mobile&&connected&&!closed&&this.pending===null&&!this.restoring;}
 async restore(state,request){
  if(this.mobile||this.pending===null||this.restoring||Date.now()<this.retryAfter)return null;
  if(JSON.stringify(this.pending)===JSON.stringify(state.playlist)){this.pending=null;this.observe(state.playlist);return null;}
  this.restoring=true;
  try{
   const next=await request(this.pending,state.playlistVersion);
   this.pending=null;this.observe(next.playlist);return next;
  }catch(error){this.retryAfter=Date.now()+3000;throw error;}
  finally{this.restoring=false;}
 }
}
