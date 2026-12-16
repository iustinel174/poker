import { Card, RANKS, rankLabel } from '../engine/cards';

/** Bill Chen's formula: a classic quick estimate of starting-hand strength (about -1 .. 20). */
export function chenScore(a: Card, b: Card): number {
  const hi = Math.max(a.rank, b.rank);
  const lo = Math.min(a.rank, b.rank);
  const pts = (r: number) => (r === 14 ? 10 : r === 13 ? 8 : r === 12 ? 7 : r === 11 ? 6 : r / 2);
  let score = pts(hi);
  if (hi === lo) return Math.max(5, score * 2);
  if (a.suit === b.suit) score += 2;
  const gap = hi - lo - 1;
  score -= gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
  if (gap <= 1 && hi < 12) score += 1;
  return Math.ceil(score);
}

/** Percentile table over all 1,326 starting combos: percentile[score] = share of combos weaker-or-equal. */
const PERCENTILE: Map<number, number> = (() => {
  const scores: number[] = [];
  const suits = ['s', 'h', 'd', 'c'] as const;
  const all: Card[] = [];
  for (const s of suits) for (const r of RANKS) all.push({ rank: r, suit: s });
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) scores.push(chenScore(all[i], all[j]));
  scores.sort((x, y) => x - y);
  const m = new Map<number, number>();
  // Mid-rank percentile so ties land in the middle of their band.
  let i = 0;
  while (i < scores.length) {
    let j = i;
    while (j < scores.length && scores[j] === scores[i]) j++;
    m.set(scores[i], (i + j) / 2 / scores.length);
    i = j;
  }
  return m;
})();

/** 0..1, where 0.95 means stronger than ~95% of starting hands. */
export function preflopPercentile(a: Card, b: Card): number {
  return PERCENTILE.get(chenScore(a, b)) ?? 0;
}

/** Short label like "AKs", "T9o", "QQ". */
export function handCode(a: Card, b: Card): string {
  const [h, l] = a.rank >= b.rank ? [a, b] : [b, a];
  const r = (x: number) => (x === 10 ? 'T' : rankLabel(x));
  if (h.rank === l.rank) return r(h.rank) + r(l.rank);
  return r(h.rank) + r(l.rank) + (h.suit === l.suit ? 's' : 'o');
}

export type PreflopTier = 'premium' | 'strong' | 'playable' | 'speculative' | 'weak';

export function preflopTier(a: Card, b: Card): PreflopTier {
  const c = chenScore(a, b);
  if (c >= 12) return 'premium'; // QQ+, AKs
  if (c >= 9) return 'strong'; // TT-JJ, AK, AQs, KQs...
  if (c >= 7) return 'playable'; // mid pairs, AJ, KJs, suited connectors
  if (c >= 5) return 'speculative';
  return 'weak';
}
