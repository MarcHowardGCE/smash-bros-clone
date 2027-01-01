const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'),{pathToFileURL}=require('node:url'),{chromium}=require('@playwright/test');
const root=path.resolve(__dirname,'../..'),jitter=process.env.ETH_COMBAT_JITTER!=='0',out=path.join(root,jitter?'test-results-canonical-combat':'test-results-canonical-combat-loopback');
const pct=(a,p)=>a.length?[...a].sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(a.length*p))]:null;
function summary(d,start){
 const frames=d.frames.filter(f=>f.time>=start),keys=d.keys.filter(k=>k.time>=start),gaps=frames.slice(1).map((f,i)=>f.time-frames[i].time);
 const actions=keys.filter(k=>['Space','KeyZ'].includes(k.code)).map(k=>{const states=k.code==='Space'?['JUMPSQUAT','AIRBORNE','DOUBLE_JUMP']:['ATTACK','AIR_ATTACK'];const shown=frames.find(f=>f.time>=k.time&&f.players.some(p=>p.slot===0&&states.includes(p.state)));const confirmed=frames.find(f=>f.time>=k.time&&f.raw.some(p=>p.slot===0&&states.includes(p.state)));const input=d.inputs?.find(i=>i.time>=k.time&&i.time<=k.time+500&&(i.pressed&(k.code==='Space'?4:16)));
 const accepted=input&&d.accepted?.find(a=>a.seq===input.seq&&a.tick===input.tick);
 const settled=accepted&&d.settled?.find(a=>a.time>=input.time&&a.seq>=input.seq&&a.tick>=input.tick);
 return {key:k.code,shownMs:shown&&shown.time-k.time<=500?shown.time-k.time:null,confirmedMs:confirmed&&confirmed.time-k.time<=500?confirmed.time-k.time:null,tick:input?.tick,seq:input?.seq,submittedMs:input?input.time-k.time:null,acceptedMs:accepted?accepted.time-k.time:null,settledMs:settled?settled.time-k.time:null};});
 const shifts=d.corrections.filter(c=>c.time>=start).map(c=>c.max);
 return {gpu:d.gpu,frames:frames.length,frameGapP50:pct(gaps,.5),frameGapP95:pct(gaps,.95),frameGapMax:Math.max(...gaps),renderCostP95:pct(frames.map(f=>f.cost),.95),actions,actionP95:pct(actions.map(a=>a.shownMs).filter(x=>x!==null),.95),corrections:shifts.length,correctionP95:pct(shifts,.95),correctionMax:shifts.length?Math.max(...shifts):0,longTasks:d.longTasks.filter(t=>t.time>=start),missingArtFrames:frames.filter(f=>f.players.some(p=>!p.art)).length,effectCallbacks:d.effects};
}
(async()=>{
 fs.mkdirSync(out,{recursive:true});const req=createRequire(path.join(root,'apps/client/package.json')),vite=await import(pathToFileURL(req.resolve('vite')).href);
 await (vite.build??vite.default.build)({configFile:false,envDir:false,publicDir:false,root,logLevel:'warn',build:{outDir:path.join(out,'bundle'),emptyOutDir:true,lib:{entry:path.join(__dirname,'canonical-review.browser.ts'),formats:['es'],fileName:()=> 'review.js'}}});
 const {createApp}=await import(pathToFileURL(path.join(root,'apps/server/dist/createApp.js')).href),app=createApp({canonicalInputPilot:true,canonicalTimeoutMs:4000});await new Promise(r=>app.httpServer.listen(0,'127.0.0.1',r));
 const serverUrl='http://127.0.0.1:'+app.httpServer.address().port;
 const files=http.createServer((req,res)=>{const name=decodeURIComponent((req.url||'/').split('?')[0]);if(name==='/'){res.setHeader('Content-Type','text/html');res.end('<style>body{margin:0;background:#161d29;overflow:hidden}</style><script type="module" src="/review.js"></script>');return;}
  const base=/\.(m?js)$/.test(name)?path.join(out,'bundle'):path.join(root,'apps/client/public'),file=path.resolve(base,'.'+name);if(!file.startsWith(base+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',/\.json$/.test(file)?'application/json':/\.webp$/.test(file)?'image/webp':/\.png$/.test(file)?'image/png':'text/javascript');fs.createReadStream(file).pipe(res);});
 await new Promise(r=>files.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});
 const report={date:new Date().toISOString(),browser:browser.version(),productionChanged:false,jitter,method:'Actual GameClient/Pixi with native-keyboard Zane/Velvet combat and paired renderer/reaction wiring; ordered packet jitter in 2/4-client rooms. Two active fighters; extras observe. Excludes main camera/audio/HUD integration.',cases:[],errors:[]};
 const contexts=[];
 try{
  async function page(mode,seats,jitter,index){const context=await browser.newContext({viewport:{width:1280,height:720}});contexts.push(context);const page=await context.newPage();page.on('pageerror',e=>report.errors.push(e.message));await page.goto('http://127.0.0.1:'+files.address().port+'/?combat=1');await page.waitForFunction(()=>typeof window.boot==='function');const chars=['zane-corvo','velvet-reply','all-rounder','loopy'].slice(0,seats);await page.evaluate(args=>window.boot(...args),[serverUrl,mode,chars,jitter,index]);await page.waitForFunction(()=>window.ready,null,{timeout:90000});return page;}

  const checks=[];
  async function state(p){return p.evaluate(()=>window.combatStatus());}
  async function moveTo(p,x){for(let n=0;n<35;n++){const s=await state(p),self=s.players.find(q=>q.id===s.status.id);if(!self)throw Error('Missing actor');if(self.y<460){await p.keyboard.down('ArrowDown');await p.waitForTimeout(450);await p.keyboard.up('ArrowDown');continue;}const gap=x-self.x;if(Math.abs(gap)<=4)return;const key=gap>0?'ArrowRight':'ArrowLeft';await p.keyboard.down(key);await p.waitForTimeout(Math.min(160,Math.max(17,Math.abs(gap)*2)));await p.keyboard.up(key);await p.waitForTimeout(280);}throw Error('Unable to position actor with keyboard');}
  async function station(a,b,flip=false){await a.waitForTimeout(500);await moveTo(a,flip?660:630);await moveTo(b,flip?635:655);const s=await state(a),me=s.players.find(q=>q.id===s.status.id),foe=s.players.find(q=>q.id!==s.status.id&&q.slot<2);const key=foe.x>me.x?'ArrowRight':'ArrowLeft';const wanted=key==='ArrowRight'?1:-1;if(me.facing!==wanted){await a.keyboard.down(key);await a.waitForFunction(wanted=>{const s=window.combatStatus();return s.players.find(p=>p.id===s.status.id)?.facing===wanted;},wanted,{timeout:1000});await a.keyboard.up(key);}await a.waitForTimeout(500);
   // A predicted turn can be corrected after the first input relay. Check the
   // settled neutral facing before the attack instead of trusting first sight.
   for(let attempt=0;attempt<4;attempt++){
    const current=await state(a),me=current.players.find(p=>p.id===current.status.id),foe=current.players.find(p=>p.id!==current.status.id&&p.slot<2);
    const wanted=foe.x>me.x?1:-1;
    if(me.facing===wanted)return current;
    await a.keyboard.press(wanted===1?'ArrowRight':'ArrowLeft',{delay:40});await a.waitForTimeout(500);
   }
   throw Error('Unable to settle attacker facing');}

  for(const seats of (process.env.ETH_COMBAT_SEATS??'2,4').split(',').map(Number)){
   const pages=[];for(let i=0;i<seats;i++)pages.push(await page('online',seats,jitter,i));const host=pages[0];for(const p of pages)await p.waitForFunction(()=>window.connected);
   await host.evaluate(()=>window.client.createRoom());await host.waitForFunction(()=>window.reviewStatus().room);const room=await host.evaluate(()=>window.reviewStatus().room);
   for(const p of pages.slice(1)){await p.evaluate(room=>window.client.joinRoom(room),room);await p.waitForFunction(()=>window.reviewStatus().id);}
   for(const p of pages)await p.evaluate(()=>window.client.markReady());await host.waitForFunction(()=>window.selecting);
   for(let i=0;i<seats;i++)await pages[i].evaluate(id=>new Promise(resolve=>window.client.selectCharacter(id,resolve)),['zane-corvo','velvet-reply','all-rounder','loopy'][i]);
   for(const p of pages)await p.evaluate(()=>new Promise(resolve=>window.client.confirmCharacter(resolve)));await host.evaluate(()=>new Promise(resolve=>window.client.confirmStage(resolve)));
   for(const p of pages)await p.waitForFunction(()=>window.reviewStatus().mode==='canonical'&&window.reviewStatus().tick>=60,null,{timeout:20000});
   if(seats===4){await moveTo(pages[2],230);await moveTo(pages[3],1050);}
   const start=await host.evaluate(()=>performance.now()),caseChecks=[];
   for(let role=0;role<2;role++){const a=pages[role],b=pages[1-role];
    for(let i=0;i<3;i++){await station(a,b,role===1);const before=await state(a),defender=before.players.find(p=>p.slot===1-role);await a.keyboard.press('KeyZ',{delay:55});await a.waitForTimeout(700);const after=await state(a),damaged=after.players.find(p=>p.slot===1-role);caseChecks.push({kind:'hit',holder:role,facing:before.players.find(p=>p.slot===role).facing,connected:damaged.percent>defender.percent});}
    await station(a,b,role===1);const initial=await state(b),defender=initial.players.find(p=>p.slot===1-role);await b.keyboard.down('ShiftLeft');await b.waitForTimeout(300);
    for(let i=0;i<2;i++){await a.keyboard.press('KeyZ',{delay:55});await a.waitForTimeout(600);}
    const guarded=await state(b);await b.keyboard.up('ShiftLeft');await b.waitForTimeout(450);caseChecks.push({kind:'shield',holder:role,damageBefore:defender.percent,damageAfter:guarded.players.find(p=>p.slot===1-role).percent});
    for(const direction of ['forward','back','up','down']){
     await station(a,b,role===1);await a.keyboard.press('KeyC',{delay:45});
     await a.waitForFunction(()=>{const s=window.combatStatus();return s.players.some(p=>p.id===s.status.id&&p.grabbing&&p.victim);},null,{timeout:2000});
     await a.waitForTimeout(80);await a.screenshot({path:path.join(out,seats+'p-'+role+'-'+direction+'-hold.png')});
     await a.keyboard.press('KeyZ',{delay:40});await a.waitForTimeout(100);await a.waitForFunction(()=>{const s=window.combatStatus();return s.players.some(p=>p.id===s.status.id&&p.grabbing&&p.victim&&p.state==='GRAB_HOLDING');},null,{timeout:1600});
     const held=await state(a),owner=held.players.find(p=>p.id===held.status.id);if(!owner.grabbing||!owner.victim)throw Error('Hold ended before throw');
     const key=direction==='up'?'ArrowUp':direction==='down'?'ArrowDown':(direction==='forward'?owner.facing:-owner.facing)>0?'ArrowRight':'ArrowLeft';
     const contactStart=await a.evaluate(()=>performance.now());await a.keyboard.down(key);await a.waitForTimeout(50);await a.keyboard.up(key);await a.waitForFunction(()=>{const s=window.combatStatus();return s.players.some(p=>p.id===s.status.id&&p.move?.endsWith('_THROW'));},null,{timeout:1200});await a.waitForTimeout(130);await a.screenshot({path:path.join(out,seats+'p-'+role+'-'+direction+'-release.png')});await a.keyboard.up(key);
     const expectedMove=direction==='forward'?'FORWARD_THROW':direction==='back'?'BACK_THROW':direction==='up'?'UP_THROW':'DOWN_THROW';
     await a.waitForFunction(({since,move})=>window.trace.playedEffects.some(e=>e.time>=since&&e.moveId===move&&e.attackerId===window.reviewStatus().id),{since:contactStart,move:expectedMove},{timeout:3000});
     await a.waitForTimeout(700);
     caseChecks.push({kind:'throw',holder:role,direction,facing:owner.facing});
    }
   }
   await host.waitForTimeout(1000);const statuses=await Promise.all(pages.map(p=>state(p)));const traces=await Promise.all(pages.map(p=>p.evaluate(()=>window.trace)));
   const {analyze}=require('./canonical-combat-analysis.cjs');const summaries=traces.map((d,index)=>analyze(d,index,start+(traces[0].origin-d.origin)));
   for(let i=0;i<summaries.length;i++)summaries[i].authorityHandoffs=traces[i].authorityHandoffs;report.cases.push({seats,checks:caseChecks,statuses:statuses.map(s=>s.status),summaries});for(let i=0;i<seats;i++)fs.writeFileSync(path.join(out,seats+'p-seat'+i+'-trace.json'),JSON.stringify(traces[i]));
   for(const p of pages)await p.evaluate(()=>window.client.leaveRoom());await host.waitForTimeout(100);for(const p of pages)await p.context().close();
   assert(caseChecks.filter(c=>c.kind==='hit').every(c=>c.connected),'A planned jab missed');assert(summaries.every(s=>s.playedCount===26&&s.uniquePacketHits===26&&s.unmatchedCallbacks===0&&s.pairFrames>0),'Missing or duplicate effects/pair coverage');for(const summary of summaries)for(const move of ['FORWARD_THROW','BACK_THROW','UP_THROW','DOWN_THROW'])assert.equal(summary.effects.filter(e=>e.move===move).length,2);assert(caseChecks.filter(c=>c.kind==='shield').every(c=>c.damageBefore===c.damageAfter),'Shield damage leaked');assert(statuses.every(s=>s.status.resyncs===0),'Combat resync');assert(summaries.every(s=>s.deliveryOrdering.overtakes===0),'Injected packet order violated');
  }
  assert.deepEqual(report.errors,[]);report.pairedPoseFixPassed=report.cases.every(c=>c.summaries.every(s=>s.poseRestartsAfterMove===0&&s.idleReactionFrames===0)&&c.summaries.slice(0,2).every(s=>s.timelineReactionFrames>0));report.presentationSignoffPassed=report.pairedPoseFixPassed&&report.cases.every(c=>c.summaries.every(s=>s.hitlagFrames>0));report.passed=true;
 }catch(e){report.passed=false;report.failure=String(e.stack||e);for(let i=0;i<contexts.length;i++){const page=contexts[i].pages()[0];if(page)try{const d=await page.evaluate(()=>window.trace);if(d)fs.writeFileSync(path.join(out,'failure-seat'+i+'.json'),JSON.stringify(d));}catch{}}throw e;}finally{fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));for(const c of contexts)await c.close().catch(()=>{});await browser.close();await new Promise(r=>app.io.close(r));await new Promise(r=>files.close(r));}
 console.log(JSON.stringify({passed:report.passed,cases:report.cases.length,errors:report.errors}));
})().catch(e=>{console.error(e);process.exitCode=1;});
