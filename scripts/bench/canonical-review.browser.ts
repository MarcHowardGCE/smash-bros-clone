import {OrderedDelayQueue} from './ordered-delay-queue.ts';
import {encodeCheckpointGraph} from '../../packages/engine/src/index.js';
import {ContactRetentionProbe} from './contact-retention-probe.ts';
import {measureDisplayedCorrection} from './displayed-correction.ts';
import {decode} from '../../apps/client/node_modules/@msgpack/msgpack/dist.esm/index.mjs';
import {Application,Container,Graphics,Text,Point} from '../../apps/client/node_modules/pixi.js';
import {GameClient} from '../../apps/client/src/network/GameClient.js';
import {LocalMatch} from '../../apps/client/src/local/LocalMatch.js';
import {LocalPlayerController} from '../../apps/client/src/local/LocalPlayerController.js';
import {DEFAULT_KEYMAP_P1} from '../../apps/client/src/input/keymaps.js';
import {FighterRenderer} from '../../apps/client/src/renderer/FighterRenderer.js';
import {preloadFullBodyPilot,type FullBodyPilotAssets} from '../../apps/client/src/renderer/fullbody/FullBodyPilot.js';
import type {CharacterId} from '../../packages/shared/src/index.js';
const w=window as any;
w.ready=false;w.errors=[];
w.boot=async(url:string,mode:string,characters:CharacterId[],jitter=false,seat=0)=>{
 const combat=new URLSearchParams(location.search).has('combat');
 const delivery=new URLSearchParams(location.search).get('delivery')??'shared';
 const presentationDelay=Math.min(8,Math.max(0,Number(new URLSearchParams(location.search).get('presentationDelay'))||0));
 const app=new Application();await app.init({width:1280,height:720,background:0x161d29,preference:'webgl',antialias:true});document.body.appendChild(app.canvas);app.ticker.stop();
 const stage=new Graphics().rect(190,500,900,20).fill(0xc8a260).rect(300,350,200,10).fill(0x778daa).rect(780,350,200,10).fill(0x778daa);app.stage.addChild(stage);
 let art:FullBodyPilotAssets={characters:{}};
 for(const id of new Set(characters)){
  const assets=await preloadFullBodyPilot(!['all-rounder','speedster','heavyweight'].includes(id),[id],false,true);
  if(!assets?.characters[id]?.idle)throw Error('Missing shipped artwork '+id);
  art={characters:{...art.characters,...assets.characters},packing:assets.packing};
 }
 const world=new Container();app.stage.addChild(world);const renderers=new Map<string,FighterRenderer>();
 const title=new Text({text:mode+' · '+characters.length+' fighters · '+(jitter?'ordered packet jitter':'loopback'),style:{fill:0xffffff,fontSize:22}});title.position.set(24,24);app.stage.addChild(title);
 const d=w.trace={delivery,deliveryPackets:[],commandRelays:[],displayedCorrections:[],historyUnavailable:0,commandResults:[],frames:[],keys:[],corrections:[],rejections:[],inputs:[],accepted:[],settled:[],longTasks:[],effects:0,effectPackets:[],wireEffects:[],playedEffects:[],predictedHits:[],pairs:[],origin:performance.timeOrigin};
 const gl=app.canvas.getContext('webgl2') as WebGL2RenderingContext;const ext=gl?.getExtension('WEBGL_debug_renderer_info');d.gpu=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unavailable';
 try{new PerformanceObserver(list=>d.longTasks.push(...list.getEntries().map(e=>({time:e.startTime,duration:e.duration})))).observe({entryTypes:['longtask']});}catch{}
 window.addEventListener('keydown',e=>{if(!e.repeat)d.keys.push({time:performance.now(),code:e.code});});
 let lastDrawn:any;
 const predictedKeys=new Set<string>();
 const retention=new ContactRetentionProbe();d.contactRetention=retention.rows;d.submitResults=[];d.missingContactReplay=[];d.authorityHandoffs=[];
 const packet=(bytes:any)=>{const p=decode(bytes) as any;return {time:performance.now(),tick:p.tick,hits:p.hits,epoch:p.epoch};};
 const artId=(id:CharacterId)=>['all-rounder','abe-lincoln','swift'].includes(id)?undefined:id;
 const render=(s:any)=>{
  const begin=performance.now(),model=w.client?.canonicalPilot?.model;
  if(combat&&model)retention.capture(model,w.client?.canonicalPilot?.offer?.epoch,'render',begin);
  if(combat&&model&&lastDrawn?.model===model){
   const old=model.checkpointAt(lastDrawn.tick)?.simulation.data.state.players;
   if(!old)d.historyUnavailable++;
   else {
    const actors=lastDrawn.players.map((p:any)=>measureDisplayedCorrection(p,old[p.id],s.players.get(p.id))).filter(Boolean);
    if(actors.some((p:any)=>p.distance>0.01)){
     const pairs=[...s.players.values()].filter((p:any)=>p.isGrabbing&&p.grabbedPlayerId).map((p:any)=>{
      const h=actors.find((a:any)=>a.id===p.id),v=actors.find((a:any)=>a.id===p.grabbedPlayerId);
      return {holder:p.id,victim:p.grabbedPlayerId,relativeCorrection:h&&v?Math.hypot(h.dx-v.dx,h.dy-v.dy):null};
     });
     d.displayedCorrections.push({time:performance.now(),previousTick:lastDrawn.tick,tick:w.presentedTick,actors,pairs,relays:d.commandRelays.filter((r:any)=>r.time>lastDrawn.time),reconciliations:d.corrections.filter((r:any)=>r.time>lastDrawn.time)});
    }
   }
  }
  for(const [id,p]of s.players){let r=renderers.get(id);if(!r){r=new FighterRenderer(world,p.slotIndex,p.characterId,{fullBodyPilot:art,dojoArtId:['all-rounder','speedster','heavyweight'].includes(p.characterId)?undefined:p.characterId});renderers.set(id,r);}
    if(combat){
      const holder=[...s.players.values()].find((h:any)=>h.isGrabbing&&h.grabbedPlayerId===id) as any;
      const owner=holder??((p.pairedPose?.ownerId??r.throwOwnerId)&&p.state==='HITSTUN'?s.players.get(p.pairedPose?.ownerId??r.throwOwnerId):undefined);
      r.update({...p,grabFacing:owner?.facing,grabOwner:owner?{artId:artId(owner.characterId),characterId:owner.characterId,state:owner.state,frame:owner.stateFrame,move:owner.currentMoveId,dx:(p.x-owner.x)*owner.facing,dy:p.y-owner.y,facing:owner.facing}:undefined});
    }else r.update(p);
  }
  if(combat){
   const model=w.client?.canonicalPilot?.model;
   if(model)for(let tick=Math.max(0,model.tick-32);tick<=model.tick;tick++)for(const [ordinal,hit]of (model.eventsAt(tick)?.hits??[]).entries()){
    const key=JSON.stringify([w.client?.canonicalPilot?.offer?.epoch,tick,ordinal,hit]);if(!predictedKeys.has(key)){predictedKeys.add(key);const contact=model.checkpointAt(tick)?.simulation.data.state.players,head=model.checkpointAt(model.tick)?.simulation.data.state.players;d.predictedHits.push({time:performance.now(),tick,ordinal,seenAtHead:model.tick,epoch:w.client?.canonicalPilot?.offer?.epoch,contactHitlag:model.contactHitlagAt(tick,ordinal,hit)??[hit.attackerId,hit.defenderId].map(id=>contact?.[id]?.hitlagFramesRemaining??null),discoveryHitlag:[hit.attackerId,hit.defenderId].map(id=>head?.[id]?.hitlagFramesRemaining??null),...hit});}
   }
   const socket=(id:string,name:string)=>{const renderer=renderers.get(id) as any,pilot=renderer?.fullBodyPilot,sp=pilot?.sprite;const clip=art.characters[pilot?.artId??pilot?.characterId as CharacterId]?.[sp?.label as any] as any;const f=clip?.frames.find((f:any)=>f.texture===sp.texture);const xy=f?.sockets?.[name];return xy?sp.toGlobal(new Point(xy[0],xy[1])):undefined;};
   for(const [id,h]of s.players)if(h.isGrabbing&&h.grabbedPlayerId){const v=s.players.get(h.grabbedPlayerId),hand=socket(id,'grabGrip'),top=socket(h.grabbedPlayerId,'gripTop'),bottom=socket(h.grabbedPlayerId,'gripBottom');let residual,residualX,residualY;
     if(hand&&top&&bottom){const dx=bottom.x-top.x,dy=bottom.y-top.y,t=Math.max(0,Math.min(1,((hand.x-top.x)*dx+(hand.y-top.y)*dy)/(dx*dx+dy*dy||1)));residualX=hand.x-top.x-t*dx;residualY=hand.y-top.y-t*dy;residual=Math.hypot(residualX,residualY);}
     d.pairs.push({time:performance.now(),tick:model?.tick,holder:id,victim:h.grabbedPlayerId,state:h.state,move:h.currentMoveId,frame:h.stateFrame,facing:h.facing,victimState:v?.state,residual,residualX,residualY,victimRootY:renderers.get(h.grabbedPlayerId)?.getArtDiagnostics().bodyY,holderArt:renderers.get(id)?.getArtDiagnostics(),victimArt:renderers.get(h.grabbedPlayerId)?.getArtDiagnostics()});
   }
  }
  app.render();
  const c=w.client,raw=c?.getLatestSnapshot();
  d.frames.push({time:performance.now(),cost:performance.now()-begin,tick:mode==='local'?w.local?.practiceTick:w.presentedTick,modelTick:c?.canonicalPilot?.model?.tick,committed:raw?.tick,players:[...s.players.values()].map((p:any)=>({id:p.id,presentedTick:c?.canonicalPilot?.presentationTick(p.id),presentedFraction:c?.canonicalPilot?.presentationFraction(p.id),slot:p.slotIndex,x:p.x,y:p.y,state:p.state,frame:p.stateFrame,move:p.currentMoveId,percent:p.percent,stocks:p.stocks,facing:p.facing,poseCue:p.pairedPose,releaseCue:p.pairedRelease,hitlag:p.hitlagFramesRemaining,shield:p.isShielding,shieldHealth:p.shieldHealth,shieldReaction:p.shieldReaction,grabbing:p.isGrabbing,victim:p.grabbedPlayerId,...(combat?{drawing:renderers.get(p.id)?.getArtDiagnostics()}:{}),art:(renderers.get(p.id) as any)?.fullBodyPilot?.sprite.visible})),raw:raw?Object.values(raw.players).map((p:any)=>({slot:p.slotIndex,state:p.state,percent:p.percent})):[]});
  if(combat&&model)lastDrawn={time:performance.now(),model,tick:w.presentedTick,players:[...s.players.values()].map((p:any)=>({id:p.id,slot:p.slotIndex,x:renderers.get(p.id)!.container.x,y:renderers.get(p.id)!.container.y,state:p.state,move:p.currentMoveId}))};
  if(d.frames.length>8000)d.frames.splice(0,1000);
 };
 if(mode==='local'){
  const human=new LocalPlayerController({playerId:'local-p1',slotIndex:0,keymap:DEFAULT_KEYMAP_P1});
  const dummy={playerId:'local-p2',slotIndex:1,setTick:()=>{},pollInput:()=>null,destroy:()=>{}};
  const local=new LocalMatch([human,dummy],{'local-p1':characters[0],'local-p2':characters[1]},'stage1',true);w.local=local;
  local.onSnapshot=s=>render({players:new Map(Object.entries(s.players)),matchPhase:s.matchPhase});local.start();w.ready=true;return;
 }
 const prepared=new Set<number>();
 const client=new GameClient({serverUrl:url,canonicalInputPilot:true,onRenderState:render,onHitEvents:(hits,players)=>{
  d.effects+=hits.length;
  if(combat)for(const hit of hits){
   const time=performance.now(),victim=renderers.get(hit.defenderId),holder=renderers.get(hit.attackerId),isThrow=['FORWARD_THROW','BACK_THROW','UP_THROW','DOWN_THROW'].includes(hit.moveId);
   d.playedEffects.push({time,...hit,shown:players.get(hit.defenderId),pairedPoseTriggered:(isThrow||hit.moveId==='PUMMEL')&&players.get(hit.defenderId)?.poseTimelineTick===undefined,ownerShown:players.get(hit.attackerId),beforeArt:victim?.getArtDiagnostics()});
   if((isThrow||hit.moveId==='PUMMEL')&&players.get(hit.defenderId)?.poseTimelineTick===undefined){if(isThrow)holder?.startThrowRelease(hit.moveId);victim?.startGrabReaction(hit.moveId,players.get(hit.attackerId)?.facing??1,hit.attackerId);}
   if(hit.presentation?.contactVisuals!==false)victim?.startHitFlash();
  }
 },onMatchPhaseChange:phase=>w.phase=phase,onRoomCreated:()=>{},onPlayerJoined:()=>{},onCharacterSelectStart:()=>w.selecting=true,onSelectionState:s=>{if(s.preparation&&!prepared.has(s.preparation.id)){prepared.add(s.preparation.id);client.markStagePrepared(s.preparation.id);}},onConnected:()=>w.connected=true,onRoomJoinError:e=>w.errors.push(e)});
 w.client=client;const c=client as any,pilot=c.canonicalPilot;
 // Private experiment only: all interacting actors use one historical tick.
 // Always reconcile the live head first; never delay authoritative stocks/results.
 d.presentationDelay=presentationDelay;d.historyFallbacks=0;
 const immediate=pilot.renderState.bind(pilot);
 pilot.renderState=()=>{
  const live=immediate(),model=pilot.model;w.presentedTick=model?.tick;
  if(!live||!model||!presentationDelay)return live;
  const tick=model.tick-presentationDelay,anchor=model.checkpointAt(tick);
  if(!anchor){d.historyFallbacks++;return live;}
  const snapshot={...model.snapshot(),tick,players:anchor.simulation.data.state.players};
  const fields=pilot.poses?.project(snapshot,pilot.committed.tick,(t:number)=>model.eventsAt(t),(t:number)=>model.checkpointAt(t)?.simulation.data.state.players);
  for(const [id,p]of Object.entries(snapshot.players) as [string,any][]){Object.assign(p,fields?.get(id));p.stocks=live.players.get(id)?.stocks??p.stocks;}
  w.presentedTick=tick;return {...live,players:new Map(Object.entries(snapshot.players))};
 };

 if(combat){
  c.socket.onAny((event:string,bytes:any)=>{if(event==='canonical:events')d.wireEffects.push(packet(bytes));});
  const effects=pilot.effects.bind(pilot);pilot.effects=(bytes:any)=>{const p=packet(bytes);d.effectPackets.push(p);if(pilot.model){const model=pilot.model;retention.capture(model,p.epoch,'confirmation',performance.now(),p);
    if(d.missingContactReplay.length<4&&p.hits.some((h:any)=>h.defenderId===c.myPlayerId&&!model.eventsAt(p.tick)?.hits.some((e:any)=>e.attackerId===h.attackerId&&e.defenderId===h.defenderId&&e.moveId===h.moveId))){
     const base=model.checkpointAt(model.confirmedTick),commands=[];
     if(base){for(let t=model.confirmedTick+1;t<=model.tick;t++)for(const id of Object.keys(model.snapshot().players)){const command=model.inputAt(id,t);if(command)commands.push(command);}d.missingContactReplay.push({packet:p,head:model.tick,base:encodeCheckpointGraph(base),commands,headState:encodeCheckpointGraph(model.checkpoint())});}
    }
   }return effects(bytes);};
 }
 const send=c.sendInput.bind(c);c.sendInput=(input:any)=>{d.inputs.push({time:performance.now(),...input});return send(input);};
 c.socket.on('canonical:command',(bytes:any)=>{const command=decode(bytes) as any;d.commandRelays.push({time:performance.now(),tick:command.tick,playerId:command.playerId,pressed:command.input.pressed,held:command.input.held,receivedHead:pilot.model?.tick});if(command.playerId===c.myPlayerId)d.accepted.push({time:performance.now(),tick:command.tick,seq:command.seq});});
 c.socket.on('game:state',()=>{const s=c.getLatestSnapshot();if(s)d.settled.push({time:performance.now(),tick:s.tick,seq:s.lastConfirmedSeq[c.myPlayerId]});});
 const request=pilot.request.bind(pilot);pilot.request=async(event:string,data:any)=>{if(event==='canonical:resync')d.rejections.push({time:performance.now(),reason:pilot.lastResyncReason,head:pilot.model?.tick,dirty:pilot.model?.dirty,confirmed:pilot.model?.confirmedTick,bases:[...(pilot.model?.checkpoints?.keys()??[])].slice(0,2)});return request(event,data);};
 const capture=(method:string,fn:()=>any)=>{const model=pilot.model;if(!model)return fn();const before=model.snapshot(),tick=model.tick;retention.capture(model,pilot.offer?.epoch,method+':before',performance.now());const result=fn();retention.capture(model,pilot.offer?.epoch,method+':after',performance.now());const after=model.snapshot();if(tick===model.tick){const max=Math.max(...Object.keys(before.players).map(id=>Math.hypot(after.players[id].x-before.players[id].x,after.players[id].y-before.players[id].y)));if(max>0.01)d.corrections.push({time:performance.now(),method,tick,max});}return result;};
 const prepare=pilot.prepare.bind(pilot);pilot.prepare=(input:any,...args:any[])=>{
   const model=pilot.model;if(model&&!model.reviewPatched){model.reviewPatched=true;const authoritative=model.reconcileAuthoritative.bind(model);model.reconcileAuthoritative=(anchor:any,revision:number,discard=false)=>{const head=model.tick,dirty=model.dirty,tick=anchor?.simulation?.data?.tick,result=authoritative(anchor,revision,discard);if(dirty!==undefined&&dirty<=tick)d.authorityHandoffs.push({time:performance.now(),head,anchorTick:tick,dirty,discard,result,budget:model.maxReplayTicks});return result;};const submit=model.submit.bind(model);model.submit=(owner:string,command:any,validationTick?:number)=>{const head=model.tick,confirmed=model.confirmedTick,result=submit(owner,command,validationTick);d.submitResults.push({time:performance.now(),owner,tick:command.tick,seq:command.seq,held:command.input?.held,pressed:command.input?.pressed,released:command.input?.released,head,confirmed,result,dirty:model.dirty,base:command.tick===undefined?false:model.checkpoints.has(command.tick-1)});return result;};const reconcile=model.reconcileInputs.bind(model);model.reconcileInputs=()=>model.dirty===undefined?reconcile():capture('batched-commands',reconcile);}
   return prepare(input,...args);
 };
 const authority=pilot.authority.bind(pilot);pilot.authority=(data:any)=>{const before=pilot.metrics.authorities,result=capture('authority',()=>authority(data));if(pilot.metrics.authorities>before){const settled=c.getLatestSnapshot();if(settled)d.settled.push({time:performance.now(),tick:settled.tick,seq:settled.lastConfirmedSeq[c.myPlayerId],source:'canonical'});}return result;};
 w.holdAuthority=(ms:number)=>{d.heldPackets=0;const until=performance.now()+ms;for(const event of ['canonical:authority']){const listeners=[...c.socket.listeners(event)];for(const listener of listeners){c.socket.off(event,listener);const delayed=(...args:any[])=>{const remaining=until-performance.now();if(remaining>0){d.heldPackets++;setTimeout(()=>listener(...args),remaining);}else listener(...args);};c.socket.on(event,delayed);}}};
 // Preserve Socket.IO ordering while varying delivery times. Control/handshake packets are unchanged.
 if(jitter){const pattern=[0,35,80,15,120,40],last=new Map<string,number>(),counts=new Map<string,number>();
  const fifo=new OrderedDelayQueue(),laneOrders=new Map<string,number>();
  const schedule=(path:string,base:number,fn:()=>void)=>{const countKey=path.startsWith('down:')?'down':path,count=counts.get(countKey)??0;counts.set(countKey,count+1);const delay=base===-1?0:base+pattern[(count+seat)%pattern.length]+(count%43===42?90:0);fifo.send(path,delay,fn);};
  const emit=c.socket.emit.bind(c.socket);c.socket.emit=(event:string,...args:any[])=>{
   if(event!=='canonical:input')return emit(event,...args);
   const command=decode(args[0]) as any,sampledAt=performance.now(),serverAtSample=pilot.clock?.serverTarget(sampledAt);
   const sampleLead=serverAtSample===undefined?undefined:command.tick-serverAtSample;
   const callerAck=typeof args.at(-1)==='function'?args.pop():undefined;
   // Socket.IO consumes timeout flags synchronously in emit. Preserve them for
   // the delayed wire send instead of leaking them into unrelated control traffic.
   const timeoutMs=c.socket.flags?.timeout;c.socket.flags={};
   schedule('up',30,()=>{const sentAt=performance.now(),serverAtSend=pilot.clock?.serverTarget(sentAt);if(callerAck&&timeoutMs!==undefined)c.socket.timeout(timeoutMs);emit(event,...args,(...ackArgs:any[])=>{const result=callerAck?ackArgs[1]:ackArgs[0];d.commandResults.push({time:performance.now(),sampledAt,sentAt,sampleLead,sendAgeTicks:serverAtSend===undefined?undefined:serverAtSend-command.tick,queueMs:sentAt-sampledAt,tick:command.tick,seq:command.seq,pressed:command.input.pressed,held:command.input.held,...result});callerAck?.(...ackArgs);});});
   return c.socket;
  };
  for(const event of ['canonical:command','canonical:authority','canonical:events']){const listeners=[...c.socket.listeners(event)];for(const listener of listeners)c.socket.off(event,listener);c.socket.on(event,(...args:any[])=>{const receivedAt=performance.now(),path=delivery==='shared'?'down':'down:'+event,order=(laneOrders.get(path)??0)+1;laneOrders.set(path,order);const base=delivery==='fast-command'&&event==='canonical:command'?-1:event==='canonical:authority'?70:30;schedule(path,base,()=>{d.deliveryPackets.push({event,lane:path,order,receivedAt,deliveredAt:performance.now()});for(const listener of listeners)listener(...args);});});}
 }
 w.reviewStatus=()=>({mode:pilot.mode,id:c.myPlayerId,room:c.myRoomCode,paused:c.isPaused,tick:pilot.model?.tick,authorities:pilot.metrics.authorities,commands:pilot.metrics.commands,heldPackets:d.heldPackets??0,needsResync:pilot.model?.needsResync,resyncs:pilot.metrics.resyncs,hardRecoveries:pilot.metrics.hardRecoveries,commandRetry:{...pilot.commandRetry.metrics,pending:pilot.commandRetry.size},pacingWaits:pilot.metrics.pacingWaits,unissuedSlots:pilot.metrics.unissuedSlots,nextTick:pilot.clock?.tick,confirmedTick:pilot.model?.confirmedTick,phase:w.phase,art:art.packing,reasons:d.rejections.slice(-5)});
 w.combatStatus=()=>{const model=pilot.model;return {status:w.reviewStatus(),players:model?Object.values(model.snapshot().players).map((p:any)=>({id:p.id,slot:p.slotIndex,x:p.x,y:p.y,facing:p.facing,state:p.state,frame:p.stateFrame,move:p.currentMoveId,percent:p.percent,grabbing:p.isGrabbing,victim:p.grabbedPlayerId})):[]};};
 w.ready=true;
};
