/** Observational CPU/submission timings, not GPU elapsed time or scanout. */
export function contactDrawCosts(record,now=()=>performance.now()){
 let active,frame,pending=false,draws=0;
 const note=row=>{try{record(row);}catch{/* Observers cannot change game behavior. */}};
 return {
  factory(original){return present=>{
   const h=original(()=>{const context=active??(pending?{immediate:false}:undefined);pending=false;frame=context;const at=now();try{return present();}finally{note({kind:'present',time:at,ms:now()-at,contact:!!context,synchronous:!!active});}});
   return {request:()=>h.request(),requestInput:h.requestInput?()=>h.requestInput():undefined,requestContact:h.requestContact?immediate=>{const before=active,at=now(),n=draws;pending=true;active={immediate:!!immediate};try{return h.requestContact(immediate);}finally{note({kind:'contact-request',time:at,ms:now()-at,immediate:!!immediate,synchronousDraws:draws-n});active=before;}}:undefined,stop:()=>h.stop()};
  };},
  renderer(renderer){const render=renderer.render.bind(renderer);renderer.render=(...args)=>{const context=active??frame;frame=undefined;const at=now();try{return render(...args);}finally{draws++;note({kind:'render',time:at,ms:now()-at,contact:!!context,synchronous:!!active});}};}
 };
}
