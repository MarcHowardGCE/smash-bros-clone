/** Actual Chromium versus Node replay; no production website/server mutation. */
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{createRequire}=require('node:module');
const root=path.resolve(__dirname,'../..'),out=path.join(root,'test-results-simulation-replay');
const clientRequire=createRequire(path.join(root,'apps/client/package.json'));
const {chromium}=require('@playwright/test');
(async()=>{
  const vite=await import(pathToFileURL(clientRequire.resolve('vite')).href);const build=vite.build??vite.default.build;
  const {GameEngine}=await import(pathToFileURL(path.join(root,'packages/engine/dist/simulation/GameEngine.js')).href);
  const {encodeCheckpoint,decodeCheckpoint,checkpointFingerprint}=await import(pathToFileURL(path.join(root,'packages/engine/dist/checkpointCodec.js')).href);
  const {INPUT_BITS:B,PlayerStateEnum:S,getCharacterStats}=await import(pathToFileURL(path.join(root,'packages/shared/dist/index.js')).href);
  fs.mkdirSync(out,{recursive:true});
  await build({configFile:false,envDir:false,publicDir:false,root,logLevel:'warn',build:{outDir:path.join(out,'bundle'),emptyOutDir:true,lib:{entry:path.join(__dirname,'simulation-replay.browser.ts'),formats:['es'],fileName:()=> 'replay.js'}}});
  const server=http.createServer((req,res)=>{if(req.url==='/replay.js'){res.setHeader('Content-Type','text/javascript');res.end(fs.readFileSync(path.join(out,'bundle/replay.js')));}else{res.setHeader('Content-Type','text/html');res.end('<script type="module" src="/replay.js"></script>');}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;const report={date:new Date().toISOString(),method:'Compiled shared engine, Node versus actual installed Chrome; exact per-tick full checkpoint representation',node:process.version,cases:[],errors:[]};
  try{
    browser=await chromium.launch({channel:process.env.ETH_AUDIT_CHANNEL==='bundled'?undefined:(process.env.ETH_AUDIT_CHANNEL||'chrome'),headless:true});
    report.browser=browser.version();const page=await browser.newPage();page.on('pageerror',e=>report.errors.push(e.message));
    await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>typeof window.replaySimulation==='function');
    const fighters=['all-rounder','abe-lincoln','swift','moonshine','hulk-hoagie','mr-wrong','loopy','mrs-tasselbottom','zane-corvo','velvet-reply'];
    for(const fighter of fighters)for(const seats of [2,3,4]){
      const ids=['a','b','c','d'].slice(0,seats),engine=new GameEngine({playerIds:ids,characterIds:{a:fighter}});
      const initial=engine.createCheckpoint();
      for(const [i,id]of ids.entries())Object.assign(initial.data.state.players[id],{x:500+i*35,y:500-getCharacterStats(initial.data.state.players[id].characterId).hurtboxRadius,
        vx:0,vy:0,isGrounded:true,state:S.IDLE,stateFrame:0,isInvincible:false,invincibilityFrames:0,artCue:undefined});
      engine.restoreCheckpoint(initial);
      const frames=Array.from({length:180},(_,tick)=>ids.map((id,i)=>{
        const phase=(tick+i*17)%180;
        const held=phase<25?B.RIGHT:phase<50?B.LEFT:phase<80?B.SHIELD:0;
        const pressed=phase===85?B.JUMP:phase===100||phase===130?B.ATTACK:phase===155?B.GRAB:0;
        return [id,{playerId:id,tick,seq:tick,held:held|pressed,pressed,released:phase===86?B.JUMP:0}];
      }));
      const expected=[];for(const frame of frames){engine.tickGame(new Map(frame));expected.push(checkpointFingerprint(engine.createCheckpoint()));}
      const actual=await page.evaluate(({wire,frames})=>window.replaySimulation(wire,frames),{wire:encodeCheckpoint(initial),frames});
      assert.equal(actual.fingerprints.length,expected.length);
      for(let t=0;t<expected.length;t++)assert.equal(actual.fingerprints[t],expected[t],`${fighter}/${seats} diverged at tick ${t}`);
      // Browser-produced state must also restore back into Node exactly.
      engine.restoreEncodedCheckpoint(actual.final);assert.equal(checkpointFingerprint(engine.createCheckpoint()),expected.at(-1));
      report.cases.push({fighter,seats,ticks:frames.length,exact:true,browserToNodeRestore:true});
    }
    assert.deepEqual(report.errors,[]);report.passed=true;
  }catch(error){report.passed=false;report.failure=String(error.stack||error);throw error;}
  finally{fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');await browser?.close();await new Promise(resolve=>server.close(resolve));}
  console.log(JSON.stringify({passed:report.passed,cases:report.cases.length,ticks:report.cases.reduce((n,c)=>n+c.ticks,0),browser:report.browser}));
})().catch(error=>{console.error(error);process.exitCode=1;});
