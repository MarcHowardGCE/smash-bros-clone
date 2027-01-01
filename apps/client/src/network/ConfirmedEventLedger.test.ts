import {it,expect} from 'vitest';
import {ConfirmedEventLedger} from './ConfirmedEventLedger.js';
const hit={attackerId:'a',defenderId:'b',moveId:'jab1',damage:3,knockbackMagnitude:20,worldX:10,worldY:30};
const packet=(tick:number)=>({version:2,epoch:'one',tick,hits:[hit]});
it('plays settled hits once across retransmission and drains',()=>{
 const ledger=new ConfirmedEventLedger('one',['a','b'],0);
 expect(ledger.accept(packet(5))).toBe(true);expect(ledger.accept(packet(5))).toBe(false);
 expect(ledger.drain()).toEqual([hit]);expect(ledger.accept(packet(5))).toBe(false);
 expect(ledger.drain()).toEqual([]);expect(ledger.accept(packet(6))).toBe(true);expect(ledger.drain()).toEqual([hit]);
});
it('rejects stale epochs, out-of-order packets and invalid effects without poisoning the watermark',()=>{
 const ledger=new ConfirmedEventLedger('one',['a','b'],4);
 for(const p of [{...packet(5),epoch:'old'},{...packet(5),tick:NaN},{...packet(5),hits:[{...hit,damage:Infinity}]},{...packet(5),hits:[{...hit,attackerId:'outsider'}]}])expect(ledger.accept(p)).toBe(false);
 expect(ledger.accept(packet(5))).toBe(true);expect(ledger.accept(packet(4))).toBe(false);
});
it('detaches accepted effects from packets and bounds a stalled renderer queue',()=>{
 const ledger=new ConfirmedEventLedger('one',['a','b'],0),p=packet(1);ledger.accept(p);p.hits[0]={...hit,damage:99};expect(ledger.drain()[0]!.damage).toBe(3);
 for(let tick=2;tick<400;tick++)ledger.accept(packet(tick));expect(ledger.drain()).toHaveLength(256);
});

it('keeps confirmed audio events while marking stale contact visuals and preserving server coordinates',()=>{
 const ledger=new ConfirmedEventLedger('one',['a','b'],0);
 ledger.accept(packet(5));ledger.accept(packet(6));
 const hits=ledger.drain(18);
 expect(hits.map(h=>h.presentation)).toEqual([
  {tick:5,ageTicks:13,contactVisuals:false},{tick:6,ageTicks:12,contactVisuals:true},
 ]);
 expect(hits.map(h=>[h.worldX,h.worldY])).toEqual([[10,30],[10,30]]);
 expect(ledger.drain(18)).toEqual([]);expect(ledger.accept(packet(6))).toBe(false);
});
it('does not show a contact visual before its presentation tick',()=>{
 const ledger=new ConfirmedEventLedger('one',['a','b'],0);ledger.accept(packet(5));
 expect(ledger.drain(4)[0]?.presentation).toEqual({tick:5,ageTicks:0,contactVisuals:false});
});

it('preserves original ordinals when the bounded queue drops a partial old packet',()=>{
 const ledger=new ConfirmedEventLedger('one',['a','b'],0);
 // 63 + 64*4 = 319, so trimming to 256 leaves tick 1 absent;
 // another 1-hit tick trims the first survivor to original ordinal 1.
 ledger.accept({...packet(1),hits:Array.from({length:63},()=>({...hit}))});
 for(let tick=2;tick<=5;tick++)ledger.accept({...packet(tick),hits:Array.from({length:64},()=>({...hit}))});
 ledger.accept(packet(6));const hits=ledger.drain(6,true);
 expect(hits).toHaveLength(256);expect(hits[0]!.presentation).toMatchObject({tick:2,ordinal:1});expect(hits.at(-1)!.presentation).toMatchObject({tick:6,ordinal:0});
});
