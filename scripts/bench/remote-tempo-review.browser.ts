import {Application,Container,Graphics,Text} from '../../apps/client/node_modules/pixi.js';
import {GameEngine} from '../../packages/engine/src/simulation/GameEngine.js';
import {RemoteRecovery} from '../../apps/client/src/network/RemoteRecovery.js';
import {RemotePresentation} from '../../apps/client/src/network/RemotePresentation.js';
import {FighterRenderer} from '../../apps/client/src/renderer/FighterRenderer.js';
import {preloadFullBodyPilot} from '../../apps/client/src/renderer/fullbody/FullBodyPilot.js';
const w=window as any;w.ready=false;
(async()=>{
 const app=new Application();await app.init({width:1920,height:900,background:0x161d29,preference:'webgl',antialias:true});document.body.appendChild(app.canvas);app.ticker.stop();
 const engine=new GameEngine({playerIds:['a','b','observer'],characterIds:{a:'zane-corvo',b:'velvet-reply',observer:'all-rounder'}}),initial=engine.createCheckpoint();
 for(const [id,p]of Object.entries(initial.data.state.players))Object.assign(p,{x:id==='a'?415:id==='b'?865:230,y:id==='a'?322:472,vx:0,vy:0,state:'IDLE',stateFrame:0,isGrounded:true,isInvincible:false,invincibilityFrames:0,respawnTimer:0});
 engine.restoreCheckpoint(initial);const history=new Map<number,any>([[0,structuredClone(engine.getSnapshot(0,{}))]]);
 for(let t=1;t<=100;t++){engine.tickGame(new Map(['a','b','observer'].map(id=>[id,{playerId:id,tick:t,seq:t-1,held:id==='a'&&t>=10&&t<22?8:0,pressed:id==='a'&&t===10?8:0,released:0}])));history.set(t,structuredClone(engine.getSnapshot(0,{})));}
 w.reviewDebug=[0,10,15,20,24,25].map(t=>({t,player:history.get(t).players.a}));
 const sample=(t:number)=>history.has(t)?structuredClone(history.get(t).players):undefined;
 const assets=await preloadFullBodyPilot(true,['zane-corvo'],false,true);if(!assets)throw Error('Missing shipped atlas');
 const renderers:FighterRenderer[]=[],markers:Graphics[]=[],labels:Text[]=[];
 for(let side=0;side<2;side++){
  const title=new Text({text:side?'1.5x + safe sub-tick positions':'2x discrete locomotion reference',style:{fill:0xffeccb,fontSize:30}});title.position.set(side*960+30,22);app.stage.addChild(title);
  const world=new Container();world.scale.set(1.4);world.position.set(side*960+480-415*1.4,260-322*1.4);app.stage.addChild(world);
  const mask=new Graphics().rect(side*960+20,80,920,690).fill(0xffffff);app.stage.addChild(mask);world.mask=mask;
  world.addChild(new Graphics().rect(190,500,900,20).fill(0xc8a260).rect(300,350,200,10).fill(0x778daa));
  const r=new FighterRenderer(world,0,'zane-corvo',{fullBodyPilot:assets,dojoArtId:'zane-corvo'});renderers.push(r);
  const marker=new Graphics();world.addChild(marker);markers.push(marker);
  const label=new Text({text:'',style:{fill:0xd6e9ff,fontSize:24}});label.position.set(side*960+30,790);app.stage.addChild(label);labels.push(label);
 }
 let recovery:RemoteRecovery,presentation:RemotePresentation,index=-1,reference=0,rows:any[]=[],mode='far';
 w.begin=(name:string)=>{mode=name;recovery=new RemoteRecovery();presentation=new RemotePresentation();index=-1;reference=0;rows=[];const prior={...history.get(24),players:structuredClone(initial.data.state.players)};recovery.project(prior,'observer',()=>undefined,()=>undefined);presentation.project(prior.players,24,'observer',()=>undefined,0);};
 w.frame=(n:number)=>{
  if(n!==index+1)throw Error('Review frames must be sequential');index=n;const head=25+n,live=structuredClone(history.get(head));if(mode==='approach'&&n>=2)live.players.observer.x=230+Math.min(200,(n-1)*15);
  const priorAborts=recovery.metrics.aborts,local=structuredClone(live.players.observer),tick=recovery.project(live,'observer',sample,()=>undefined),selected=sample(tick)!;selected.observer=local;
  if(recovery.metrics.aborts>priorAborts)presentation.clear();
  presentation.project(selected,tick,'observer',sample,n*1000/60);recovery.blend(selected,'observer',sample);
  if(n===0)reference=tick;else reference=Math.min(head,reference+2);if(mode==='approach'&&Math.hypot(live.players.a.x-local.x,live.players.a.y-local.y)<180)reference=head;
  const left=sample(reference)!.a,right=selected.a;renderers[0]!.update({...left,poseTimelineTick:reference});renderers[1]!.update({...right,poseTimelineTick:tick});
  for(let i=0;i<2;i++){markers[i]!.clear().circle(local.x,local.y,12).fill(0x66bfff);labels[i]!.text='head '+head+' · source '+(i?tick+' + '+recovery.fractionFor('a'):reference)+' · y '+(i?right.y:left.y).toFixed(2)+(mode==='approach'?' · local approaches':'');}
  app.render();rows.push({n,head,localX:local.x,localUnchanged:selected.observer.x===live.players.observer.x,left:{tick:reference,y:left.y,drawnY:renderers[0]!.container.y},right:{tick,fraction:recovery.fractionFor('a'),y:right.y,drawnY:renderers[1]!.container.y},metrics:{...recovery.metrics}});
  return rows.at(-1);
 };
 w.result=()=>{if(recovery.metrics.drops!==1)throw Error('Drop review did not exercise historical recovery');return {mode,rows,metrics:{...recovery.metrics},maxStep:[0,1].map(side=>Math.max(0,...rows.slice(1).map((r,i)=>Math.abs((side?r.right:r.left).y-(side?rows[i].right:rows[i].left).y))))};};w.ready=true;
})().catch(e=>{w.failure=String(e.stack||e);});
