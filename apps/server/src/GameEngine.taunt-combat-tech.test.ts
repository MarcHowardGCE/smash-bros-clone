import{describe,it,expect}from'vitest';import{GameEngine}from'./GameEngine.js';import{DEFAULT_STAGE}from'@smash/engine';import{INPUT_BITS,MoveId,type GameState,type PlayerState,type CharacterId}from'@smash/shared';
const inp=(held:number,pressed=held)=>({playerId:'a',tick:0,seq:0,held,pressed,released:0});const tick=(e:GameEngine,i:ReturnType<typeof inp>|null=null)=>e.tickGame(new Map([['a',i]]));
function make(id:CharacterId='all-rounder'){const e=new GameEngine({playerIds:['a','b'],characterIds:{a:id,b:'all-rounder'}}),s=(e as unknown as{state:GameState}).state;Object.assign(s.players.a!,{x:600,y:472,state:'IDLE',stateFrame:0,vx:0,vy:0,isGrounded:true,isInvincible:false,invincibilityFrames:0,artCue:undefined});Object.assign(s.players.b!,{x:1000,y:472,state:'IDLE',vx:0,vy:0,isGrounded:true,isInvincible:false,invincibilityFrames:0});return{e,s};}
describe('taunt KO combat and tech connections',()=>{
it.each([[-400,300],[1700,300],[940,860]])('keeps the actual KO exit at %i, %i through respawn', (x,y) => {
  const {e} = make();
  e.forcePosition('a', x, y);
  const a = tick(e).players.a!;
  expect(a.koVisual).toMatchObject({kind:'launch', x, y:expect.closeTo(y, -1)});
  expect(a.stocks).toBe(2);
  expect(a.respawnTimer).toBeGreaterThan(0);
  expect(a.x).not.toBe(x);
});
for(const id of['all-rounder','abe-lincoln','swift']as const)for(const[bit,kind]of[[INPUT_BITS.TAUNT_UP,'up'],[INPUT_BITS.TAUNT_SIDE,'side'],[INPUT_BITS.TAUNT_DOWN,'down']]as const)it(id+' '+kind+' taunt commits for 64 ticks',()=>{const{e}=make(id);let a=tick(e,inp(bit)).players.a!;expect(a).toMatchObject({state:'TAUNT',tauntKind:kind,stateFrame:0});for(let n=0;n<63;n++){a=tick(e,inp(INPUT_BITS.ATTACK)).players.a!;expect(a.state).toBe('TAUNT');}expect(tick(e).players.a!.state).toBe('IDLE');});
for(const pivot of[false,true])it((pivot?'pivot':'dash')+' grab selects unique timing and catches a target',()=>{const{e,s}=make();Object.assign(s.players.a!,{state:'RUN',stateFrame:8,facing:1,vx:0});s.players.b!.x=pivot?550:650;let a=tick(e,inp(INPUT_BITS.GRAB|(pivot?INPUT_BITS.LEFT:INPUT_BITS.RIGHT))).players.a!;expect(a.currentMoveId).toBe(pivot?MoveId.GRAB_PIVOT:MoveId.GRAB_DASH);expect(a.facing).toBe(pivot?-1:1);for(let n=0;n<15&&a.state!=='GRAB_HOLDING';n++)a=tick(e).players.a!;expect(a.state).toBe('GRAB_HOLDING');});
it('direction plus an unheld grab no longer selects an immediate throw',()=>{const{e}=make();expect(tick(e,inp(INPUT_BITS.GRAB|INPUT_BITS.RIGHT)).players.a!.currentMoveId).toBe(MoveId.GRAB);});
for(const jump of[false,true])it('wall tech cue jump='+jump,()=>{const{e,s}=make(),wall=DEFAULT_STAGE.walls[0]!;Object.assign(s.players.a!,{state:'HITSTUN',stateFrame:5,x:wall.x+2,y:(wall.yTop+wall.yBottom)/2,vx:-1,vy:0,isGrounded:false,isTumbling:true,techWindowFrames:5,techLockoutFrames:0,hitstunFramesRemaining:20});const a=tick(e,jump?inp(INPUT_BITS.JUMP,0):null).players.a!;expect(a.state).toBe('AIRBORNE');expect(a.artCue).toBe(jump?'wall_tech_jump':'wall_tech');expect(a.hitstunFramesRemaining).toBe(0);});
it('buffered ceiling tech catches a solid underside',()=>{const{e,s}=make(),p=DEFAULT_STAGE.mainPlatform;Object.assign(s.players.a!,{state:'HITSTUN',stateFrame:5,x:640,y:p.y+p.height+30,vx:0,vy:-10,isGrounded:false,isTumbling:true,techWindowFrames:5,hitstunFramesRemaining:20});expect(tick(e).players.a!).toMatchObject({state:'AIRBORNE',artCue:'ceiling_tech',vy:0,isTumbling:false});});
for(const[ground,damage,vy,kind]of[[true,6,-8,'high'],[true,6,2,'low'],[true,12,-4,'heavy'],[false,6,-4,'air']]as const)it('classifies '+kind+' hit reaction',()=>{const{e,s}=make();const p={...s.players.a!,isGrounded:ground};const h={damage,knockbackVx:4,knockbackVy:vy,hitlagFrames:3,hitstunFrames:20};const a=(e as unknown as{applyHit(p:PlayerState,hit:typeof h,f:1):PlayerState}).applyHit(p,h,1);expect(a.hitReaction).toBe(kind);expect(a.state).toBe('HITSTUN');});
for(const top of[false,true])it('KO record is cosmetic and respawn timing is immediate top='+top,()=>{const{e}=make();e.forcePosition('a',top?640:-400,top?-250:300);const a=tick(e).players.a!;expect(a.stocks).toBe(2);expect(a.respawnTimer).toBeGreaterThan(0);expect(a.koVisual?.kind).toBe(top?'screen':'launch');expect(a.koVisual?.id).toBe(1);});
it('eliminated players do not emit duplicate KO records on later ticks',()=>{const e=new GameEngine({playerIds:['a','b','c']}),s=(e as unknown as{state:GameState}).state;s.players.a!.stocks=1;e.forcePosition('a',-400,300);tick(e);const first=e.getKOEvents().length;expect(first).toBe(1);for(let n=0;n<5;n++)tick(e);expect(e.getKOEvents().length).toBe(0);});
});


