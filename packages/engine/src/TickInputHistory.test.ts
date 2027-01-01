import {expect,it} from 'vitest';
import {TickInputHistory,type TickCommand} from './TickInputHistory.js';
function command(tick:number):TickCommand{return {version:2,epoch:'match-1',playerId:'a',tick,seq:tick+100,input:{playerId:'a',tick,seq:tick+100,held:16,pressed:16,released:0}};}
it('keeps delayed batched ticks separate and allows reordering',()=>{
 const h=new TickInputHistory('match-1',['a']);
 for(const tick of [12,10,11])expect(h.accept('a',command(tick),12)).toBe('accepted');
 expect(h.get('a',10)?.input.pressed).toBe(16);expect(h.get('a',11)?.tick).toBe(11);
});
it('rejects duplicate rewrites and sequence remapping',()=>{
 const h=new TickInputHistory('match-1',['a']);h.accept('a',command(10),10);
 expect(h.accept('a',command(10),10)).toBe('duplicate');
 const changed=command(10);changed.input.held=0;expect(h.accept('a',changed,10)).toBe('conflict');
 const remap=command(11);remap.seq++;remap.input.seq++;expect(h.accept('a',remap,11)).toBe('conflict');
});
it('bounds late/future input and rejects stale epochs and impersonation',()=>{
 const h=new TickInputHistory('match-1',['a'],4,2);
 expect(h.accept('a',command(6),10)).toBe('too-old');expect(h.accept('a',command(13),10)).toBe('too-future');
 expect(h.accept('b',command(10),10)).toBe('invalid');const stale=command(10);stale.epoch='old';expect(h.accept('a',stale,10)).toBe('invalid');
 expect(h.accept('a',command(7),10)).toBe('accepted');h.prune(11);expect(h.get('a',7)).toBeUndefined();
});
it('isolates stored commands from sender and consumer mutation',()=>{
 const h=new TickInputHistory('match-1',['a']);const c=command(10);h.accept('a',c,10);c.input.held=0;
 const returned=h.get('a',10)!;returned.input.pressed=0;
 expect(h.get('a',10)?.input).toMatchObject({held:16,pressed:16});
});

it('retains sequence alignment after history eviction',()=>{
 const h=new TickInputHistory('match-1',['a'],2);h.accept('a',command(1),1);h.prune(20);
 const c=command(20);c.seq++;c.input.seq++;expect(h.accept('a',c,20)).toBe('conflict');
});

it('pins sequence alignment from a negotiated baseline before the first packet',()=>{
 const h=new TickInputHistory('match-1',['a'],256,8,{a:{tick:10,seq:110}});
 const c=command(10);c.seq=111;c.input.seq=111;expect(h.accept('a',c,10)).toBe('conflict');expect(h.accept('a',command(10),10)).toBe('accepted');
});

it('normalizes absent and undefined optional fields across the binary boundary',()=>{
 const h=new TickInputHistory('match-1',['a']),c=command(10);c.input.faceAttackPressed=undefined;expect(h.accept('a',c,10)).toBe('accepted');delete c.input.faceAttackPressed;expect(h.accept('a',c,10)).toBe('duplicate');
});
