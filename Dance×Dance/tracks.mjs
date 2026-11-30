export const MAX_TRACKS=4;
export const MAX_FILE_BYTES=30*1024*1024;
const music=name=>new URL('./music/'+name,import.meta.url).href;
export const BUILTIN_TRACKS=Object.freeze([
 Object.freeze({id:'let-me-love-you',title:'Let Me Love You',artist:'DJ Snake, Justin Bieber',bpm:100,duration:205.9755,src:music('Let Me Love You (feat. Justin Bieber)_DJ Snake_Encore.mp3')}),
 Object.freeze({id:'bad-romance',title:'Bad Romance',artist:'Lady Gaga',bpm:119,duration:294.504475,src:music('Bad Romance_Lady Gaga_The Fame Monster (International Deluxe).mp3')}),
 Object.freeze({id:'lush-life',title:'Lush Life',artist:'Zara Larsson',bpm:98,duration:201.168975,src:music('Lush Life_Zara Larsson_So Good.mp3')}),
 Object.freeze({id:'heat',title:'HEAT',artist:'Tove Lo, SG Lewis',bpm:125,duration:217.52975,src:music('HEAT_Tove Lo, SG Lewis_HEAT.mp3')})
]);
export const defaultTracks=()=>BUILTIN_TRACKS.map(t=>({...t}));
export function validateTracks(input){
 if(!Array.isArray(input)||input.length>MAX_TRACKS)throw new Error('트랙은 최대 4곡까지 추가할 수 있어요.');
 const ids=new Set();return input.map(track=>{
  if(!track||typeof track.id!=='string'||ids.has(track.id))throw new Error('중복되거나 올바르지 않은 트랙이에요.');
  ids.add(track.id);const builtin=BUILTIN_TRACKS.find(t=>t.id===track.id);if(builtin)return {...builtin};
  if(!/^file-[a-f0-9]{64}$/.test(track.id)||typeof track.title!=='string'||!track.title.trim()||track.title.length>120
   ||typeof track.artist!=='string'||track.artist.length>120||!Number.isFinite(track.bpm)||track.bpm<30||track.bpm>300
   ||!Number.isFinite(track.duration)||track.duration<=0||track.duration>3600
   ||!Number.isSafeInteger(track.size)||track.size<1||track.size>MAX_FILE_BYTES)throw new Error('MP3 트랙 정보를 확인해주세요.');
  return {id:track.id,title:track.title.trim(),artist:track.artist.trim(),bpm:track.bpm,duration:track.duration,size:track.size};
 });
}
export function reconcileTracks(controls,tracks){
 const next={...controls};
 for(const side of ['L','R']){
  const key='track'+side;let index=tracks.findIndex(t=>t.id===next[key]);
  if(index<0){
   index=tracks.length?0:-1;next[key]=tracks[index]?.id??null;
   next['playing'+side]=false;next['tempo'+side]=.5;next['angle'+side]=0;
  }
  next['pad'+side]=index;next['pressed'+side]=null;
 }
 return next;
}
