// Isolate fallback file traffic from the connection carrying roles and motion.
export class FileRelay {
 constructor({Room,id,onMessage,onError,onClose=()=>{}}){
  Object.assign(this,{onMessage,onError,onClose});this.closed=false;this.connected=false;
  this.room=new Room('wss://demoserver.p5party.org','yeji-dance-file-v1','file-'+id);
  this.listener=message=>{if(!this.closed)this.onMessage(message);};
  let timer;
  this.ready=Promise.race([this.room.whenConnected,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('음원 전송 연결이 지연돼요. 컴퓨터와 모바일의 인터넷 연결을 확인해주세요.')),20000);})])
   .then(()=>{if(this.closed){this.room.disconnect();return;}this.room.subscribe('bytes',this.listener);this.connected=true;})
   .catch(error=>{if(!this.closed){this.onError(error);this.close();}}).finally(()=>clearTimeout(timer));
  // A connection that completes after timeout/cancellation must also close.
  Promise.resolve(this.room.whenConnected).then(()=>{if(this.closed)this.room.disconnect();}).catch(()=>{});
 }
 emit(message){if(!this.closed&&this.connected)this.room.emit('bytes',message);}
 close(){if(this.closed)return;this.closed=true;if(this.connected)this.room.unsubscribe('bytes',this.listener);this.room.disconnect();this.onClose();}
}
