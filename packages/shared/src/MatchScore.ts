import type { HitEventData, PlayerId } from './types/GameState.js';

export interface MatchTotals {
  hits: number;
  blocks: number;
  parries: number;
}

/** One instance per match. Consume each simulation event batch once, before clearing
 * it. Render frames, resync snapshots and predicted effects never write scores. */
export class MatchScore {
  private readonly rows = new Map<PlayerId, MatchTotals>();

  record(events: readonly Pick<HitEventData, 'attackerId' | 'defenderId' | 'contact'>[]): void {
    for (const { attackerId, defenderId, contact } of events) {
      const key = contact === 'block' ? 'blocks' : contact === 'parry' ? 'parries' : 'hits';
      const player = key === 'hits' ? attackerId : defenderId;
      const row = this.rows.get(player) ?? { hits: 0, blocks: 0, parries: 0 };
      row[key]++;
      this.rows.set(player, row);
    }
  }

  totals(id: PlayerId): MatchTotals {
    return { hits: 0, blocks: 0, parries: 0, ...this.rows.get(id) };
  }
}
