/** Opt-in benchmark instrumentation. Adds timers, never GPU queries or synchronization. */
export function profileRenderSubmission(renderer,record,context=()=>({}),now=()=>performance.now()){
 const gl=renderer.gl,restore=[];let active;
 const methods=['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','bindTexture','texImage2D','texSubImage2D','compressedTexImage2D','compressedTexSubImage2D','bufferData','bufferSubData','useProgram','compileShader','linkProgram','flush'];
 if(gl)for(const name of methods){const original=gl[name];if(typeof original!=='function')continue;
  const wrapped=function(...args){const at=now();try{return original.apply(this,args);}finally{if(active){const ms=now()-at;active.glMs+=ms;active.glCalls++;if(ms>=1)active.slowCalls.push({name,ms,time:at});}}};
  gl[name]=wrapped;restore.push(()=>{if(gl[name]===wrapped)gl[name]=original;});
 }
 const original=renderer.render;const wrapped=function(...args){const previous=active,at=now(),data={glMs:0,glCalls:0,slowCalls:[]};active=data;
  try{return original.apply(this,args);}finally{active=previous;const ms=now()-at;if(ms>=8)try{record({time:at,ms,...data,unattributedMs:Math.max(0,ms-data.glMs),...context()});}catch{/* Profiling cannot change rendering. */}}
 };
 renderer.render=wrapped;restore.push(()=>{if(renderer.render===wrapped)renderer.render=original;});
 return ()=>{for(const fn of restore.reverse())fn();};
}
