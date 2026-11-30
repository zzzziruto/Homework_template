import {defaultTracks,validateTracks} from './tracks.mjs?v=20261129-transfer1';
const KEY='dance-track-list-v1';
export class ControllerPlaylist {
 constructor({storage,mobile}){
  Object.assign(this,{storage,mobile});let saved=null;
  if(!mobile)try{const raw=storage.getItem(KEY);if(raw!==null)saved=validateTracks(JSON.parse(raw));}catch{}
  this.initialTracks=saved??defaultTracks();this.pending=saved;this.restoring=false;this.retryAfter=0;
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
