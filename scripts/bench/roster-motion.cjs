function scene(name,id,face) {
  const engine = new GameEngine({stageId:'stage1',playerIds:['a','b'],characterIds:{a:id,b:'all-rounder'}});
  const {a,b} = engine.state.players, floor=500, radius=stats[id].hurtboxRadius;
  const edge=face===1?190:1090, dir=face===1?B.RIGHT:B.LEFT, back=face===1?B.LEFT:B.RIGHT;
  for(const p of [a,b]) Object.assign(p,{
    x:p===a?640:640+390*face, y:floor-stats[p.characterId].hurtboxRadius, vx:0,vy:0,
    facing:p===a?face:-face,isGrounded:true,state:'IDLE',stateFrame:0,
    isInvincible:false,invincibilityFrames:0,artCue:null,artCueFrame:0,
  });
  if(name==='drop') Object.assign(a,{x:640-300*face,y:350-radius});
  if(name==='held') b.x=640+32*face;
  if(name==='hurt') {b.x=640+35*face;a.percent=24;}
  if(name==='hang'||name==='trump'||name==='climb'){
    Object.assign(a,{x:edge-face*35,y:520,vy:1,isGrounded:false,state:'AIRBORNE'});
  }
  if(name==='special') Object.assign(a,{y:115,vy:-3,isGrounded:false,state:'AIRBORNE'});
  if(name==='respawn')Object.assign(a,{x:640,y:830,isGrounded:false,state:'AIRBORNE'});
  let prev={a:0,b:0};
  function pad(playerId,held,tick){
    const last=prev[playerId];prev[playerId]=held;
    return {playerId,tick,seq:tick+1,held,pressed:held&~last,released:last&~held};
  }
  return t=>{
    const at=key=>t===key, range=(u,v)=>t>=u&&t<v;
    let input=0, foe=0;
    if(name==='run') input=range(12,29)?dir:range(53,71)?back:range(71,91)?dir:0;
    if(name==='fast')input=range(4,19)?B.JUMP:at(33)?B.DOWN:0;
    if(name==='jump') input=range(8,32)?B.JUMP:0;
    if(name==='double') input=range(5,19)||at(27)?B.JUMP:at(57)?B.DOWN:0;
    if(name==='attack') input=at(5)?B.ATTACK:at(31)?dir|B.ATTACK:at(65)?dir|B.ATTACK|B.SHIELD:0;
    if(name==='defense') input=range(4,36)?B.SHIELD:range(56,59)?B.SHIELD|dir:at(97)?B.DOWN|B.SHIELD:0;
    if(name==='drop') input=range(5,10)?B.DOWN:0;
    if(name==='special') input=at(1)?B.UP|B.SPECIAL:0;
    if(name==='held' && at(5)) foe=B.GRAB;
    if(name==='hurt'){
      input=at(13)?B.ATTACK:0;
      foe=at(0)?B.ATTACK|B.SHIELD|back:0;
    }
    if(name==='hang') input=at(48)?B.DOWN:0;
    if(name==='climb') input=at(20)?dir:0;
    if(name==='trump'&&at(25))Object.assign(engine.state.players.b,{x:edge-face*35,y:520,vy:1,isGrounded:false,state:'AIRBORNE',facing:face});
    const {a:p,b:holder}=engine.tickGame(new Map([['a',pad('a',input,t)],['b',pad('b',foe,t)]])).players;
    if(name==='held' && holder.grabbedPlayerId==='a')return {...p,grabFacing:holder.facing,grabOwner:{
      characterId:holder.characterId,state:holder.state,frame:holder.stateFrame,move:holder.currentMoveId,
      dx:(p.x-holder.x)*holder.facing,dy:p.y-holder.y,facing:holder.facing,
    }};
    return p;
  };
}

async function review({scenes,record}) {
  const {Application,Container,Graphics,Text,FighterRenderer,preloadFullBodyPilot,KOPresentation,
    GameEngine,stats,B,scene}=await import('/src/roster-motion-review.js');
  const ids=Object.keys(stats);
  const app=new Application();
  await app.init({width:1280,height:720,autoStart:false,preference:'webgl',background:0x141729,antialias:false});
  document.body.append(app.canvas);
  const cast=[];
  const sets=await Promise.all([
    preloadFullBodyPilot(false,ids.slice(0,3),true,true),
    ...[['moonshine','hulk-hoagie'],['mr-wrong','loopy','mrs-tasselbottom'],['zane-corvo','velvet-reply']]
      .map(group=>preloadFullBodyPilot(true,group,false,true))
  ]);
  const assets={...sets[0],characters:Object.assign({},...sets.map(s=>s.characters))};
  const label=(text,y,size,color)=>{
    const tag=new Text({text,style:{fontFamily:'Arial',fontSize:size,fill:color,fontWeight:'bold'}});
    tag.position.set(10,y);return tag;
  };
  for(const [i,id] of ids.entries()){
    const panel=new Container(), camera=new Container(),floor=new Graphics(),overlay=new Container();
    panel.position.set(i%5*256,Math.floor(i/5)*360);
    app.stage.addChild(panel);
    const bg=new Graphics().rect(1,1,254,358).fill(i%2?0x202b41:0x291f38);
    const mask=new Graphics().rect(1,42,254,283).fill(0xffffff);
    const clip=label('',331,14,0xa3e4e0);
    panel.addChild(bg,mask,camera,overlay,label(id,10,17,0xf8d17c),clip);
    camera.mask=mask;overlay.mask=mask;
    camera.addChild(floor);
    overlay.position.set(0,100);overlay.scale.set(.2);
    const world=new Container();
    overlay.addChild(world);
    const ko=new KOPresentation(world,overlay,assets);
    cast.push({id,camera,floor,clip,ko,overlay,i});
  }
  let encoder,fail,packets=[],pending=[],frames=0;
  if(record){
    encoder=new VideoEncoder({
      output(c){
        const bytes=new Uint8Array(c.byteLength);c.copyTo(bytes);
        let s='';for(let j=0;j<bytes.length;j+=16384)s+=String.fromCharCode(...bytes.subarray(j,j+16384));
        packets.push(btoa(s));
        if(packets.length===30)pending.push(window.writeVideo(packets.splice(0)));
      },error(e){fail=e;}
    });
    encoder.configure({codec:'vp8',width:1280,height:720,bitrate:7000000,framerate:60,latencyMode:'realtime'});
  }
  const rows=[],cuts=[];
  for(const face of [1,-1])for(const [name,count] of Object.entries(scenes)){
    const isKO=['launch','screen','star'].includes(name);
    const ledge=['hang','climb','trump'].includes(name);
    const result=['win','lose'].includes(name)?name:undefined;
    const zoom=ledge?1.09:['idle','run','attack','defense','win','lose'].includes(name)?1.6:1.03;
    const edge=face===1?190:1090;
    const start=frames;
    for(const c of cast){
      c.ko.clear();
      c.renderer?.container.destroy({children:true});
      c.renderer=new FighterRenderer(c.camera,0,c.id,{fullBodyPilot:assets,dojoArtId:c.i<3?undefined:c.id});
      c.camera.visible=!isKO;c.overlay.visible=isKO;
      c.next=scene(name,c.id,face);
      c.floor.clear().rect(ledge?(face===1?edge:edge-1600):-150,500,1600,5).fill(0xd89457);
      if(name==='drop')c.floor.rect(155,350,1000,3).fill(0x73a6af);
      c.camera.scale.set(zoom);
    }
    const begin=performance.now();
    for(let t=0;t<count;t++){
      if(record)await new Promise(requestAnimationFrame);
      for(const {id,next,renderer,camera,clip,ko,i} of cast){
        if(isKO){
          const side=name==='launch';
          ko.update([{id,slotIndex:0,characterId:id,koVisual:{id:1,kind:name,x:side?(face>0?1585:-305):640,y:side?360:-210,facing:face}}],t*1000/60);
          const d=ko.getDiagnostics()[0];
          clip.text=name+' KO  '+t;
          if(d)rows.push({id,face,name,t,clip:d.clip,x:d.x,y:d.y,h:d.height,w:d.width,visible:d.visible,alpha:d.alpha});
          continue;
        }
        const p=next(t);
        const state={...p,result,mainPlatform:{x:190,y:500,width:900},ledgeContact:p.ledgeId?{dx:edge-p.x,dy:500-p.y}:undefined};
        renderer.update(state);
        const diag=renderer.getArtDiagnostics(),s=renderer.fullBodyPilot.sprite;
        if(diag.clip==='grabbed' && !assets.characters[id].grabbed.frames.some(f=>f.texture===s.texture))
          throw Error(id+' sampled preview art during hold');
        const x=renderer.container.x,y=renderer.container.y;
        const sx=s.scale.x*renderer.container.scale.x,sy=s.scale.y;
        const camX=ledge?edge:x;
        const camY=ledge?172:zoom>1.5?285:312;
        const pan=ledge?Math.min(0,575-y):zoom>1.5?0:Math.max(0,385-y);
        camera.position.set(128-camX*zoom,camY-(500-pan)*zoom);
        const left=diag.bodyX-x-s.pivot.x*sx,top=diag.bodyY-y-s.pivot.y*sy;
        const f=s.texture.frame;
        clip.text=name+'  '+t+'   '+diag.clip;
        rows.push({id,face,name,t,state:p.state,age:p.stateFrame,ground:p.isGrounded,dir:p.facing,
          x,y,clip:diag.clip,rect:diag.frameRect,visible:diag.bodyVisible,marker:diag.markerY-y,legacy:renderer.partRenderer.container.visible,
          dx:left+f.width*sx/2,dy:top+f.height*sy/2,h:f.height*sy,w:f.width*Math.abs(sx),
          floor:y+top+f.height*sy-500,scale:sy,flip:Math.sign(sx),alpha:renderer.container.alpha});
      }
      app.render();
      if(record){
        if(fail)throw fail;
        const frame=new VideoFrame(app.canvas,{timestamp:Math.round(frames*1000000/60)});
        encoder.encode(frame,{keyFrame:t===0});frame.close();
      }
      frames++;
    }
    cuts.push({name,face,start,count,ms:performance.now()-begin});
    console.log('review',name,face,count,Math.round(performance.now()-begin));
    await window.writeRows(rows.splice(0));
  }
  if(encoder){await encoder.flush();encoder.close();await Promise.all(pending);if(packets.length)await window.writeVideo(packets);}
  return {cuts,frames};
}

function summarize(rows,info){
  const root=path.join(client,'public');
  const clips={};
  for(const dir of ['fighter-art-pilot-v1','fighter-art-newcomers-v1','fighter-art-pack-03-v1','fighter-art-pack-04-v1']){
    const file=path.join(root,dir,dir.includes('newcomers')?'dojo':'production','manifest.json');
    const manifest=JSON.parse(fs.readFileSync(file,'utf8'));
    for(const [id,c] of Object.entries(manifest.characters))clips[id]=c.clips;
  }
  const classes={
    reaction:'preview',grabbed_hold_preview:'preview',
    ko_launch:'effect',ko_screen:'effect',ko_star:'effect',
    respawn_wait:'hold',defeat:'hold',ledge_hang:'hold',helpless_loop:'hold',
    helpless_enter:'hold',shield:'hold',platform_drop:'hold',ledge_trump:'hold',
  };
  const report={frames:info.frames,samples:rows.length,roster:{},single:{},totals:{}};
  const round=v=>Math.round(v*100)/100;
  const peak=(a,fn)=>{assert(a.length);return round(Math.max(...a.map(fn)))};
  for(const [id,c] of Object.entries(clips)){
    const samples=rows.filter(r=>r.id===id);
    const views=[1,-1].map(face=>samples.filter(r=>r.face===face));
    const single=Object.entries(c).filter(([,clip])=>new Set(clip.frames.map(f=>[f.image||clip.image,...f.rect].join())).size===1);
    report.single[id]={};
    for(const [key,clip] of single){
      const type=classes[key];
      assert(type,'Unclassified '+id+'/'+key);
      const ticks=views.map(a=>a.filter(r=>r.clip===key&&r.visible).length);
      if(type==='preview')assert(ticks.every(x=>x===0));
      else assert(ticks.every(x=>x>0),id+'/'+key+' missing');
      if(key==='platform_drop'||key==='ledge_trump'){
        const duration=clip.durations.reduce((sum,t)=>sum+t,0);
        assert(ticks.every(t=>t===duration),id+' '+key+' held beyond authored duration');
      }
      report.single[id][key]={type,slots:clip.frames.length,ticks};
      report.totals[type]=(report.totals[type]||0)+1;
    }
    const paired=views.map(a=>a.filter(r=>r.rect&&!['win','lose'].includes(r.name)));
    assert.equal(paired[0].length,paired[1].length);
    paired[0].forEach((r,i)=>{
      const m=paired[1][i];
      assert(r.clip===m.clip&&r.rect===m.rect&&r.flip===-m.flip&&Math.abs(r.dx+m.dx)<.01&&Math.abs(r.dy-m.dy)<.01,
        id+' mirror '+r.name+' '+r.t);
    });
    const projection=views.map(a=>{
      const body=a.filter(r=>r.rect);
      assert(body.every(r=>r.visible&&!r.legacy&&r.h>0&&r.w>0));
      for (const key of ['ko_launch','ko_screen','ko_star']) {
        assert(a.some(r=>r.clip===key && r.visible && r.alpha>0),id+' invisible '+key);
      }
      const active=new Set(body.map(r=>r.clip));
      for(const clip of ['idle','turn_stand','brake','jump_squat','air_rise_loop','air_apex_loop','air_fall_loop','land_heavy','jab','forward_smash','shield','roll','ledge_hang','ledge_drop','ledge_climb','ledge_trump','hit_launch','tumble','grabbed','victory_1','defeat']){
        assert(active.has(clip),id+' missing '+clip);
      }
      const span=(name,start,end)=>{
        const group=body.filter(r=>r.name===name);
        const diffs=group.slice(start,end).map((r,i)=>{
          const prev=group[i+start-1];
          return Math.hypot(r.x+r.dx-prev.x-prev.dx,r.y+r.dy-prev.y-prev.dy);
        });
        return peak(diffs,v=>v);
      };
      return {
        climb:span('climb',20,61),catch:span('hang',1,2),
        drop:span('hang',48,49),trump:span('trump',26,27),
        resultFloor:peak(body.filter(r=>['win','lose'].includes(r.name)),r=>Math.abs(r.floor)),
        launchBelow:peak(body.filter(r=>r.name==='hurt'&&r.clip==='hit_launch'),r=>Math.max(0,r.floor)),
        idleMarkerGap:-peak(body.filter(r=>r.name==='idle'),r=>r.marker+14-r.dy+r.h/2),
      };
    });
    for(const m of projection){
      assert(m.climb<=20 && m.catch<=27 && m.drop<=10 && m.trump<=10,id+' ledge '+JSON.stringify(m));
      assert(m.resultFloor<=1.1 && m.launchBelow<=.1 && m.idleMarkerGap>0,id+' floor or marker '+JSON.stringify(m));
    }
    report.roster[id]={clips:Object.keys(c).length,paired:paired[0].length,right:projection[0],left:projection[1]};
  }
  return report;
}


// From the repository root after the shared and engine builds:
// node scripts/bench/roster-motion.cjs test-results-roster-motion [--record]
// Play one simulation tick per frame. --record paces frames with Chrome's
// animation clock and writes every canvas presentation to a 60 fps VP8 IVF.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const root=process.cwd(), client=path.join(root,'apps/client');
const load=require('node:module').createRequire(path.join(client,'package.json'));
const {chromium}=load('@playwright/test');
const {createServer}=load('vite');
const record=process.argv.includes('--record');
const out=path.resolve(process.argv[2]||'test-results-roster-motion');
fs.mkdirSync(out,{recursive:true});
const scenes={"idle":60,"run":118,"jump":85,"double":103,"fast":78,"drop":53,"attack":117,"defense":123,"special":118,"hang":78,"climb":78,"trump":63,"hurt":95,"held":61,"respawn":155,"win":93,"lose":60,"launch":55,"screen":160,"star":180};
const bridge=`
import { Application, Container, Graphics, Text } from 'pixi.js';
import { FighterRenderer } from './renderer/FighterRenderer.ts';
import { preloadFullBodyPilot } from './renderer/fullbody/FullBodyPilot.ts';
import { KOPresentation } from './renderer/fullbody/KOPresentation.ts';
import { GameEngine } from '@smash/engine/simulation';
import { CHARACTER_REGISTRY as stats, INPUT_BITS as B } from '@smash/shared';
export {Application,Container,Graphics,Text,FighterRenderer,preloadFullBodyPilot,KOPresentation,GameEngine,stats,B,scene};
${scene}
`;
async function main(){
  process.env.SKIP_ASSETPACK='1';
  process.env.SMASH_ENV_DIR=path.join(out,'empty-env');
  fs.mkdirSync(process.env.SMASH_ENV_DIR,{recursive:true});
  const server=await createServer({root:client,logLevel:'error',server:{host:'127.0.0.1',port:55495,strictPort:true,open:false,hmr:false},
    plugins:[{name:'roster-review',enforce:'pre',resolveId(id){
      if(id==='/src/roster-motion-review.js')return path.join(client,'src/roster-motion-review.js').replaceAll('\\','/');
    },load(id){if(id.endsWith('/src/roster-motion-review.js'))return bridge;}}]});
  let browser;
  try{
    await server.listen();
    browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-timer-throttling','--disable-renderer-backgrounding']});
    const page=await browser.newPage({viewport:{width:1280,height:720}});
    page.on('console',m=>{if(m.type()==='error'||m.text().startsWith('review'))console.log(m.text().slice(0,240))});
    page.on('pageerror',e=>console.error(e.message));
    await page.route('**/motion.html',r=>r.fulfill({contentType:'text/html',body:'<body style="margin:0"></body>'}));
    await page.goto('http://127.0.0.1:55495/motion.html');
    const rows=[],vid=path.join(out,'roster.ivf');
    let count=0;
    if(record){
      const h=Buffer.alloc(32);h.write('DKIF');h.writeUInt16LE(32,6);h.write('VP80',8);
      h.writeUInt16LE(1280,12);h.writeUInt16LE(720,14);h.writeUInt32LE(60,16);h.writeUInt32LE(1,20);
      h.writeUInt32LE(Object.values(scenes).reduce((a,b)=>a+b)*2,24);fs.writeFileSync(vid,h);
    }
    await page.exposeFunction('writeVideo',packets=>{
      const chunks=[];
      for(const packet of packets){
        const buf=Buffer.from(packet,'base64'),header=Buffer.alloc(12);
        header.writeUInt32LE(buf.length);header.writeUInt32LE(count++,4);chunks.push(header,buf);
      }
      fs.appendFileSync(vid,Buffer.concat(chunks));
    });
    await page.exposeFunction('writeRows',r=>{rows.push(...r)});
    const info=await page.evaluate(review,{record,scenes});
    fs.writeFileSync(path.join(out,'rows.json'),JSON.stringify(rows));
    fs.writeFileSync(path.join(out,'cuts.json'),JSON.stringify(info,null,2));
    if(record)assert.equal(count,info.frames);
    fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify(summarize(rows,info),null,2)+'\n');
    console.log('rendered',info.frames,'frames,',rows.length,'samples');
  }finally{await browser?.close();await server.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
