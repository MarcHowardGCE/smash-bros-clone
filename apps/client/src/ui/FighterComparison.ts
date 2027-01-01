import { showcase, tiltComparison } from './SelectionShowcase';
import { CHARACTER_REGISTRY, isPack04FighterId, isPlayableCharacterId } from '@smash/shared';
import type { FighterChoice } from '../local/types';
import { escapeHtml, fighterPortrait, FIGHTER_PRESENTATION } from './selectionContent';

const metrics = [
  { label: 'Weight', key: 'fighterWeight', decimals: 0 },
  { label: 'Run speed', key: 'runSpeed', decimals: 2 },
  { label: 'Air speed', key: 'airSpeed', decimals: 2 },
] as const;

export function selectionPortrait(id: string, size: 'hero' | 'tile'): string {
  if (Object.hasOwn(FIGHTER_PRESENTATION, id)) {
    return (import.meta.env.BASE_URL || '/') + 'menu-art/' + id + '-select-' + size + (size === 'tile' && isPack04FighterId(id) ? '-v2' : '') + '.webp';
  }
  return fighterPortrait(id);
}

export function selectionIdle(id: string): string {
  if (!Object.hasOwn(FIGHTER_PRESENTATION, id)) return '';
  return (import.meta.env.BASE_URL || '/') + 'menu-art/' + id + (isPack04FighterId(id) ? '-select-idle-v2.webp' : '-select-idle.webp');
}

export function updateSelectionArtwork(image: HTMLImageElement, portrait: string, idle: string): void {
  const picture = image.closest('picture');
  const source = picture?.querySelector('source');
  if (image.getAttribute('src') === portrait && (source?.getAttribute('srcset') ?? '') === idle) return;

  // A reused image can keep painting its last decoded resource while the new one loads.
  const current = picture ?? image;
  const replacement = current.cloneNode(true) as HTMLPictureElement | HTMLImageElement;
  const nextImage = picture ? replacement.querySelector('img')! : replacement;
  const nextSource = replacement.querySelector('source');
  if (idle) nextSource?.setAttribute('srcset', idle);
  else nextSource?.removeAttribute('srcset');
  if (portrait) nextImage.setAttribute('src', portrait);
  else nextImage.removeAttribute('src');
  current.replaceWith(replacement);
}

export function fighterTile(fighter: FighterChoice, faceoff = false): string {
  return `<img src="${faceoff ? selectionPortrait(fighter.id, 'tile') : fighterPortrait(fighter.id)}" alt="" draggable="false"><span>${escapeHtml(fighter.displayName)}</span>`;
}

export function fighterComparison(root: HTMLElement, roster: readonly FighterChoice[], faceoff = false) {
  const multi = root.querySelector('.fighter-picker-multiplayer') !== null;
  let locked = false;
  let rivalLocked = false;
  let current = roster[0];
  let reference = roster[1] ?? current;
  const artwork = faceoff ? '<picture><source media="(prefers-reduced-motion: no-preference)"><img alt=""></picture>' : '<img alt="">';
  const comparison = root.querySelector<HTMLElement>('.fighter-comparison')!;
  const profile = `${artwork}<div><small data-role></small><h2></h2><p></p></div>`;
  comparison.innerHTML = `
    <div class="fighter-hero">${profile}</div>
    ${faceoff ? `<div class="fighter-rival">${profile}</div>` : ''}
    <div class="fighter-stat-sheet"><div class="fighter-stat-heading"><span class="menu-kicker">Fighter comparison</span>
      <button type="button" class="menu-quiet" id="fighter-compare-next" title="Cycle comparison fighter">Next fighter ▸</button></div>
      <div data-comparison-values aria-live="polite"></div>
    </div>`;
  const hero = comparison.querySelector('.fighter-hero')!;
  const values = comparison.querySelector<HTMLElement>('[data-comparison-values]')!;
  const next = comparison.querySelector<HTMLButtonElement>('#fighter-compare-next')!;
  next.disabled = roster.length < 2;
  function updateProfile(panel: Element, { id, displayName }: FighterChoice, ready: boolean, replay: boolean): void {
    const info = FIGHTER_PRESENTATION[id];
    panel.querySelector('[data-role]')!.textContent = info?.role ?? '';
    panel.querySelector('h2')!.textContent = displayName;
    panel.querySelector('p')!.textContent = info?.pitch ?? '';
    const image = panel.querySelector('img')!;
    const portrait = faceoff ? selectionPortrait(id, 'hero') : fighterPortrait(id);
    updateSelectionArtwork(image, portrait, faceoff ? selectionIdle(id) : '');
    if (faceoff && !multi) showcase(panel.querySelector('picture'), id, ready, replay);
  }
  function render(replay = false): void {
    if (!current || !reference) return;
    const info = FIGHTER_PRESENTATION[current.id];
    updateProfile(hero, current, locked, replay);
    const rival = comparison.querySelector('.fighter-rival');
    if (rival) updateProfile(rival, reference, rivalLocked, replay);
    const ids = [current.id, reference.id];
    const stats = ids.map(id => isPlayableCharacterId(id) ? CHARACTER_REGISTRY[id] : undefined);
    values.innerHTML = `<table><caption class="menu-visually-hidden">Fighter gameplay stats</caption><thead><tr><th scope="col">Stat</th>
      <th scope="col">${escapeHtml(current.displayName)}</th><th scope="col">${escapeHtml(reference.displayName)}</th></tr></thead>
      <tbody>${metrics.map(({label,key,decimals}) => {
        const max = Math.max(1, ...Object.values(CHARACTER_REGISTRY).map(entry => entry[key] ?? 0));
        const cells = stats.map(entry => {
          const value = entry?.[key];
          if (value === undefined) return '<td>—</td>';
          return `<td><b>${value.toFixed(decimals)}</b><span class="fighter-stat-meter" aria-hidden="true" style="--fill:${value / max * 100}%"></span></td>`;
        });
        return `<tr><th scope="row">${label}</th>${cells.join('')}</tr>`;
      }).join('')}${faceoff ? tiltComparison(ids) : ''}</tbody></table>
      ${info ? `<p class="fighter-tradeoff"><span><b>Strength</b> ${escapeHtml(info.strength)}</span><span><b>Tradeoff</b> ${escapeHtml(info.trade)}</span></p>` : ''}`;
  }
  function cycle(delta = 1): void {
    if (roster.length < 2) return;
    const index = reference ? roster.indexOf(reference) : 0;
    const nextIndex = (index + delta + roster.length) % roster.length;
    const nextFighter = roster[nextIndex];
    rivalLocked = false;
    reference = nextFighter?.id === current?.id
      ? roster[(nextIndex + delta + roster.length) % roster.length]
      : nextFighter;
    render();
  }
  next.addEventListener('click', () => cycle());
  render();
  return {
    next, cycle,
    show(fighter: FighterChoice, opponent?: FighterChoice, ready = false, otherReady = false, replay = false) {
      current = fighter;
      if (opponent) reference = opponent;
      locked = ready;
      rivalLocked = otherReady;
      render(replay);
    },
  };
}
