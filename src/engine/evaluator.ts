import { Card, rankName, rankPlural } from './cards';

export enum HandCategory {
  HighCard = 0,
  OnePair = 1,
  TwoPair = 2,
  ThreeOfAKind = 3,
  Straight = 4,
  Flush = 5,
  FullHouse = 6,
  FourOfAKind = 7,
  StraightFlush = 8,
  RoyalFlush = 9,
}

export const CATEGORY_NAME: Record<HandCategory, string> = {
  [HandCategory.HighCard]: 'High Card',
  [HandCategory.OnePair]: 'One Pair',
  [HandCategory.TwoPair]: 'Two Pair',
  [HandCategory.ThreeOfAKind]: 'Three of a Kind',
  [HandCategory.Straight]: 'Straight',
  [HandCategory.Flush]: 'Flush',
  [HandCategory.FullHouse]: 'Full House',
  [HandCategory.FourOfAKind]: 'Four of a Kind',
  [HandCategory.StraightFlush]: 'Straight Flush',
  [HandCategory.RoyalFlush]: 'Royal Flush',
};

export interface HandValue {
  category: HandCategory;
  /** Tie-break ranks in order of importance (2..14; a wheel straight has high 5). */
  ranks: number[];
  /** Totally ordered score: higher is better, equal means a split. */
  score: number;
  /** The best five cards that make the hand. */
  cards: Card[];
  /** Short human name, e.g. "Pair of Queens". */
  name: string;
}

function scoreOf(category: number, ranks: number[]): number {
  let s = category;
  for (let i = 0; i < 5; i++) s = s * 16 + (ranks[i] ?? 0);
  return s;
}

const byRankDesc = (a: Card, b: Card) => b.rank - a.rank;

/** Highest 5-card straight in a list of cards (any suits). Returns the cards or null. */
function findStraight(cards: Card[]): { high: number; cards: Card[] } | null {
  const byRank = new Map<number, Card>();
  for (const c of cards) if (!byRank.has(c.rank)) byRank.set(c.rank, c);
  for (let high = 14; high >= 5; high--) {
    const run: Card[] = [];
    for (let r = high; r > high - 5; r--) {
      const c = byRank.get(r === 1 ? 14 : r);
      if (!c) break;
      run.push(c);
    }
    if (run.length === 5) return { high, cards: run };
  }
  return null;
}

function nameFor(category: HandCategory, ranks: number[]): string {
  switch (category) {
    case HandCategory.RoyalFlush:
      return 'Royal Flush';
    case HandCategory.StraightFlush:
      return `Straight Flush, ${rankName(ranks[0])}-high`;
    case HandCategory.FourOfAKind:
      return `Four ${rankPlural(ranks[0])}`;
    case HandCategory.FullHouse:
      return `Full House, ${rankPlural(ranks[0])} full of ${rankPlural(ranks[1])}`;
    case HandCategory.Flush:
      return `Flush, ${rankName(ranks[0])}-high`;
    case HandCategory.Straight:
      return ranks[0] === 5 ? 'Straight, Five-high (the wheel)' : `Straight, ${rankName(ranks[0])}-high`;
    case HandCategory.ThreeOfAKind:
      return `Three ${rankPlural(ranks[0])}`;
    case HandCategory.TwoPair:
      return `Two Pair, ${rankPlural(ranks[0])} and ${rankPlural(ranks[1])}`;
    case HandCategory.OnePair:
      return `Pair of ${rankPlural(ranks[0])}`;
    default:
      return `${rankName(ranks[0])} High`;
  }
}

function make(category: HandCategory, ranks: number[], cards: Card[]): HandValue {
  return { category, ranks, score: scoreOf(category, ranks), cards, name: nameFor(category, ranks) };
}

/**
 * Evaluate the best 5-card poker hand from 5, 6 or 7 cards.
 * Direct evaluation (no 21-combination brute force) — verified against a brute-force evaluator in tests.
 */
export function evaluate(input: Card[]): HandValue {
  if (input.length < 5 || input.length > 7) throw new Error(`evaluate() needs 5-7 cards, got ${input.length}`);
  const cards = input.slice().sort(byRankDesc);

  // Group by suit and by rank.
  const bySuit: Record<string, Card[]> = { s: [], h: [], d: [], c: [] };
  const byRank = new Map<number, Card[]>();
  for (const c of cards) {
    bySuit[c.suit].push(c);
    const g = byRank.get(c.rank);
    if (g) g.push(c);
    else byRank.set(c.rank, [c]);
  }

  const flushCards = Object.values(bySuit).find((g) => g.length >= 5) ?? null;

  // Straight flush / royal flush.
  if (flushCards) {
    const sf = findStraight(flushCards);
    if (sf) {
      return make(sf.high === 14 ? HandCategory.RoyalFlush : HandCategory.StraightFlush, [sf.high], sf.cards);
    }
  }

  // Rank groups sorted by (size desc, rank desc).
  const groups = [...byRank.entries()]
    .map(([rank, cs]) => ({ rank, cs }))
    .sort((a, b) => b.cs.length - a.cs.length || b.rank - a.rank);

  const kickers = (exclude: number[], n: number) => cards.filter((c) => !exclude.includes(c.rank)).slice(0, n);

  // Four of a kind.
  if (groups[0].cs.length === 4) {
    const quad = groups[0];
    const k = kickers([quad.rank], 1);
    return make(HandCategory.FourOfAKind, [quad.rank, k[0].rank], [...quad.cs, ...k]);
  }

  const trips = groups.filter((g) => g.cs.length === 3);
  const pairs = groups.filter((g) => g.cs.length === 2);

  // Full house (two sets of trips: the lower set provides the pair).
  if (trips.length >= 1 && (trips.length >= 2 || pairs.length >= 1)) {
    const three = trips[0];
    const pairCandidates = [...trips.slice(1), ...pairs].sort((a, b) => b.rank - a.rank);
    const two = pairCandidates[0];
    return make(HandCategory.FullHouse, [three.rank, two.rank], [...three.cs, ...two.cs.slice(0, 2)]);
  }

  if (flushCards) {
    const top = flushCards.slice(0, 5);
    return make(HandCategory.Flush, top.map((c) => c.rank), top);
  }

  const straight = findStraight(cards);
  if (straight) return make(HandCategory.Straight, [straight.high], straight.cards);

  if (trips.length === 1) {
    const three = trips[0];
    const k = kickers([three.rank], 2);
    return make(HandCategory.ThreeOfAKind, [three.rank, ...k.map((c) => c.rank)], [...three.cs, ...k]);
  }

  if (pairs.length >= 2) {
    const [p1, p2] = pairs; // already sorted by rank desc within equal size
    const k = kickers([p1.rank, p2.rank], 1);
    return make(HandCategory.TwoPair, [p1.rank, p2.rank, k[0].rank], [...p1.cs, ...p2.cs, ...k]);
  }

  if (pairs.length === 1) {
    const p = pairs[0];
    const k = kickers([p.rank], 3);
    return make(HandCategory.OnePair, [p.rank, ...k.map((c) => c.rank)], [...p.cs, ...k]);
  }

  const top = cards.slice(0, 5);
  return make(HandCategory.HighCard, top.map((c) => c.rank), top);
}

export const compareHands = (a: HandValue, b: HandValue) => a.score - b.score;

/** Plain-English reason why `win` beats `lose` (or that they tie). */
export function explainComparison(win: HandValue, lose: HandValue): string {
  if (win.score === lose.score) return `Both players have ${win.name} — the pot is split.`;
  if (win.category !== lose.category) {
    return `${CATEGORY_NAME[win.category]} beats ${CATEGORY_NAME[lose.category]}.`;
  }
  let i = 0;
  while (i < win.ranks.length && win.ranks[i] === lose.ranks[i]) i++;
  const w = win.ranks[i];
  const l = lose.ranks[i];
  const cat = win.category;
  switch (cat) {
    case HandCategory.OnePair:
      if (i === 0) return `A pair of ${rankPlural(w)} beats a pair of ${rankPlural(l)}.`;
      return `Both have a pair of ${rankPlural(win.ranks[0])}; the ${rankName(w)} kicker beats the ${rankName(l)}.`;
    case HandCategory.TwoPair:
      if (i === 0) return `${rankPlural(w)}-up beats ${rankPlural(l)}-up — the higher top pair wins.`;
      if (i === 1) return `Same top pair; ${rankPlural(w)} beat ${rankPlural(l)} as the second pair.`;
      return `Same two pair; the ${rankName(w)} kicker beats the ${rankName(l)}.`;
    case HandCategory.ThreeOfAKind:
      if (i === 0) return `Three ${rankPlural(w)} beat three ${rankPlural(l)}.`;
      return `Same three of a kind; the ${rankName(w)} kicker beats the ${rankName(l)}.`;
    case HandCategory.FullHouse:
      if (i === 0) return `${rankPlural(w)} full beats ${rankPlural(l)} full — the three-of-a-kind part decides.`;
      return `Same three of a kind; the pair of ${rankPlural(w)} beats ${rankPlural(l)}.`;
    case HandCategory.FourOfAKind:
      if (i === 0) return `Four ${rankPlural(w)} beat four ${rankPlural(l)}.`;
      return `Same four of a kind; the ${rankName(w)} kicker beats the ${rankName(l)}.`;
    case HandCategory.Straight:
    case HandCategory.StraightFlush:
      return `A ${rankName(w)}-high ${CATEGORY_NAME[cat].toLowerCase()} beats a ${rankName(l)}-high one.`;
    case HandCategory.Flush:
      return i === 0
        ? `A ${rankName(w)}-high flush beats a ${rankName(l)}-high flush.`
        : `Both flushes match down to the ${ordinal(i + 1)} card, where ${rankName(w)} beats ${rankName(l)}.`;
    default:
      return i === 0
        ? `${rankName(w)} high beats ${rankName(l)} high.`
        : `Same high cards until the ${ordinal(i + 1)} card: ${rankName(w)} beats ${rankName(l)}.`;
  }
}

function ordinal(n: number) {
  return ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth'][n] ?? `${n}th`;
}
