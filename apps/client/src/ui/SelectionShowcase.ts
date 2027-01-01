import { getMoveDataForCharacter } from '@smash/engine';
import { CHARACTER_REGISTRY, isPack04FighterId, isPlayableCharacterId, MoveId } from '@smash/shared';

export function forwardTilt(id: string) {
  if (!isPlayableCharacterId(id)) return;
  const move = getMoveDataForCharacter(id, MoveId.FORWARD_TILT);
  const reach = Math.max(...move.hitboxPerActiveFrame.map(hit => hit.offsetX + hit.radius));
  return { startup:move.startupFrames, active:move.activeFrames, reach };
}

// Keep a stable table height and scale while browsing the full roster.
const maxReach = Math.max(1, ...Object.keys(CHARACTER_REGISTRY).map(id => forwardTilt(id)?.reach ?? 0));

export function tiltComparison(ids: string[]): string {
  const moves = ids.map(forwardTilt);
  return `<tr class="tilt-comparison"><th scope="row">Forward tilt</th>${moves.map(move => move
    ? `<td title="Startup in frames and forward hitbox extent in game units">
        <span class="tilt-stats"><b>${move.startup}f start</b> <span>${move.reach} reach</span></span>
        <span class="fighter-stat-meter" style="--fill:${move.reach / maxReach * 100}%" aria-hidden="true"></span>
      </td>` : '<td>—</td>').join('')}</tr>`;
}

type Playback = { id:string; locked:boolean; timer?:ReturnType<typeof setTimeout> };
const playbacks = new WeakMap<HTMLPictureElement, Playback>();

// Each seat owns its playback. The idle picture stays mounted until the small
// strip has decoded. Stale loads and timers cannot change a later choice.
export function showcase(picture: HTMLPictureElement | null, id: string, locked: boolean, replay = false) {
  if (!picture) return;
  const previous = playbacks.get(picture);
  if (previous?.id === id && previous.locked === locked && (!replay || locked)) return;
  clearTimeout(previous?.timer);
  playbacks.delete(picture);
  picture.toggleAttribute('data-confirmed', locked);
  delete picture.dataset.pose;
  delete picture.dataset.showcase;
  picture.style.removeProperty('--showcase');
  if (!isPack04FighterId(id)) return;
  const current: Playback = {id, locked};
  playbacks.set(picture, current);
  picture.dataset.showcase = id;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  if (!locked && reduced?.matches) return;
  const strip = new Image();
  if (!strip.decode) return;
  strip.src = (import.meta.env.BASE_URL || '/') + 'menu-art/' + id + '-select-showcase.webp';
  const valid = () => picture.isConnected && playbacks.get(picture) === current;
  void strip.decode().then(() => {
    if (!valid()) return;
    picture.style.setProperty('--showcase', 'url("' + strip.src + '")');
    if (locked) {
      picture.dataset.pose = 'lock';
      return;
    }
    const move = forwardTilt(id)!;
    // One slow demonstration. Let startup and active time scale with the
    // actual move, then show the recovery drawing before returning to idle.
    const phases = [
      {pose:'windup', duration:move.startup * 48},
      {pose:'strike', duration:move.active * 80},
      {pose:'recover', duration:230},
    ];
    const advance = () => {
      if (!valid()) return;
      const phase = phases.shift();
      if (!phase || reduced?.matches) {
        delete picture.dataset.pose;
        return;
      }
      picture.dataset.pose = phase.pose;
      current.timer = setTimeout(advance, phase.duration);
    };
    current.timer = setTimeout(advance, replay ? 0 : 420);
  }, () => {
    // Optional artwork. Browsing, Ready and the gameplay art gate are independent.
    if (valid()) playbacks.delete(picture);
  });
}
