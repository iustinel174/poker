import { Card, SUIT_NAME, rankName, rankPlural } from './cards';
import { HandCategory, HandValue, evaluate } from './evaluator';

export interface Draws {
  flushDraw: boolean;
  /** Suit of the flush draw, if any. */
  flushSuit?: Card['suit'];
  openEnded: boolean;
  gutshot: boolean;
  /** Number of "clean-ish" outs to improve to a straight or flush. */
  outs: number;
}

/** Straight / flush draws that use at least one hole card. Only meaningful before the river. */
export function findDraws(hole: Card[], board: Card[]): Draws {
  const res: Draws = { flushDraw: false, openEnded: false, gutshot: false, outs: 0 };
  if (board.length < 3 || board.length >= 5) return res;
  const all = [...hole, ...board];
  const made = evaluate(all);
  if (made.category >= HandCategory.Straight) return res;

  // Flush draw: exactly four of a suit, at least one from the hole.
  for (const s of ['s', 'h', 'd', 'c'] as const) {
    const cnt = all.filter((c) => c.suit === s).length;
    if (cnt === 4 && hole.some((c) => c.suit === s)) {
      res.flushDraw = true;
      res.flushSuit = s;
    }
  }

  // Straight draws: count ranks that would complete a straight using a hole card.
  const ranks = new Set<number>(all.map((c) => c.rank));
  if (ranks.has(14)) ranks.add(1);
  const holeRanks = new Set<number>(hole.flatMap((c) => (c.rank === 14 ? [14, 1] : [c.rank])));
  const completing: number[] = [];
  for (let r = 1; r <= 14; r++) {
    if (ranks.has(r)) continue;
    const test = new Set(ranks);
    test.add(r);
    for (let high = 14; high >= 5; high--) {
      let ok = true;
      let usesHole = false;
      for (let k = high; k > high - 5; k--) {
        if (!test.has(k)) ok = false;
        if (holeRanks.has(k)) usesHole = true;
      }
      if (ok && usesHole) {
        completing.push(r);
        break;
      }
    }
  }
  const uniq = [...new Set(completing.map((r) => (r === 1 ? 14 : r)))];
  if (uniq.length >= 2) res.openEnded = true;
  else if (uniq.length === 1) res.gutshot = true;

  const straightOuts = uniq.length * 4;
  const flushOuts = res.flushDraw ? 9 : 0;
  // Overlap: straight cards of the flush suit are counted once.
  res.outs = flushOuts + straightOuts - (res.flushDraw && straightOuts ? uniq.length : 0);
  return res;
}

export type StrengthClass = 'weak' | 'draw' | 'medium' | 'strong' | 'monster';

/** Does the player's best hand actually use their hole cards (vs. just playing the board)? */
export function usesHoleCards(hole: Card[], board: Card[]): boolean {
  if (board.length < 5) return true;
  const mine = evaluate([...hole, ...board]);
  const boardOnly = evaluate(board);
  return mine.score > boardOnly.score;
}

/** Classify a hand for coaching and for the bots, from category + equity + draws. */
export function classify(hole: Card[], board: Card[], equity: number): StrengthClass {
  if (board.length === 0) {
    if (equity >= 0.7) return 'monster';
    if (equity >= 0.55) return 'strong';
    if (equity >= 0.4) return 'medium';
    return 'weak';
  }
  const h = evaluate([...hole, ...board]);
  const d = findDraws(hole, board);
  if (h.category >= HandCategory.FullHouse || (h.category >= HandCategory.Straight && equity > 0.8)) return 'monster';
  if (equity >= 0.75) return 'monster';
  if (equity >= 0.55 && h.category >= HandCategory.OnePair) return 'strong';
  if (equity >= 0.38 && h.category >= HandCategory.OnePair) return 'medium';
  if ((d.flushDraw || d.openEnded) && board.length < 5) return 'draw';
  if (equity >= 0.5) return 'medium';
  return 'weak';
}

/** "Pair of Queens" style description of what the player currently holds. */
export function describeHolding(hole: Card[], board: Card[]): string {
  if (board.length === 0) {
    const [a, b] = hole;
    if (a.rank === b.rank) return `a pocket pair of ${rankPlural(a.rank)}`;
    const hi = Math.max(a.rank, b.rank);
    const lo = Math.min(a.rank, b.rank);
    const suited = a.suit === b.suit ? ' suited' : '';
    return `${rankName(hi)}-${rankName(lo)}${suited}`;
  }
  const h: HandValue = evaluate([...hole, ...board]);
  return h.name;
}

export function flushDrawText(d: Draws): string {
  return d.flushSuit ? `four ${SUIT_NAME[d.flushSuit].toLowerCase()}` : 'four of one suit';
}

/** Pairing details on the board, used by the coach: top pair / overpair / etc. */
export function pairQuality(hole: Card[], board: Card[]): 'overpair' | 'top' | 'middle' | 'bottom' | 'underpair' | 'board' | null {
  if (board.length < 3) return null;
  const h = evaluate([...hole, ...board]);
  if (h.category !== HandCategory.OnePair) return null;
  const pr = h.ranks[0];
  const boardRanks = [...new Set(board.map((c) => c.rank))].sort((a, b) => b - a);
  const pocket = hole[0].rank === hole[1].rank;
  if (!hole.some((c) => c.rank === pr)) return 'board';
  if (pocket) return pr > boardRanks[0] ? 'overpair' : 'underpair';
  if (pr === boardRanks[0]) return 'top';
  if (pr === boardRanks[boardRanks.length - 1]) return 'bottom';
  return 'middle';
}
