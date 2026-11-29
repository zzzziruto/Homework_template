export function createRecordingFile(data,{FileType=File}={}){
 const stamp=data.exportedAt.replace(/[:.]/g,'-');return new FileType([JSON.stringify(data,null,2)],`DanceDance-motion-${stamp}.json`,{type:'application/json'});
}
export async function shareRecording(file,{nav=navigator,download}={}){
 let supported=false;try{supported=typeof nav.share==='function'&&typeof nav.canShare==='function'&&nav.canShare({files:[file]});}catch{}
 if(supported){
  try{await nav.share({files:[file],title:'Dance×Dance 동작 기록'});return 'shared';}
  catch(error){if(error?.name==='AbortError')return 'cancelled';}
 }
 download(file);return 'downloaded';
}
export function downloadRecording(file,{doc=document,urls=URL}={}){
 const url=urls.createObjectURL(file),link=doc.createElement('a');link.href=url;link.download=file.name;link.hidden=true;doc.body.append(link);link.click();link.remove();setTimeout(()=>urls.revokeObjectURL(url),60000);
}
