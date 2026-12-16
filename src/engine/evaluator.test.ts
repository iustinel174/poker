import { describe, it, expect } from 'vitest';
import { parseCards, fullDeck, shuffle, seededRng, Card } from './cards';
import { evaluate, HandCategory, explainComparison } from './evaluator';

const ev = (s: string) => evaluate(parseCards(s));
const cat = (s: string) => ev(s).category;

/** Independent, deliberately naive 5-card ranker used to cross-check the fast evaluator. */
function naive5(cards: Card[]): number[] {
  const ranks = cards.map((c) => c.rank).sort((a, b) => b - a);
  const flush = cards.every((c) => c.suit === cards[0].suit);
  const uniq = [...new Set(ranks)];
  let straightHigh = 0;
  if (uniq.length === 5) {
    if (ranks[0] - ranks[4] === 4) straightHigh = ranks[0];
    else if (ranks.join() === '14,5,4,3,2') straightHigh = 5;
  }
  const counts = new Map<number, number>();
  ranks.forEach((r) => counts.set(r, (counts.get(r) ?? 0) + 1));
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const shape = groups.map((g) => g[1]).join('');
  const order = groups.map((g) => g[0]);
  if (straightHigh && flush) return [straightHigh === 14 ? 9 : 8, straightHigh];
  if (shape === '41') return [7, ...order];
  if (shape === '32') return [6, ...order];
  if (flush) return [5, ...ranks];
  if (straightHigh) return [4, straightHigh];
  if (shape === '311') return [3, ...order];
  if (shape === '221') return [2, ...order];
  if (shape === '2111') return [1, ...order];
  return [0, ...ranks];
}
const cmpArr = (a: number[], b: number[]) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d;
  }
  return 0;
};
function naiveBest(cards: Card[]): number[] {
  let best: number[] | null = null;
  const k = cards.length;
  for (let a = 0; a < k; a++)
    for (let b = a + 1; b < k; b++)
      for (let c = b + 1; c < k; c++)
        for (let d = c + 1; d < k; d++)
          for (let e = d + 1; e < k; e++) {
            const v = naive5([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (!best || cmpArr(v, best) > 0) best = v;
          }
  return best!;
}

describe('hand categories', () => {
  it('recognises all ten categories', () => {
    expect(cat('As Kd 9h 7c 3s 2d 4h')).toBe(HandCategory.HighCard);
    expect(cat('As Ad 9h 7c 3s 2d Jh')).toBe(HandCategory.OnePair);
    expect(cat('As Ad 9h 9c 3s 2d Jh')).toBe(HandCategory.TwoPair);
    expect(cat('As Ad Ah 9c 3s 2d Jh')).toBe(HandCategory.ThreeOfAKind);
    expect(cat('9s Td Jh Qc Ks 2d 2h')).toBe(HandCategory.Straight);
    expect(cat('2h 7h 9h Jh Kh As Ad')).toBe(HandCategory.Flush);
    expect(cat('As Ad Ah 9c 9s 2d Jh')).toBe(HandCategory.FullHouse);
    expect(cat('As Ad Ah Ac 9s 2d Jh')).toBe(HandCategory.FourOfAKind);
    expect(cat('5h 6h 7h 8h 9h As Ad')).toBe(HandCategory.StraightFlush);
    expect(cat('Th Jh Qh Kh Ah 2s 2d')).toBe(HandCategory.RoyalFlush);
  });

  it('category order is strictly increasing', () => {
    const hands = [
      'As Kd 9h 7c 3s 2d 4h',
      'As Ad 9h 7c 3s 2d Jh',
      'As Ad 9h 9c 3s 2d Jh',
      'As Ad Ah 9c 3s 2d Jh',
      '9s Td Jh Qc Ks 2d 2h',
      '2h 7h 9h Jh Kh As Ad',
      'As Ad Ah 9c 9s 2d Jh',
      'As Ad Ah Ac 9s 2d Jh',
      '5h 6h 7h 8h 9h As Ad',
      'Th Jh Qh Kh Ah 2s 2d',
    ].map(ev);
    for (let i = 1; i < hands.length; i++) expect(hands[i].score).toBeGreaterThan(hands[i - 1].score);
  });

  it('full house beats straight and flush beats straight', () => {
    expect(ev('8s 8d 8h Kc Ks 2d 3h').score).toBeGreaterThan(ev('4s 5d 6h 7c 8s 2d Jh').score);
    expect(ev('2c 5c 9c Jc Kc 3d 4h').score).toBeGreaterThan(ev('Ts Jd Qh Kc As 2d 3h').score);
  });
});

describe('straights', () => {
  it('ace-low straight (wheel) is five-high', () => {
    const h = ev('As 2d 3h 4c 5s Kd Qh');
    expect(h.category).toBe(HandCategory.Straight);
    expect(h.ranks).toEqual([5]);
    expect(h.name).toContain('Five-high');
  });
  it('ace-high straight (broadway)', () => {
    const h = ev('Ts Jd Qh Kc As 2d 3h');
    expect(h.category).toBe(HandCategory.Straight);
    expect(h.ranks).toEqual([14]);
  });
  it('six-high beats the wheel', () => {
    expect(ev('As 2d 3h 4c 5s 6d Kh').ranks).toEqual([6]);
    expect(ev('2d 3h 4c 5s 6d Kh Qs').score).toBeGreaterThan(ev('As 2d 3h 4c 5s Kd Qh').score);
  });
  it('no wrap-around straight (Q K A 2 3)', () => {
    expect(cat('Qs Kd Ah 2c 3s 8d 9h')).toBe(HandCategory.HighCard);
  });
  it('picks the highest straight from six in a row', () => {
    expect(ev('4s 5d 6h 7c 8s 9d 2h').ranks).toEqual([9]);
  });
  it('steel wheel is a straight flush', () => {
    const h = ev('Ad 2d 3d 4d 5d Kd Qs');
    expect(h.category).toBe(HandCategory.StraightFlush);
    expect(h.ranks).toEqual([5]);
  });
  it('straight flush in flush suit only, not mixed', () => {
    // Straight 5-9 mixed suits plus 5 hearts that are not consecutive => flush, not straight flush
    expect(cat('5h 6h 7d 8h 9s Kh 2h')).toBe(HandCategory.Flush);
  });
});

describe('kickers and ties', () => {
  it('pair kicker decides', () => {
    const a = ev('Ks Kd As 9h 7c 3d 2s');
    const b = ev('Kh Kc Qs 9h 7c 3d 2s');
    expect(a.score).toBeGreaterThan(b.score);
    expect(explainComparison(a, b)).toMatch(/Ace kicker/);
  });
  it('two pair: third pair cannot be used, kicker can be the higher of remaining', () => {
    // Board pairs: AA KK QQ + 2: best is AAKK with Q kicker
    const h = ev('As Ad Ks Kd Qs Qd 2c');
    expect(h.category).toBe(HandCategory.TwoPair);
    expect(h.ranks).toEqual([14, 13, 12]);
  });
  it('two pair kicker comparison', () => {
    expect(ev('As Ad 9s 9d Kc 3h 2c').score).toBeGreaterThan(ev('As Ad 9s 9d Qc 3h 2c').score);
  });
  it('trips kickers', () => {
    expect(ev('7s 7d 7h Ac 2d 3s 9h').score).toBeGreaterThan(ev('7s 7d 7h Kc Qd 3s 9h').score);
  });
  it('full house with two sets uses higher set as trips', () => {
    const h = ev('9s 9d 9h 4c 4d 4s Kh');
    expect(h.category).toBe(HandCategory.FullHouse);
    expect(h.ranks).toEqual([9, 4]);
  });
  it('full house: trips rank matters more than pair rank', () => {
    expect(ev('3s 3d 3h Ac Ad 2s 7h').score).toBeGreaterThan(ev('2s 2d 2h Ac Ad 9s 7h').score);
    expect(ev('Ks Kd Kh 2c 2d 9s 7h').score).toBeGreaterThan(ev('Qs Qd Qh Ac Ad 9s 7h').score);
  });
  it('quads kicker', () => {
    expect(ev('8s 8d 8h 8c Ad 2s 3h').score).toBeGreaterThan(ev('8s 8d 8h 8c Kd 2s 3h').score);
  });
  it('flush compares all five cards', () => {
    expect(ev('Ah Kh 9h 6h 3h 2c 2d').score).toBeGreaterThan(ev('Ah Kh 9h 6h 2h 3c 4d').score);
  });
  it('flush with six suited cards uses top five', () => {
    const h = ev('Ah Kh 9h 6h 3h 2h Qs');
    expect(h.ranks).toEqual([14, 13, 9, 6, 3]);
  });
  it('identical hands tie exactly (different suits)', () => {
    expect(ev('As Kd 9h 7c 3s 2d 4h').score).toBe(ev('Ad Ks 9c 7h 3d 2c 4s').score);
  });
  it('fifth kicker beyond five cards does not count', () => {
    // Both play A K Q J 9 — the 8 vs 7 is the 6th card and irrelevant.
    expect(ev('As Kd Qh Jc 9s 8d 2h').score).toBe(ev('Ah Kc Qd Js 9h 7c 2s').score);
  });
  it('best five cards returned and sized 5', () => {
    const h = ev('As Ad Ah 9c 9s 2d Jh');
    expect(h.cards).toHaveLength(5);
    expect(h.cards.filter((c) => c.rank === 14)).toHaveLength(3);
    expect(h.cards.filter((c) => c.rank === 9)).toHaveLength(2);
  });
});

describe('cross-check against brute force (best 5 of 7)', () => {
  it('matches naive evaluator on 30,000 random 7-card hands', () => {
    const rng = seededRng(12345);
    for (let t = 0; t < 30000; t++) {
      const cards = shuffle(fullDeck(), rng).slice(0, 7);
      const fast = evaluate(cards);
      const naive = naiveBest(cards);
      expect([fast.category, ...fast.ranks]).toEqual(naive);
    }
  });
  it('pairwise ordering agrees on 10,000 random matchups', () => {
    const rng = seededRng(999);
    for (let t = 0; t < 10000; t++) {
      const d = shuffle(fullDeck(), rng);
      const board = d.slice(4, 9);
      const a = [...d.slice(0, 2), ...board];
      const b = [...d.slice(2, 4), ...board];
      const fast = Math.sign(evaluate(a).score - evaluate(b).score);
      const slow = Math.sign(cmpArr(naiveBest(a), naiveBest(b)));
      expect(fast).toBe(slow);
    }
  });
});
