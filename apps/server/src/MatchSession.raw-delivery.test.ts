import {it,expect,vi} from 'vitest';
import {decode} from '@msgpack/msgpack';
import {MatchSession} from './MatchSession.js';
it('suppresses routine encoding/delivery but retains canonical publication, sync and final state',()=>{
 const broadcast=vi.fn(),after=vi.fn(),session=new MatchSession({playerIds:['a','b'],characterIds:{a:'all-rounder',b:'all-rounder'},shouldBroadcast:()=>false,onBroadcast:broadcast,onMatchOver:vi.fn()});
 session.setCanonicalInputSource(undefined,after);
 (session as any).broadcastState();expect(broadcast).not.toHaveBeenCalled();expect(after).toHaveBeenCalledOnce();
 const sync=vi.fn();session.syncState(sync);expect((decode(sync.mock.calls[0]![0])as any).matchPhase).toBe('match');
 (session as any).engine.forfeitPlayer('b');(session as any).broadcastState();expect(broadcast).toHaveBeenCalledOnce();expect((decode(broadcast.mock.calls[0]![0])as any).matchPhase).toBe('result');expect(after).toHaveBeenCalledTimes(2);
});
it('keeps routine legacy delivery by default',()=>{
 const broadcast=vi.fn(),session=new MatchSession({playerIds:['a','b'],characterIds:{a:'all-rounder',b:'all-rounder'},onBroadcast:broadcast,onMatchOver:vi.fn()});
 (session as any).broadcastState();expect(broadcast).toHaveBeenCalledOnce();
});

it('scores resolved contacts once across suppressed delivery, sync and a final forfeit', () => {
  const session = new MatchSession({ playerIds: ['a','b'], characterIds: { a:'all-rounder', b:'all-rounder' },
    shouldBroadcast: () => false, onBroadcast: vi.fn(), onMatchOver: vi.fn() });
  const hit = { attackerId: 'a', defenderId: 'b' };
  const internal = session as any;
  for (const contact of ['light', 'block', 'heavy', 'parry']) internal.engine.hitEvents.push({ ...hit, contact });
  session.syncState(vi.fn());
  internal.broadcastState();
  internal.broadcastState();
  internal.engine.hitEvents.push({ ...hit, contact: 'heavy' });
  session.forfeitPlayer('b');
  expect(session.score.totals('a')).toEqual({ hits: 3, blocks: 0, parries: 0 });
  expect(session.score.totals('b')).toEqual({ hits: 0, blocks: 1, parries: 1 });
});
