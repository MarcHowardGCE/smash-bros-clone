import {it,expect} from 'vitest';
import {GameEngine} from '@smash/engine/simulation';
import {SettledSnapshotCache} from './SettledSnapshotCache.js';
import {GameClient} from './GameClient.js';
const snapshot=()=>new GameEngine({playerIds:['a','b']}).getSnapshot(10,{a:7});
it('detaches accepted snapshots and reads including nested KO and ledge state',()=>{
 const cache=new SettledSnapshotCache(),s=snapshot();s.ledges.left='a';cache.publish(s);s.players.a!.percent=999;s.ledges.left=null;
 const read=cache.read()!;expect(read.players.a!.percent).toBe(0);expect(read.ledges.left).toBe('a');expect(read.lastConfirmedSeq.a).toBe(7);
 read.players.a!.stocks=0;expect(cache.read()!.players.a!.stocks).toBe(3);
});
it('preserves only settled results on closed disposal, and clears on a new match',()=>{
 const cache=new SettledSnapshotCache(),s=snapshot();cache.publish(s);cache.clear(true);expect(cache.read()).toBeNull();
 s.matchPhase='result';s.winnerId='a';s.players.b!.stocks=0;cache.publish(s);cache.clear(true);expect(cache.read()!.winnerId).toBe('a');cache.clear();expect(cache.read()).toBeNull();
});
it('keeps legacy snapshots as fallback while exposing settled canonical results',()=>{
 const cache=new SettledSnapshotCache(),raw=snapshot(),c=Object.create(GameClient.prototype) as any;
 Object.assign(c,{settledCanonical:cache,canonicalPilot:{mode:'canonical'},interpolationBuffer:{getLatestSnapshot:()=>raw}});
 const s=snapshot();s.tick=4;cache.publish(s);expect(c.getLatestSnapshot().tick).toBe(4);
 c.canonicalPilot.mode='legacy';expect(c.getLatestSnapshot()).toBe(raw);
 s.matchPhase='result';cache.publish(s);expect(c.getLatestSnapshot().matchPhase).toBe('result');cache.clear();expect(c.getLatestSnapshot()).toBe(raw);
});
