export class RecordingStore {
 constructor(database=globalThis.indexedDB){this.database=database;this.persistent=false;}
 async open(){
  if(!this.connection)this.connection=new Promise((resolve,reject)=>{
   if(!this.database){resolve(null);return;}const request=this.database.open('dance-motion-recorder',1);
   request.onupgradeneeded=()=>request.result.createObjectStore('samples',{keyPath:'id'});
   request.onsuccess=()=>{this.persistent=true;resolve(request.result);};request.onerror=()=>reject(request.error);request.onblocked=()=>reject(new Error('기기 저장을 열 수 없어요.'));
  }).catch(()=>null);return this.connection;
 }
 async load(){const db=await this.open();if(!db)return [];return new Promise((resolve,reject)=>{const request=db.transaction('samples').objectStore('samples').getAll();request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);}).catch(()=>{this.persistent=false;return [];});}
 async save(sample){const db=await this.open();if(!db)return false;return new Promise((resolve,reject)=>{const tx=db.transaction('samples','readwrite');tx.objectStore('samples').put(sample);tx.oncomplete=()=>resolve(true);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);}).catch(()=>{this.persistent=false;return false;});}
}
