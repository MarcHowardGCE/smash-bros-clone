import { expect, it } from 'vitest';
import { MoveId } from '@smash/shared';
import { ImpactSpark } from './ImpactSpark.js';
import { PredictedImpacts } from '../../network/PredictedImpacts.js';
import { ConfirmedEventLedger } from '../../network/ConfirmedEventLedger.js';
import { markerOffsets, recoveryDirection } from '../../SeatIdentity.js';

it('corrects a provisional body hit to a parry at the same age and drains confirmation only once', () => {
  const timeline = new PredictedImpacts('play');
  const hit = {attackerId:'a',defenderId:'b',moveId:MoveId.JAB,damage:3,knockbackMagnitude:8,worldX:12,worldY:30};
  const predicted = {...hit,contact:'light' as const,impactPoint:{x:9,y:19}};
  const first = timeline.project(11,9,t => t === 10 ? {hits:[predicted]} : undefined)[0]!;
  expect(first).toMatchObject({x:9,y:19,contact:'light',age:1});
  const parry = {...hit,contact:'parry' as const,damage:0};
  const ledger = new ConfirmedEventLedger('play',['a','b'],0);
  const packet = {epoch:'play',version:2,tick:10,hits:[parry]};
  expect(ledger.accept({...packet,hits:[{...hit,impactPoint:{x:NaN,y:1}}]})).toBe(false);
  expect(ledger.accept({...packet,hits:[{...hit,contact:'unknown'}]})).toBe(false);
  expect(ledger.accept(packet)).toBe(true);
  timeline.confirm(10,ledger.drain());
  expect(ledger.accept(packet)).toBe(false);
  expect(ledger.drain()).toEqual([]);
  const next = timeline.project(15,15,() => undefined);
  expect(next).toHaveLength(1);
  expect(next[0]).toMatchObject({id:first.id,age:5,contact:'parry',x:12,y:30});
  const spark = new ImpactSpark(false);
  spark.start(first.x,first.y,first.contact);
  const size = spark.container.scale.x;
  spark.present(first.x,first.y,6,first.contact);
  expect(spark.container.scale.x).toBe(size);
  const alpha = spark.container.alpha;
  spark.present(12,22,6,next[0]!.contact);
  expect(spark.container.label).toBe('impact-parry');
  expect(spark.container.alpha).toBe(alpha);
  for (let i = 0; i < 4; i++) spark.tick();
  expect(spark.done).toBe(true);
  expect(spark.container.visible).toBe(false);
  spark.present(12,22,3,'block');
  expect(spark.container.visible).toBe(true);
  expect(spark.container.label).toBe('impact-block');
  spark.destroy();
});

it('packs returning fighters vertically and suppresses arrows at ledge catch, KO and respawn', () => {
  const deck = {x:100,y:500,width:1080};
  const player = {x:50,y:510,isGrounded:false,slotIndex:0};
  const offsets = markerOffsets([player,{...player,y:472,slotIndex:1}],deck);
  expect(offsets[1]! - offsets[0]!).toBeGreaterThanOrEqual(30);
  for (const change of [{x:100},{ledgeId:'left'},{isKnockedOut:true},{respawnTimer:1},{stocks:0},{isGrounded:true}])
    expect(recoveryDirection({...player,...change},deck)).toBe(0);
});
