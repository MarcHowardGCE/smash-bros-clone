// Opt-in diagnostic only: preserves callback arguments, IDs, cancellation and errors.
(()=>{
 if(window.__frameScheduling)return;
 const rows=[],pending=new Map(),limit=80000,native={setTimeout:window.setTimeout.bind(window),clearTimeout:window.clearTimeout.bind(window),setInterval:window.setInterval.bind(window),clearInterval:window.clearInterval.bind(window),requestAnimationFrame:window.requestAnimationFrame.bind(window),cancelAnimationFrame:window.cancelAnimationFrame.bind(window),queueMicrotask:window.queueMicrotask.bind(window)};
 let active=null,dropped=0,unwrapped=0,serial=0;
 const note=row=>{if(rows.length<limit)rows.push(row);else dropped++;};
 const invoke=(kind,row,fn,self,args)=>{const before=active;active={kind,id:row.id};const start=performance.now();row.startedAt=start;row.calls=(row.calls??0)+1;try{return fn.apply(self,args);}finally{const end=performance.now();if(kind==='interval')note({...row,startedAt:start,endedAt:end});else row.endedAt=end;active=before;}};
 for(const [kind,set,clear]of [['timeout','setTimeout','clearTimeout'],['interval','setInterval','clearInterval']]){
 window[set]=function(fn,delay,...args){if(typeof fn!=='function'){unwrapped++;return native[set](fn,delay,...args);}const row={kind,requestedAt:performance.now(),delay:typeof delay==='number'?Math.max(0,delay)||0:delay===undefined?0:null,name:fn.name,parent:active},wrapped=function(...values){if(kind==='timeout')pending.delete(row.id);return invoke(kind,row,fn,this,values);};row.id=native[set](wrapped,delay,...args);pending.set(row.id,row);note(row);return row.id;};
 window[clear]=function(id){const row=pending.get(id);if(row){row.cancelledAt=performance.now();pending.delete(id);}return native[clear](id);};
 }
 window.requestAnimationFrame=function(fn){const row={kind:'raf',requestedAt:performance.now(),name:fn.name,parent:active};row.id=native.requestAnimationFrame(function(timestamp){pending.delete('raf'+row.id);row.timestamp=timestamp;return invoke('raf',row,fn,this,[timestamp]);});pending.set('raf'+row.id,row);note(row);return row.id;};
 window.cancelAnimationFrame=function(id){const row=pending.get('raf'+id);if(row){row.cancelledAt=performance.now();pending.delete('raf'+id);}return native.cancelAnimationFrame(id);};
 window.queueMicrotask=function(fn){const row={kind:'microtask',id:++serial,requestedAt:performance.now(),name:fn.name,parent:active};note(row);return native.queueMicrotask(function(){return invoke('microtask',row,fn,this,[]);});};
 window.__frameScheduling={get active(){return active;},export:()=>({diagnosticOnly:true,rows,dropped,unwrapped})};
})();
