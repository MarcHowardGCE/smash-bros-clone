// Shared geometry for menu SVGs and the world-space Pixi indicators.
// The dark numeral and silhouette both identify the seat without colour.
const emblems = [
  { color: '#7cbab0', outline: Array.from({length: 32}, (_, i) =>
      [Math.cos(i * Math.PI / 16) * 10, Math.sin(i * Math.PI / 16) * 10]).flat(),
    digit: [-3,-3, 0,-5, 0,5, -3,5, 3,5] },
  { color: '#db889a', outline: [0,-12, 12,0, 0,12, -12,0],
    digit: [-3,-3, -2,-5, 2,-5, 3,-3, 3,-1, -3,5, 3,5] },
  { color: '#e0b567', outline: [-10,-10, 10,-10, 9,5, 0,11, -9,5],
    digit: [-3,-5, 3,-5, 0,-1, 3,0, 3,3, 1,5, -3,5] },
  { color: '#a796d4', outline: [-10,-10, 10,-10, 10,10, -10,10],
    digit: [1,-5, -4,2, 4,2, 2,2, 2,-5, 2,5] },
];

export function seatEmblem(slot: number) {
  return emblems[slot] ?? emblems[0]!;
}

export function seatBadge(slot: number): string {
  const {color, outline, digit} = seatEmblem(slot);
  return `<svg class="seat-badge" data-badge="${slot}" viewBox="-15 -15 30 30" aria-hidden="true" focusable="false" stroke-linejoin="round">
    <polygon points="${outline.join(' ')}" stroke="#fff0cc" stroke-width="5" />
    <polygon points="${outline.join(' ')}" fill="${color}" stroke="#1a1221" stroke-width="2.5" />
    <polyline points="${digit.join(' ')}" fill="none" stroke="#1a1221" stroke-width="2.5" stroke-linecap="round" />
  </svg>`;
}

export function markerHeight(characterId?: string): number {
  if (characterId === 'abe-lincoln' || characterId === 'loopy') return 100;
  return characterId === 'mr-wrong' ? 90 : 80;
}

interface Anchor {
  slotIndex: number;
  characterId?: string;
  x: number;
  y: number;
  isKnockedOut?: boolean;
  stocks?: number;
  isGrounded?: boolean;
  ledgeId?: string | null;
  respawnTimer?: number;
}

type Deck = { x: number; y: number; width: number };

/** Screen-space direction of the nearest return path. Hide on the deck or during a catch. */
export function recoveryDirection(p: Anchor, deck?: Deck): -1 | 0 | 1 {
  if (!deck || p.isGrounded !== false || p.ledgeId || p.isKnockedOut || p.stocks === 0 ||
      (p.respawnTimer ?? 0) > 0) return 0;
  if (p.x < deck.x) return 1;
  if (p.x > deck.x + deck.width) return -1;
  return 0;
}

// Pack only markers at the same height. Center each group on the fighters
// beneath it so a crowd never pushes a lone observer to one side.
export function markerOffsets(players: Iterable<Anchor>, deck?: Deck): number[] {
  const anchors = [...players]
    .filter(p => !p.isKnockedOut && p.stocks !== 0)
    .map(p => ({slot:p.slotIndex, x:p.x, y:p.y - markerHeight(p.characterId), returnCue: recoveryDirection(p, deck) !== 0}))
    .sort((a,b) => a.x - b.x || a.slot - b.slot);
  const gap = 30;
  const overlaps = (i: number, j: number) => {
    const a = anchors[i]!, b = anchors[j]!;
    const lower = a.y > b.y ? a : b;
    return Math.abs(a.y - b.y) < gap + (lower.returnCue ? 16 : 0);
  };
  // Sweep in both directions. Averaging two valid layouts preserves the
  // minimum spacing, even when different rows intersect in a chain.
  const left = anchors.map(p => p.x);
  const right = left.slice();
  for (let i = 0; i < anchors.length; i++) {
    for (let j = 0; j < i; j++) {
      if (overlaps(i, j)) right[i] = Math.max(right[i]!, right[j]! + gap);
    }
  }
  const offsets = [0,0,0,0];
  for (let i = anchors.length - 1; i >= 0; i--) {
    for (let j = i + 1; j < anchors.length; j++) {
      if (overlaps(i, j)) left[i] = Math.min(left[i]!, left[j]! - gap);
    }
    offsets[anchors[i]!.slot] = (left[i]! + right[i]!) / 2 - anchors[i]!.x;
  }
  return offsets;
}
