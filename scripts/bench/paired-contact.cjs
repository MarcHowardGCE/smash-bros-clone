// From the repository root after the shared and engine builds:
// node scripts/bench/paired-contact.cjs test-results-paired-contact [--record]
// Play one simulation tick per frame. --record paces frames with Chrome's
// animation clock and writes every canvas presentation to a 60 fps VP8 IVF.


// Zero-percent center stage. A real grab, command, hit, recovery and new input.
// No state overrides after placement. In the interruption pass C jabs A from behind.
function scene({id,target,face,name,interrupt}){
  const foot=name==='ground'||name==='air', pummel=name==='PUMMEL';
  const characterIds={a:id,b:target};
  if(interrupt)characterIds.c='all-rounder';
  const engine=new GameEngine({stageId:'stage1',playerIds:Object.keys(characterIds),characterIds});
  const radius=p=>stats[p.characterId].hurtboxRadius;
  const {a,b,c}=engine.state.players;
  for(const p of Object.values(engine.state.players)){
    Object.assign(p,{x:640+(p===a?0:p===b?32:-39)*face,y:500-radius(p),vx:0,vy:0,
      facing:p===b?-face:face,isGrounded:true,state:'IDLE',stateFrame:0,
      percent:0,isInvincible:false,invincibilityFrames:0,artCue:null,artCueFrame:0});
  }
  if(foot){
    b.x=640+6*face;
    if(name==='air')Object.assign(b,{state:'AIRBORNE',isGrounded:false,y:378});
    Object.assign(a,{state:'AIRBORNE',isGrounded:false,y:b.y-radius(a)-radius(b),vy:2});
  }
  const right=face===1?B.RIGHT:B.LEFT, left=face===1?B.LEFT:B.RIGHT;
  const cmd={FORWARD_THROW:right,BACK_THROW:left,UP_THROW:B.UP,DOWN_THROW:B.DOWN,PUMMEL:B.ATTACK};
  const begin=18, strike=foot?1:begin+move(id,name).startupFrames;
  const prev={},acted={};
  function pad(playerId,held,tick){
    const old=prev[playerId]??0;prev[playerId]=held;
    return [playerId,{playerId,tick,seq:tick+1,held,pressed:held&~old,released:old&~held}];
  }
  function next(t){
    let x=foot?(t===1?B.JUMP:0):t===1?B.GRAB:t===begin?cmd[name]:0,y=0;
    if(t>strike){
      const {a,b}=engine.state.players;
      if(!acted.a&&(pummel&&!interrupt?a.isGrabbing&&a.state==='GRAB_HOLDING':a.state==='IDLE')){
        x=pummel&&!interrupt?right:B.JUMP;acted.a=t;
      }
      if(!acted.b&&b.state==='IDLE'){y=B.JUMP;acted.b=t;}
    }
    const inputs=[pad('a',x,t),pad('b',y,t)];
    if(c)inputs.push(pad('c',t===begin-2?B.ATTACK:0,t));
    const state=engine.tickGame(new Map(inputs));
    const {hitEvents}=engine.getSnapshot(t*1000/60,{});
    engine.clearHitEvents();
    return {players:state.players,hitEvents};
  }
  return {next,begin,strike,acted};
}

async function review({record}) {
  const {Application,Container,Graphics,Text,FighterRenderer,preloadFullBodyPilot,move,
    GameEngine,stats,B,scene}=await import('/src/paired-contact-review.js');
  const ids=Object.keys(stats);
  const app=new Application();
  await app.init({width:1280,height:720,autoStart:false,preference:'webgl',background:0x141729,antialias:false});
  document.body.append(app.canvas);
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
  const lookup=new Map();
  for(const clips of Object.values(assets.characters))for(const [name,c] of Object.entries(clips))
    c.frames.forEach((f,index)=>lookup.set(f.texture,{...f,index,name}));
  const art=id=>ids.indexOf(id)<3?undefined:id;
  // Check the packed silhouette too. Perfect socket math can still miss the body.
  const alpha=new Map(),scratch=document.createElement('canvas');
  const context=scratch.getContext('2d',{willReadFrequently:true});
  function silhouette(s,r,hand){
    const {x,y,width,height}=s.texture.frame;
    let pixels=alpha.get(s.texture);
    if(!pixels){
      scratch.width=width;scratch.height=height;
      context.drawImage(s.texture.source.resource,x,y,width,height,0,0,width,height);
      pixels=context.getImageData(0,0,width,height).data;
      alpha.set(s.texture,pixels);
    }
    const col=s.pivot.x+((hand[0]-r.container.x)*r.container.scale.x-s.x)/s.scale.x;
    const line=s.pivot.y+(hand[1]-r.container.y-s.y)/s.scale.y;
    let closest=Infinity;
    for(let j=0;j<height;j++){
      if(Math.abs(j-line)>closest+1)continue;
      for(let i=0;i<width;i++){
        if(pixels[(j*width+i)*4+3]<128)continue;
        const d=(i+.5-col)**2+(j+.5-line)**2;
        if(d<closest*closest)closest=Math.sqrt(d);
      }
    }
    return closest*s.scale.y;
  }
  function player(r,p,owner,partner){
    const grabOwner=owner?{artId:art(owner.characterId),characterId:owner.characterId,
      state:owner.state,frame:owner.stateFrame,move:owner.currentMoveId,dx:(p.x-owner.x)*owner.facing,dy:p.y-owner.y,facing:owner.facing}:undefined;
    const footstoolContact=partner?{artId:art(partner.characterId),characterId:partner.characterId,
      role:partner.footstoolRole,frame:partner.footstoolFrame??0,dx:partner.x-p.x,dy:partner.y-p.y,facing:partner.facing}:undefined;
    r.update({...p,grabOwner,grabFacing:owner?.facing,footstoolContact,mainPlatform:{x:190,y:500,width:900}});
    const s=r.fullBodyPilot.sprite,d=r.getArtDiagnostics(),f=lookup.get(s.texture);
    if(!f||!d.bodyVisible||r.partRenderer.container.visible)throw Error('Missing art '+p.characterId+' '+p.state+' '+d.clip);
    const point=key=>{
      const pt=f.sockets?.[key];
      return pt?[r.container.x+(s.x+(pt[0]-s.pivot.x)*s.scale.x)*r.container.scale.x,
        r.container.y+s.y+(pt[1]-s.pivot.y)*s.scale.y]:null;
    };
    return {sourceClip:f.name,distance:h=>silhouette(s,r,h),clip:d.clip,index:f.index,point,ox:s.x*r.container.scale.x,oy:s.y,
      top:r.container.y+s.y-s.pivot.y*s.scale.y,
      bottom:r.container.y+s.y+(s.texture.frame.height-s.pivot.y)*s.scale.y};
  }
  function draw({ra,rb},s){
    const {a,b}=s.players;
    for(const e of s.hitEvents??[]){
      if(e.attackerId!=='a'||e.defenderId!=='b')continue;
      if(e.moveId.endsWith('_THROW'))ra.startThrowRelease(e.moveId);
      if(e.moveId.endsWith('_THROW')||e.moveId==='PUMMEL')rb.startGrabReaction(e.moveId,a.facing,'a');
    }
    const owner=a.isGrabbing&&a.grabbedPlayerId==='b'||rb.throwOwnerId==='a'&&b.state==='HITSTUN'?a:null;
    const A=player(ra,a,null,a.footstoolRole==='attacker'&&['ground','air'].includes(b.footstoolRole)?b:null);
    const V=player(rb,b,owner);
    const hand=A.point('grabGrip'),top=V.point('gripTop'),bottom=V.point('gripBottom');
    const sole=A.point('footstoolSole'),head=V.point('footstoolHead');
    let gap=null;
    if(hand&&top&&bottom){
      const x=bottom[0]-top[0],y=bottom[1]-top[1],dx=hand[0]-top[0],dy=hand[1]-top[1];
      const u=Math.max(0,Math.min(1,(x*dx+y*dy)/(x*x+y*y||1)));
      gap=Math.hypot(dx-u*x,dy-u*y);
    }
    const step=sole&&head?Math.hypot(sole[0]-head[0],sole[1]-head[1]):null;
    return {A,V,gap,step,hand,top,bottom,sole,head};
  }
  const make=(camera,id,n)=>new FighterRenderer(camera,n,id,{fullBodyPilot:assets,dojoArtId:art(id)});
  function pair(c,camera){
    return {...scene(c),ra:make(camera,c.id,0),rb:make(camera,c.target,1)};
  }
  const cuts=[];
  const throws=['FORWARD_THROW','BACK_THROW','UP_THROW','DOWN_THROW'];
  const modes=[...throws,'PUMMEL','ground','air'];
  function check(c){
    const {id,target,name,face,interrupt}=c;
    const camera=new Container(),pairing=pair(c,camera);
    const {begin,strike,acted}=pairing;
    const foot=['ground','air'].includes(name),pummel=name==='PUMMEL';
    const row={...c,strike,issues:[],ink:0,grip:0,floor:0,hitGap:null,drop:0,poses:[],actions:acted};
    const issue=(key,t)=>{if(!row.issues.includes(key))row.issues.push(key);row[key+'Tick']??=t;};
    let caught=false,landed=0,steps=0,handOff=null,first=null;
    for(let t=0;t<125;t++){
      const s=pairing.next(t),{a,b}=s.players;
      const {A,V,gap,step,hand,top,bottom}=draw(pairing,s);
      const held=a.isGrabbing&&a.grabbedPlayerId==='b'&&b.isGrabbing&&!b.grabbedPlayerId&&b.state==='GRAB_HOLDING';
      const e=s.hitEvents.find(e=>e.moveId===name&&e.attackerId==='a'&&e.defenderId==='b');
      if(e){landed++;row.hit=t;}
      if(!a.stocks||!b.stocks||[a,b].some(p=>!Number.isFinite(p.x+p.y)||p.y+stats[p.characterId].hurtboxRadius>500.01))issue('platform',t);
      if(acted.a===t&&(pummel&&!interrupt?a.currentMoveId!=='FORWARD_THROW':a.state!=='JUMPSQUAT'))issue('ownerAction',t);
      if(acted.b===t&&(b.state!=='JUMPSQUAT'||/victim|grab/.test(V.clip)))issue('victimAction',t);
      if(foot){
        if(t===strike){
          row.hitGap=step;
          if(!Number.isFinite(step)||step>0.1)issue('sole',t);
          if(A.clip!=='footstool_attacker'||V.clip!=='footstool_'+name+'_victim'||
            a.footstoolPartnerId!=='b'||b.footstoolPartnerId!=='a'||a.vy>=0||b.state!=='HITSTUN'||
            (name==='ground'?!b.isGrounded:b.isGrounded||b.vy<=0))issue('bounce',t);
          first=b.y-a.y;
        }
        if(t===strike+1&&(!Number.isFinite(step)||step>.1))issue('soleExit',t);
        if(t===strike+6){
          row.clearance=V.top-A.bottom;
          if(b.y-a.y<first+20||a.percent||b.percent||row.clearance<0)issue('separation',t);
        }
      }else{
        if(held)caught=true;
        if(t===begin&&(!held||a.currentMoveId!==name||a.stateFrame!==0))issue('command',t);
        if(caught&&t<strike&&!interrupt&&!held)issue('lost',t);
        if(held&&(!pummel||!acted.a)){
          if(hand){
            const distance=V.distance(hand);
            if(distance>row.ink){row.ink=distance;row.inkAt=t;}
          }
          if(!Number.isFinite(gap))issue('missing',t);
          else if(gap>row.grip){row.grip=gap;row.gripAt=t;}
          // Allow a three-texel edge at the common half scale.
          if(row.ink>1.5)issue('emptyGrip',t);
          if(V.bottom>501.01)issue('heldFloor',t);
          if(gap>0.1)issue('offRail',t);
          row.floor=Math.max(row.floor,V.bottom-500);
          if(t<strike&&t>=begin&&A.clip!==name.toLowerCase())issue('windup',t);
          if(t<strike&&V.clip!=='grabbed')issue('early',t);
        }
        if(interrupt){
          if(a.percent>0&&!row.interrupted){
            row.interrupted=t;
            if(held||a.isGrabbing||V.clip!=='grab_release'||b.percent)issue('orphan',t);
          }
        }else if(t===strike){
          row.hitGap=gap;row.releasePose=[A.index,V.index];
          if(!e||!b.percent||a.stateFrame!==strike-begin||A.clip!==name.toLowerCase())issue('timing',t);
          if(V.clip!==(pummel?'pummel_victim':'throw_victim'))issue('reaction',t);
          if(pummel?!held:a.isGrabbing||b.isGrabbing||a.grabbedPlayerId||b.state!=='HITSTUN')issue('ownership',t);
          first=[b.x,b.y];
          if(!pummel){
            const clip=assets.characters[id][name.toLowerCase()];
            const active=clip.activeWindow[0];
            let duration=0;
            const index=clip.durations.findIndex(d=>(duration+=d)>active);
            const split=art(target)&&name!=='FORWARD_THROW';
            const source=split?name.toLowerCase()+'_victim_preview':'throw_victim';
            if(V.sourceClip!==source||V.index!==(art(target)?0:throws.indexOf(name)))issue('victimImage',t);
            if(A.index!==index)issue('releaseImage',t);
            // Attached drawings use the rail midpoint on release. The deck
            // can stop the drawing vertically, but never move it sideways.
            if(Number.isFinite(gap)){
              row.releaseInk=V.distance([hand[0],(top[1]+bottom[1])/2]);
              row.palm=A.distance(hand);
              if(!Number.isFinite(row.palm+row.releaseInk)||row.releaseInk>1.5)issue('emptyRelease',t);
              const dx=(top[0]+bottom[0])/2-hand[0],dy=(top[1]+bottom[1])/2-hand[1];
              row.deckBound=dy<-.01 && Math.abs(V.bottom-500)<.01;
              if(Math.abs(dx)>.01||Math.abs(dy)>.01&&!row.deckBound)issue('releaseRail',t);
            }else issue('releaseMetadata',t);
          }
        }
        if(!interrupt&&t>=strike&&name==='BACK_THROW'){
          const rear=(b.x-a.x)*face;
          const drawn=rear+V.ox*face;
          if(rear>=0||drawn>=0)issue('frontReturn',t);
          if(t===strike){
            const x=move(id,name).hitboxPerActiveFrame[0].offsetX;
            if(Math.abs(rear-x)>.01||Math.abs(e?.worldX-b.x)>.01)issue('launchSide',t);
          }
          if(acted.b===t)row.rear=-rear;
        }
        if(!interrupt&&t>=strike&&(!pummel||!acted.a)){
          if(V.clip.endsWith('_victim')&&!row.poses.includes(V.index))row.poses.push(V.index);
          if(pummel){
            if(!held)issue('pummelLost',t);
            if(t>strike&&a.state==='GRAB_HOLDING'&&A.clip==='grab_hold'&&V.clip==='grabbed')handOff=t;
          }else{
            if(t<strike+6&&b.state==='HITSTUN'&&V.clip!=='throw_victim')issue('short',t);
            if(t===strike+4){
              row.travel=Math.hypot(b.x-first[0],b.y-first[1]);
              if(row.travel<0.1||a.isGrabbing||b.state==='GRAB_HOLDING')issue('separation',t);
            }
            if(V.clip==='throw_victim'){
              row.drop=Math.max(row.drop,V.bottom-500);
              if(row.drop>0.01)issue('releaseFloor',t);
            }
          }
        }
      }
      steps++;
      if(acted.a&&acted.b&&t>=Math.max(acted.a,acted.b)+4)break;
    }
    if(!foot&&landed!==(interrupt?0:1))issue('eventCount',steps);
    if(interrupt&&!row.interrupted)issue('noInterrupt',steps);
    if(!interrupt&&pummel&&(!handOff||row.poses.length!==4))issue('return',steps);
    if(!acted.a||!acted.b)issue('stuck',steps);
    camera.destroy({children:true});
    return {...row,steps};
  }
  for(const id of ids){
    const rows=[];
    for(const target of ids)for(const face of [1,-1]){
      for(const name of modes)rows.push(check({id,target,face,name}));
      rows.push(check({id,target,face,name:'BACK_THROW',interrupt:true}));
    }
    await window.writeRows(rows);
    console.log('review',id,rows.length);
  }
  if(record){
    const panels=[];
    for(let i=0;i<10;i++){
      const panel=new Container(),camera=new Container(),mask=new Graphics().rect(1,32,254,300).fill(0xffffff);
      panel.position.set(i%5*256,Math.floor(i/5)*360);app.stage.addChild(panel);
      const caption=label('',7,14,0xffda77),status=label('',335,13,0x9ae5f1);
      panel.addChild(new Graphics().rect(1,1,254,358).fill(i%2?0x202b41:0x291f38),mask,camera,caption,status);
      camera.mask=mask;
      panels.push({camera,caption,status});
    }
    // Arrange all body types in both roles, plus the high-risk cross-pack contacts.
    const pairs=[[9,6],[2,4],[7,1],[8,7],[0,3],[1,0],[4,5],[3,8],[5,9],[6,2]];
    const samples=[];
    for(const name of throws)samples.push({name,pairs});
    for(const j of [5,6])samples.push({name:'PUMMEL',pairs:ids.map((_,i)=>[i,j])});
    for(const name of ['ground','air']){
      for(const i of [0,1,2])samples.push({name,pairs:ids.map((_,j)=>[i,j])});
      samples.push({name,pairs});
    }
    samples.push({name:'BACK_THROW',interrupt:true,pairs});
    for(const name of [...throws,'PUMMEL','ground','air'])samples.push({name,pairs,delay:true});
    for(const [cut,{name,pairs,delay,interrupt}] of samples.entries()){
      const foot=name==='ground'||name==='air',count=foot?40:64,start=frames;
      const group=panels.map(({camera,caption,status},i)=>{
        const [h,v]=pairs[i],face=(i+cut)%2?1:-1;
        const c={id:ids[h],target:ids[v],face,name,interrupt};
        const zoom=foot ? (name==='air' ? .72 : .91) : name==='BACK_THROW' ? 1.05 : name==='UP_THROW' ? 1.18 : 1.35;
        camera.scale.set(zoom);
        camera.position.set(128-(640+(foot?0:face*(name==='BACK_THROW'?-15:24)))*zoom,267-500*zoom);
        caption.text=c.id+' / '+c.target;
        camera.addChild(new Graphics().rect(400,500,500,4).fill(0xd89457));
        const run=pair(c,camera);
        if(interrupt)run.rc=make(camera,'all-rounder',2);
        const states=Array.from({length:count},(_,t)=>run.next(t));
        return {camera,status,run,states,prev:-1};
      });
      const begin=performance.now();
      for(let t=0;t<count;t++){
        await new Promise(requestAnimationFrame);
        for(const item of group){
          const {run,states,status}=item;
          // Replay a five-tick presentation delay with a repeat and catch-up
          // across the hit. Deliver each confirmed event exactly once.
          let tick=delay?Math.max(0,t-5):t;
          if(delay&&tick===run.strike)tick--;
          const {players}=states[tick];
          const hitEvents=states.slice(item.prev+1,tick+1).flatMap(s=>s.hitEvents);
          item.prev=tick;
          if(run.rc)player(run.rc,players.c);
          const {A,V,gap,step}=draw(run,{players,hitEvents});
          if(delay && tick===run.strike+1){
            const reaction=foot?'footstool_'+name+'_victim':name==='PUMMEL'?'pummel_victim':'throw_victim';
            if(V.clip!==reaction || foot&&(step==null||step>.1) || name==='PUMMEL'&&(gap==null||gap>.1))
              throw Error('Catch-up missed '+name+' at panel '+panels.findIndex(p=>p.camera===item.camera));
          }
          status.text=(delay?'Delay ':interrupt?'Break ':'')+name+' '+tick+'   '+A.index+' / '+V.index;
        }
        app.render();
        if(fail)throw fail;
        const frame=new VideoFrame(app.canvas,{timestamp:Math.round(frames*1000000/60)});
        encoder.encode(frame,{keyFrame:t===0});frame.close();frames++;
      }
      for(const {camera} of group)for(const child of camera.removeChildren())child.destroy({children:true});
      cuts.push({name,delay,interrupt,pairs,start,count,ms:performance.now()-begin});
    }
  }
  if(encoder){await encoder.flush();encoder.close();await Promise.all(pending);if(packets.length)await window.writeVideo(packets);}
  return {cuts,frames};
}

function summarize(rows){
  const report={cases:rows.length,steps:0,throws:0,mirrors:0,failures:0,groups:{}};
  const seen=new Map();
  for(const r of rows){
    const key=r.interrupt?'interrupted':r.name;
    const identity=[key,r.id,r.target,r.face].join('/');
    assert(!seen.has(identity),'Duplicate '+identity);
    seen.set(identity,r);
    const item=report.groups[key]??={count:0,issues:{}};
    item.count++;
    report.steps+=r.steps;
    if(key.endsWith('_THROW')){
      report.throws++;
      if(r.id===r.target)report.mirrors++;
      item.releaseTick=r.strike;
      if(r.deckBound)item.deckBound=(item.deckBound??0)+1;
      if(r.hitGap!=null)item.registered=(item.registered??0)+1;
    }
    if(r.face===-1){
      const other=seen.get([key,r.id,r.target,1].join('/'));
      assert(other,'Missing facing for '+identity);
      for(const k of ['steps','grip','ink','releaseInk','palm','hitGap','floor','drop','travel','clearance']){
        if(Math.abs((r[k]??0)-(other[k]??0))>.001)r.issues.push('asymmetric-'+k);
      }
      if(r.actions.a!==other.actions.a||r.actions.b!==other.actions.b)r.issues.push('asymmetric-action');
    }
    for(const k of ['grip','ink','releaseInk','palm','floor','drop','clearance','travel','rear']){
      if(r[k]==null)continue;
      const min=k==='clearance'||k==='travel'||k==='rear',field=(min?'min_':'max_')+k;
      item[field]=(min?Math.min:Math.max)(r[k],item[field]??r[k]);
    }
    if(['ground','air'].includes(key))item.max_sole=Math.max(item.max_sole??0,r.hitGap);
    if(r.issues.length)report.failures++;
    for(const i of r.issues)item.issues[i]=(item.issues[i]??0)+1;
  }
  for(const [name,group] of Object.entries(report.groups)){
    assert.equal(group.count,200,name);
    if(Object.keys(group.issues).length)console.error(name,group.issues);
  }
  return report;
}

const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const root=process.cwd(), client=path.join(root,'apps/client');
const load=require('node:module').createRequire(path.join(client,'package.json'));
const {chromium}=load('@playwright/test');
const {createServer}=load('vite');
const record=process.argv.includes('--record');
const out=path.resolve(process.argv[2]||'test-results-paired-contact');
fs.mkdirSync(out,{recursive:true});
const bridge=`
import { Application, Container, Graphics, Text } from 'pixi.js';
import { FighterRenderer } from './renderer/FighterRenderer.ts';
import { preloadFullBodyPilot } from './renderer/fullbody/FullBodyPilot.ts';
import { getMoveDataForCharacter as move } from '@smash/engine';
import { GameEngine } from '@smash/engine/simulation';
import { CHARACTER_REGISTRY as stats, INPUT_BITS as B } from '@smash/shared';
export {Application,Container,Graphics,Text,FighterRenderer,preloadFullBodyPilot,move,GameEngine,stats,B,scene};
${scene}
`;
async function main(){
  process.env.SKIP_ASSETPACK='1';
  process.env.SMASH_ENV_DIR=path.join(out,'empty-env');
  fs.mkdirSync(process.env.SMASH_ENV_DIR,{recursive:true});
  const server=await createServer({root:client,logLevel:'error',server:{host:'127.0.0.1',port:55495,strictPort:true,open:false,hmr:false},
    plugins:[{name:'roster-review',enforce:'pre',resolveId(id){
      if(id==='/src/paired-contact-review.js')return path.join(client,'src/paired-contact-review.js').replaceAll('\\','/');
    },load(id){if(id.endsWith('/src/paired-contact-review.js'))return bridge;}}]});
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
      h.writeUInt32LE(0,24);fs.writeFileSync(vid,h);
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
    const info=await page.evaluate(review,{record});
    const report=summarize(rows);
    fs.writeFileSync(path.join(out,'rows.json'),JSON.stringify(rows));
    fs.writeFileSync(path.join(out,'cuts.json'),JSON.stringify(info,null,2));
    if(record){
      assert.equal(count,info.frames);
      const fd=fs.openSync(vid,'r+'), length=Buffer.alloc(4);
      length.writeUInt32LE(count);fs.writeSync(fd,length,0,4,24);fs.closeSync(fd);
    }
    fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify(report,null,2)+'\n');
    assert.equal(report.cases,1600);
    assert.equal(report.mirrors,80);
    assert.equal(report.throws,800);
    assert.equal(report.failures,0,'See rows.json for contact failures');
    console.log(report.cases,'cases,',report.steps,'ticks,',info.frames,'recorded frames');
  }finally{await browser?.close();await server.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
