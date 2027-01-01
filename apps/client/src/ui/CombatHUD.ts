import type { RenderPlayerState } from '../network/InterpolationBuffer';
import { seatBadge, seatEmblem } from '../SeatIdentity';
import { selectionPortrait } from './FighterComparison';
import { FIGHTER_PRESENTATION } from './selectionContent';

function createSeat(slot: number) {
  const root = document.createElement('div');
  root.className = 'combat-seat';
  root.dataset.seat = String(slot);
  root.style.setProperty('--seat', seatEmblem(slot).color);
  root.innerHTML = `<div class="combat-face"><img alt="" draggable="false">${seatBadge(slot)}</div>
    <div class="combat-info">
      <div class="combat-name"><b>P${slot+1}</b> <span></span></div>
      <div class="combat-readout"><strong></strong><div class="combat-stocks"></div></div>
    </div>`;
  const img = root.querySelector('img')!;
  const name = root.querySelector('.combat-name span')!;
  const damage = root.querySelector('strong')!;
  const lives = root.querySelector<HTMLElement>('.combat-stocks')!;
  let lastPercent = -1;
  let lastStocks = -1;
  let lastCharacter = '';
  return {
    root,
    update(player: RenderPlayerState, mine: boolean, damageColor: (percent: number) => string) {
      const id = player.characterId ?? 'all-rounder';
      if (lastCharacter !== id) {
        lastCharacter = id;
        name.textContent = FIGHTER_PRESENTATION[id]?.name ?? id;
        img.src = selectionPortrait(id, 'tile');
      }
      if (root.hasAttribute('data-mine') !== mine) root.toggleAttribute('data-mine', mine);
      const percent = Math.floor(player.percent ?? 0);
      if (lastPercent !== percent) {
        lastPercent = percent;
        damage.textContent = percent + '%';
        damage.style.color = damageColor(percent);
      }
      const stocks = Math.max(0, player.stocks ?? 0);
      if (lastStocks !== stocks) {
        lastStocks = stocks;
        lives.setAttribute('aria-label', stocks + (stocks === 1 ? ' stock' : ' stocks'));
        lives.innerHTML = stocks > 4 ? '×' + stocks :
          '<i></i>'.repeat(stocks) + '<i class="spent"></i>'.repeat(Math.max(0, 3 - stocks));
        root.toggleAttribute('data-out', stocks === 0);
      }
    },
  };
}

// Keep decoded portraits and unchanged text nodes across render ticks.
export class CombatHUD {
  private seats = new Map<number, ReturnType<typeof createSeat>>();

  update(panel: HTMLElement, players: Iterable<RenderPlayerState>, myId: string | null,
    damageColor: (percent: number) => string): void {
    let active = 0;
    for (const player of players) {
      const slot = player.slotIndex;
      active |= 1 << slot;
      let seat = this.seats.get(slot);
      if (!seat) {
        seat = createSeat(slot);
        this.seats.set(slot, seat);
        seat.root.style.order = String(slot);
        panel.append(seat.root);
      }
      seat.update(player, player.id === myId, damageColor);
    }
    for (const [slot, seat] of this.seats) {
      if (!(active & (1 << slot))) {
        seat.root.remove();
        this.seats.delete(slot);
      }
    }
  }
}
