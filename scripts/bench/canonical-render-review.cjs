const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'),{pathToFileURL}=require('node:url'),{chromium}=require('@playwright/test');
const root=path.resolve(__dirname,'../..'),out=path.join(root,'test-results-canonical-review');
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
 const report={date:new Date().toISOString(),browser:browser.version(),productionChanged:false,method:'Isolated Pixi FighterRenderer with shipped atlas artwork and fixed stage; actual LocalMatch vs actual GameClient; native keyboard, 60Hz gameplay, loopback + deterministic ordered selective-packet jitter. Excludes main menu/camera/audio integration.',cases:[],errors:[]};
 const contexts=[];
 try{
  async function page(mode,seats,jitter,index){const context=await browser.newContext({viewport:{width:1280,height:720}});contexts.push(context);const page=await context.newPage();page.on('pageerror',e=>report.errors.push(e.message));await page.goto('http://127.0.0.1:'+files.address().port);await page.waitForFunction(()=>typeof window.boot==='function');const chars=['all-rounder','zane-corvo','velvet-reply','loopy'].slice(0,seats);await page.evaluate(args=>window.boot(...args),[serverUrl,mode,chars,jitter,index]);await page.waitForFunction(()=>window.ready,null,{timeout:90000});return page;}
  async function exercise(host,label){const start=await host.evaluate(()=>performance.now());
   for(let n=0;n<3;n++){
    await host.keyboard.down('Space');await host.waitForTimeout(n===0?40:70);if(n===0)await host.screenshot({path:path.join(out,label+'-takeoff.png')});await host.keyboard.up('Space');await host.waitForTimeout(180);if(n===0)await host.screenshot({path:path.join(out,label+'-rise.png')});await host.waitForTimeout(1000);
    await host.keyboard.down('KeyZ');await host.waitForTimeout(50);if(n===0)await host.screenshot({path:path.join(out,label+'-jab.png')});await host.keyboard.up('KeyZ');await host.waitForTimeout(700);
   }
   for(const key of ['ArrowRight','ArrowLeft']){await host.keyboard.down(key);await host.waitForTimeout(180);await host.keyboard.up(key);await host.waitForTimeout(350);}
   const trace=await host.evaluate(()=>window.trace);fs.writeFileSync(path.join(out,label+'-trace.json'),JSON.stringify(trace));return {start,summary:summary(trace,start)};
  }
  const local=await page('local',2,false,0);await local.waitForTimeout(300);const localRun=await exercise(local,'local');report.cases.push({name:'local baseline',...localRun});await local.context().close();
  for(const seats of (process.env.ETH_REVIEW_SEATS??'2,3,4').split(',').map(Number)){const pages=[];for(let i=0;i<seats;i++)pages.push(await page('online',seats,seats>2,i));const host=pages[0];for(const p of pages)await p.waitForFunction(()=>window.connected);
   await host.evaluate(()=>window.client.createRoom());await host.waitForFunction(()=>window.reviewStatus().room);const room=await host.evaluate(()=>window.reviewStatus().room);
   for(const p of pages.slice(1)){await p.evaluate(room=>window.client.joinRoom(room),room);await p.waitForFunction(()=>window.reviewStatus().id);}
   for(const p of pages)await p.evaluate(()=>window.client.markReady());await host.waitForFunction(()=>window.selecting);
   for(let i=0;i<seats;i++)await pages[i].evaluate(id=>new Promise(resolve=>window.client.selectCharacter(id,resolve)),['all-rounder','zane-corvo','velvet-reply','loopy'][i]);
   for(const p of pages)await p.evaluate(()=>new Promise(resolve=>window.client.confirmCharacter(resolve)));await host.evaluate(()=>new Promise(resolve=>window.client.confirmStage(resolve)));
   for(const p of pages)await p.waitForFunction(()=>window.reviewStatus().mode==='canonical'&&window.reviewStatus().tick>=60,null,{timeout:20000});
   const run=await exercise(host,'online-'+seats);const before=await Promise.all(pages.map(p=>p.evaluate(()=>window.reviewStatus())));
   // Every seat must accept native jump/attack input, not just the owner measured above.
   for(const p of pages.slice(1)){await p.keyboard.press('Space',{delay:65});await p.waitForTimeout(1100);await p.keyboard.press('KeyZ',{delay:50});await p.waitForTimeout(500);}
   await host.waitForTimeout(500);const statuses=await Promise.all(pages.map(p=>p.evaluate(()=>window.reviewStatus())));const peers=await Promise.all(pages.map(p=>p.evaluate(()=>{const d=window.trace;const edges=d.inputs.filter(i=>i.pressed&20);return {edges:edges.length,accepted:edges.filter(i=>d.accepted.some(a=>a.tick===i.tick&&a.seq===i.seq)).length,settled:edges.filter(i=>d.accepted.some(a=>a.tick===i.tick&&a.seq===i.seq)&&d.settled.some(a=>a.seq>=i.seq&&a.tick>=i.tick)).length,frames:d.frames.length,states:[...new Set(d.frames.flatMap(f=>f.players.map(p=>p.state)))],art:d.frames.filter(f=>f.players.some(p=>!p.art)).length};})));
   let recovery;
   if(seats===4){const begin=await host.evaluate(()=>window.reviewStatus());await host.evaluate(()=>window.holdAuthority(1300));await host.waitForTimeout(2300);const settled=await host.evaluate(()=>window.reviewStatus());await host.keyboard.press('KeyZ',{delay:65});await host.waitForTimeout(800);const final=await host.evaluate(()=>window.reviewStatus());recovery={begin,settled,final};report.recoveryAttempt=recovery;assert.equal(final.mode,'canonical');assert(final.tick>begin.tick);assert(final.hardRecoveries>begin.hardRecoveries);assert(final.resyncs<=settled.resyncs+1);}
   report.cases.push({name:seats+' players',jitter:seats>2,...run,before,statuses,peers,recovery});
   assert(statuses.every(s=>s.mode==='canonical'&&s.tick>before[0].tick&&!s.paused));assert(run.summary.actions.every(a=>a.shownMs!==null));assert.equal(run.summary.missingArtFrames,0);
   for(const p of pages)await p.evaluate(()=>window.client.leaveRoom());await host.waitForTimeout(100);for(const p of pages)await p.context().close();
  }
  assert.deepEqual(report.errors,[]);report.harnessCompleted=true;report.releaseGatePassed=report.cases.filter(c=>c.statuses).every(c=>c.statuses.every(s=>s.resyncs===0)&&c.summary.frameGapP95<=1000/30&&c.summary.actions.every(a=>a.shownMs!==null&&a.settledMs!==null&&a.settledMs<=500));report.passed=true;
 }catch(e){report.passed=false;report.failure=String(e.stack||e);throw e;}finally{fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));for(const c of contexts)await c.close().catch(()=>{});await browser.close();await new Promise(r=>app.io.close(r));await new Promise(r=>files.close(r));}
 console.log(JSON.stringify(report,null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
