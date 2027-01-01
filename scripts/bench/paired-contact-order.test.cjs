const assert=require('node:assert/strict');
(async()=>{
 const {GameEngine}=await import('../../packages/engine/dist/simulation/GameEngine.js'),{RollbackMatch}=await import('../../packages/engine/dist/simulation/RollbackMatch.js'),{OrderedDelayQueue}=await import('./ordered-delay-queue.ts');
 const engine=new GameEngine({playerIds:['a','b'],characterIds:{a:'zane-corvo',b:'velvet-reply'}}),initial=engine.createCheckpoint();for(const [i,p]of Object.values(initial.data.state.players).entries())Object.assign(p,{x:640+i*30,y:472,vx:0,vy:0,state:'IDLE',stateFrame:0,isGrounded:true,isInvincible:false,invincibilityFrames:0,facing:i?-1:1});
 const command=(id,t)=>({version:2,epoch:'one',playerId:id,tick:t,seq:t-1,input:{playerId:id,tick:t,seq:t-1,held:id==='b'?64:t===5?16:0,pressed:id==='a'&&t===5?16:0,released:0}});
 const server=new RollbackMatch(initial,'one',120,60,6,true);let contact;
 for(let t=1;t<=30;t++){for(const id of ['a','b'])server.submit(id,command(id,t));server.advance();if(!contact&&server.eventsAt(t)?.hits.length)contact=t;}
 assert(contact,'Fixture did not hit shield');const anchor=server.checkpointAt(contact+2),relay=command('a',5);
 function client(){const m=new RollbackMatch(initial,'one',120,60,6,true);for(let t=1;t<=30;t++){m.submit('b',command('b',t));m.advance();}return m;}
 const wrong=client();wrong.reconcileAuthoritative(anchor,1);wrong.submit('a',relay);wrong.reconcileInputs();assert.equal(wrong.eventsAt(contact)?.hits.length??0,0);
 const right=client(),tasks=[],queue=new OrderedDelayQueue(fn=>{tasks.push(fn);return tasks.length;},()=>{}),seen=[];
 queue.send('down',120,()=>{right.submit('a',relay);seen.push('command');assert.equal(right.eventsAt(contact)?.hits.length??0,0);});
 queue.send('down',30,()=>{right.reconcileAuthoritative(anchor,1);seen.push('authority');});
 tasks[1]();assert.deepEqual(seen,[]);tasks[0]();assert.deepEqual(seen,['command','authority']);assert(right.eventsAt(contact)?.hits.length);assert(right.contactHitlagAt(contact,0,right.eventsAt(contact).hits[0]).some(n=>n>0));
 console.log('Paired contact-order regression passed: overtaking authority hides the historical hit; FIFO plus bounded pending-input handoff preserves its timing before history retirement.');
})().catch(e=>{console.error(e);process.exitCode=1;});
