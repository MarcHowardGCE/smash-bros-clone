import { seatBadge } from '../SeatIdentity';
import type { PlayerId, MatchTotals } from '@smash/shared';
import type { StageConfig } from '../stages/stageConfig';
import { escapeHtml, fighterPortrait } from './selectionContent';
import { worldArtwork } from './WorldPreview';

export interface ResultFighter {
  playerId: PlayerId;
  slotIndex: number;
  id: string;
  displayName: string;
  stocks?: number;
  score?: MatchTotals;
}

export interface MatchResult {
  stage: StageConfig;
  fighters: readonly ResultFighter[];
  playWinner?: (canvas: HTMLCanvasElement) => void;
}

export function matchPause(online: boolean, confirming: boolean, pausePrompt: string, confirmPrompt: string): string {
  const mode = online ? 'Online match' : 'Local match';
  const actions = confirming ? `
    <p>${online ? 'Leaving forfeits your place in this online match.' : 'Leaving ends this local match.'}</p>
    <div class="pause-action-row"><button id="pause-stay-btn" class="menu-quiet workspace-primary">Stay</button>
      <button id="confirm-leave-match-btn" class="menu-quiet">Leave Match</button></div>` : `
    <p>${online ? 'The match is paused for everyone in the room.' : 'The match is paused on this device.'}</p>
    <div class="pause-action-row"><button id="resume-btn" class="menu-quiet workspace-primary">Resume · ${pausePrompt}</button>
      <button id="visual-settings-btn" class="menu-quiet">Visual accessibility</button></div>
    <div id="audio-settings-container"></div>
    <footer><button id="main-menu-btn" class="menu-quiet">Leave Match</button></footer>`;
  return `<section class="menu-workspace pause-menu" aria-labelledby="match-pause-title">
    <header><span class="menu-kicker">${mode}</span><h1 id="match-pause-title">${confirming ? 'Leave match?' : 'PAUSED'}</h1></header>
    ${actions}
    <p class="menu-hint">↑↓ Navigate · ←→ Adjust · Enter / ${confirmPrompt} Select</p>
  </section>`;
}

export function matchResult(
  message: string, winnerId: PlayerId | null, online: boolean, result?: MatchResult, canChangeFighters = false,
  confirm = 'Confirm',
): string {
  const winner = result?.fighters.find(fighter => fighter.playerId === winnerId);
  const art = result ? ` style="--result-art:url('${escapeHtml(worldArtwork(result.stage))}')"` : '';
  const rows = result?.fighters.map(fighter => {
    const won = fighter.playerId === winnerId;
    const outcome = won ? 'Winner' : winnerId ? 'Finished' : 'Draw';
    const stocks = fighter.stocks === undefined ? '' : ` · ${fighter.stocks} ${fighter.stocks === 1 ? 'stock' : 'stocks'} left`;
    return `<tr class="result-seat" data-winner="${won}" data-slot="${fighter.slotIndex}">
      <th scope="row"><div>${seatBadge(fighter.slotIndex)}<span><b>P${fighter.slotIndex+1}</b> ${escapeHtml(fighter.displayName)}
        <small>${outcome}${stocks}</small></span></div></th>
      <td>${fighter.score?.hits ?? '—'}</td><td>${fighter.score?.blocks ?? '—'}</td><td>${fighter.score?.parries ?? '—'}</td>
    </tr>`;
  }).join('');
  return `<section class="menu-workspace match-result" aria-labelledby="match-result-title"${art}>
    <div class="result-feature">
      <h1 id="match-result-title">${escapeHtml(message)}</h1>
      ${winner ? `<div class="result-pose" aria-hidden="true">
        <img src="${escapeHtml(fighterPortrait(winner.id))}" alt=""><canvas hidden></canvas>
      </div><p class="result-fighter-name">${escapeHtml(winner.displayName)}</p>` : ''}
    </div>
    <div class="result-board">
      <div class="result-heading"><span class="menu-kicker">${online ? 'Private room' : 'Local play'} / Final score</span>
        <h2>${escapeHtml(result?.stage.displayName ?? 'Match results')}</h2></div>
      ${rows ? `<table class="result-lineup" aria-label="Match results">
        <thead><tr><th scope="col">Fighter</th><th scope="col">Hits</th><th scope="col">Blocks</th><th scope="col">Parries</th></tr></thead>
        <tbody>${rows}</tbody></table>` : ''}
      <footer>
        <p class="rematch-status" role="status" aria-atomic="true">${online ? 'Ready up to replay in this room.' : 'Same fighters and world'}</p>
        <div class="result-actions">
          <button id="${online ? 'play-again-btn' : 'local-play-again-btn'}" class="menu-quiet workspace-primary">${online ? 'Ready for Rematch' : 'Rematch'}</button>
          ${canChangeFighters ? '<button id="result-change-fighters-btn" class="menu-quiet">Change Fighters</button>' : ''}
          <button id="main-menu-btn" class="menu-quiet">Main Menu</button>
        </div>
        <p class="menu-hint result-hint">↑↓ Navigate &nbsp; · &nbsp; Enter / ${confirm} Select</p>
      </footer>
    </div>
  </section>`;
}
