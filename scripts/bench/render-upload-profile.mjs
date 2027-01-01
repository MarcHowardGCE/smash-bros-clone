/** Diagnostic-only GL upload attribution; no added GL queries or synchronization. */
export function profileRenderSubmission(renderer,record,context=()=>({}),now=()=>performance.now()){
 const gl=renderer.gl,restore=[],initializations=new WeakMap(),observed=new WeakSet();let active,source;
 const note=row=>{try{record(row);}catch{}},readContext=()=>{try{return context()??{};}catch{return {};}},info=s=>s?{uid:s.uid,label:s.label,width:s.pixelWidth,height:s.pixelHeight,uploadMethod:s.uploadMethodId,resourceType:s.resource?.constructor?.name,autoGarbageCollect:s.autoGarbageCollect,initializations:initializations.get(s)??0,gcLastUsed:s._gcLastUsed}:undefined;
 const textures=renderer.texture;
 if(textures)for(const name of ['_initSource','onSourceUpdate']){const original=textures[name];if(typeof original!=='function')continue;const wrapped=function(s,...rest){const before=source;source=s;if(name==='_initSource'&&s&&typeof s==='object'){initializations.set(s,(initializations.get(s)??0)+1);if(s.on&&!observed.has(s)){observed.add(s);const listener=()=>{const c=readContext();if(c.phase)note({kind:'unload',time:now(),ms:0,texture:info(s),...c});};s.on('unload',listener);restore.push(()=>s.off?.('unload',listener));}}try{return original.call(this,s,...rest);}finally{source=before;}};textures[name]=wrapped;restore.push(()=>{if(textures[name]===wrapped)textures[name]=original;});}
 const methods=['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','bindTexture','texImage2D','texSubImage2D','compressedTexImage2D','compressedTexSubImage2D','bufferData','bufferSubData','useProgram','compileShader','linkProgram','flush'];
 if(gl)for(const name of methods){const original=gl[name];if(typeof original!=='function')continue;
  const wrapped=function(...args){const at=now();try{return original.apply(this,args);}finally{const ms=now()-at,isUpload=name==='texImage2D'||name==='texSubImage2D';let details={};if(isUpload){const resource=args.at(-1),sub=name==='texSubImage2D';details={texture:info(source),payload:{argumentCount:args.length,width:args.length>=9?args[sub?4:3]:resource?.width,height:args.length>=9?args[sub?5:4]:resource?.height,resourceType:resource?.constructor?.name??'null',bytes:resource?.byteLength}};}
   if(active){active.glMs+=ms;active.glCalls++;if(ms>=1)active.slowCalls.push({name,ms,time:at,...details});}
   if(isUpload){const c=readContext();if(c.phase)note({kind:'upload',name,time:at,ms,insideRender:!!active,...details,...c});}
  }};
  gl[name]=wrapped;restore.push(()=>{if(gl[name]===wrapped)gl[name]=original;});
 }
 const original=renderer.render,wrapped=function(...args){const previous=active,at=now(),data={glMs:0,glCalls:0,slowCalls:[]};active=data;try{return original.apply(this,args);}finally{active=previous;const ms=now()-at;if(ms>=8)note({kind:'render',time:at,ms,...data,unattributedMs:Math.max(0,ms-data.glMs),...readContext()});}};
 renderer.render=wrapped;restore.push(()=>{if(renderer.render===wrapped)renderer.render=original;});return ()=>{for(const fn of restore.reverse())fn();};
}
