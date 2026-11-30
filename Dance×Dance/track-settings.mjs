import {MAX_TRACKS,validateTracks} from './tracks.mjs?v=20261129-transfer1';
import {inspectMP3} from './track-files.mjs?v=20261129-transfer1';
import {icon} from './ui-icons.mjs?v=20261129-transfer1';
export class TrackSettings {
 constructor({dialog,store,canEdit,onSave,onError}){
  Object.assign(this,{dialog,store,canEdit,onSave,onError});this.tracks=[];this.remote=[];this.version=0;this.busy=false;this.drag=null;
  this.list=dialog.querySelector('#track-list');this.file=dialog.querySelector('#track-file');this.form=dialog.querySelector('#track-upload');this.note=dialog.querySelector('#track-status');
  dialog.querySelector('[data-close-settings]').innerHTML=icon('close');dialog.querySelector('.settings-symbol').innerHTML=icon('gear');
  dialog.querySelector('[data-close-settings]').onclick=()=>dialog.close();
  this.file.onchange=()=>this.choose(this.file.files[0]);
  this.form.addEventListener('submit',event=>{event.preventDefault();this.add();});
  dialog.querySelector('#cancel-upload').onclick=()=>{this.upload=null;this.form.classList.add('hidden');};
  document.addEventListener('pointermove',event=>this.move(event));
  for(const event of ['pointerup','pointercancel'])document.addEventListener(event,e=>this.release(e));
  dialog.addEventListener('close',()=>{this.drag=null;this.upload=null;this.form.classList.add('hidden');this.sync(this.remote,this.version);});
 }
 sync(tracks,version=0){
  this.remote=tracks;this.version=version;
  if(!this.busy&&!this.drag){const changed=JSON.stringify(this.tracks)!==JSON.stringify(tracks);this.tracks=[...tracks];if(changed||!this.list.children.length)this.render();}
  this.refresh();
 }
 open(){this.dialog.showModal();this.render();}
 refresh(){
  for(const el of this.dialog.querySelectorAll('[data-edit-track]'))el.disabled=this.busy||!this.canEdit();
  this.note.textContent=this.busy?'동기화 중…':!this.canEdit()?'연결되면 트랙을 변경할 수 있어요.':`${this.tracks.length} / ${MAX_TRACKS}`;
 }
 render(){
  const rows=[];
  for(let i=0;i<MAX_TRACKS;i++){
   const track=this.tracks[i],row=document.createElement('div');row.className='track-row';
   if(track){
    row.dataset.trackId=track.id;
    const handle=document.createElement('button');handle.type='button';handle.className='track-handle';handle.dataset.editTrack='';handle.innerHTML=icon('move');handle.setAttribute('aria-label',`${track.title} 순서 변경`);
    handle.addEventListener('pointerdown',event=>{
     if(this.busy||!this.canEdit())return;event.preventDefault();handle.focus({preventScroll:true});
     this.drag={row,pointer:event.pointerId,version:this.version};row.classList.add('moving');
    });
    handle.addEventListener('keydown',event=>{
     if(!['ArrowUp','ArrowDown'].includes(event.key)||this.busy||!this.canEdit())return;event.preventDefault();
     const index=this.tracks.findIndex(t=>t.id===track.id),target=index+(event.key==='ArrowUp'?-1:1);if(target<0||target>=this.tracks.length)return;
     const next=[...this.tracks];[next[index],next[target]]=[next[target],next[index]];this.commit(next,track.id);
    });
    const text=document.createElement('div');text.className='track-description';
    const title=document.createElement('strong'),artist=document.createElement('span'),status=document.createElement('small');title.textContent=track.title;artist.textContent=track.artist;status.dataset.fileStatus=track.id;
    text.append(title,artist,status);
    const remove=document.createElement('button');remove.type='button';remove.className='track-remove';remove.dataset.editTrack='';remove.innerHTML=icon('minus');remove.setAttribute('aria-label',`${track.title} 삭제`);remove.onclick=()=>this.commit(this.tracks.filter(t=>t.id!==track.id));
    row.append(handle,text,remove);
   }else if(i===this.tracks.length){
    const add=document.createElement('button');add.type='button';add.className='track-add';add.dataset.editTrack='';add.innerHTML=icon('plus');add.setAttribute('aria-label','MP3 곡 추가');add.onclick=()=>{if(!this.busy&&this.canEdit()){this.file.value='';this.file.click();}};row.append(add);
   }
   rows.push(row);
  }
  this.list.replaceChildren(...rows);this.refresh();
 }
 move(event){
  const drag=this.drag;if(!drag||event.pointerId!==drag.pointer)return;event.preventDefault();
  const rows=[...this.list.querySelectorAll('[data-track-id]')];
  const before=rows.find(row=>row!==drag.row&&event.clientY<row.getBoundingClientRect().top+row.getBoundingClientRect().height/2);
  this.list.insertBefore(drag.row,before||this.list.querySelector('.track-row:not([data-track-id])'));
 }
 release(event){
  const drag=this.drag;if(!drag||event.pointerId!==drag.pointer)return;this.drag=null;
  if(event.type==='pointercancel'||drag.version!==this.version){this.tracks=[...this.remote];this.render();return;}
  const next=[...this.list.querySelectorAll('[data-track-id]')].map(row=>this.tracks.find(t=>t.id===row.dataset.trackId));
  this.commit(next,drag.row.dataset.trackId);
 }
 async commit(next,focusId){
  if(this.busy||!this.canEdit())return false;
  if(JSON.stringify(next)===JSON.stringify(this.remote)){this.tracks=[...next];this.render();return true;}
  try{this.tracks=validateTracks(next);}catch(error){this.onError(error.message);return false;}
  this.busy=true;this.render();let success=false;
  try{await this.onSave(this.tracks,this.version);success=true;}
  catch(error){this.onError(error.message);}
  finally{
   this.busy=false;this.tracks=[...this.remote];this.render();
   if(focusId)[...this.list.querySelectorAll('[data-track-id]')].find(row=>row.dataset.trackId===focusId)?.querySelector('.track-handle').focus({preventScroll:true});
  }
  return success;
 }
 async choose(file){
  if(!file)return;this.busy=true;this.refresh();this.note.textContent='MP3 확인 중…';
  try{
   const upload=await inspectMP3(file);if(!this.dialog.open)return;
   if(this.tracks.some(t=>t.id===upload.track.id))throw new Error('이미 목록에 있는 MP3예요.');
   this.upload=upload;
   this.form.elements.title.value=upload.track.title;this.form.elements.artist.value=upload.track.artist;this.form.elements.bpm.value=upload.track.bpm||'';
   this.form.classList.remove('hidden');this.form.elements[upload.track.bpm?'title':'bpm'].focus();
  }catch(error){this.onError(error.message);}
  finally{this.busy=false;this.sync(this.remote,this.version);this.refresh();}
 }
 async add(){
  if(!this.upload||!this.form.reportValidity()||this.busy||!this.canEdit())return;
  const track={...this.upload.track,title:this.form.elements.title.value,artist:this.form.elements.artist.value,bpm:Number(this.form.elements.bpm.value)};
  try{
   validateTracks([...this.tracks,track]);
   this.busy=true;this.refresh();await this.store.put(track.id,this.upload.bytes);this.busy=false;
   if(await this.commit(validateTracks([...this.remote,track]))){this.upload=null;this.form.classList.add('hidden');}
  }catch(error){this.onError(error.message);this.busy=false;this.refresh();}
 }
 progress(id,value,direction){for(const el of this.list.querySelectorAll('[data-file-status]'))if(el.dataset.fileStatus===id)el.textContent=value===null?'음원 전달을 다시 시도해주세요.':value===1?'':`음원 ${direction==='send'?'보내는':'받는'} 중 ${Math.round(value*100)}%`;}
}
