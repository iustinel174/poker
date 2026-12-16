// Card primitives. Ranks 2..14 (14 = Ace). Suits: s h d c.
export type Suit = 's' | 'h' | 'd' | 'c';
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface Card {
  rank: Rank;
  suit: Suit;
}

export const SUITS: Suit[] = ['s', 'h', 'd', 'c'];
export const RANKS: Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

export const SUIT_SYMBOL: Record<Suit, string> = { s: '♠', h: '♥', d: '♦', c: '♣' };
export const SUIT_NAME: Record<Suit, string> = { s: 'Spades', h: 'Hearts', d: 'Diamonds', c: 'Clubs' };

const RANK_CHAR: Record<number, string> = {
  2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: 'T', 11: 'J', 12: 'Q', 13: 'K', 14: 'A',
};
const RANK_LABEL: Record<number, string> = { ...RANK_CHAR, 10: '10' };
const RANK_NAME: Record<number, string> = {
  2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine', 10: 'Ten',
  11: 'Jack', 12: 'Queen', 13: 'King', 14: 'Ace',
};
const RANK_PLURAL: Record<number, string> = {
  2: 'Twos', 3: 'Threes', 4: 'Fours', 5: 'Fives', 6: 'Sixes', 7: 'Sevens', 8: 'Eights', 9: 'Nines', 10: 'Tens',
  11: 'Jacks', 12: 'Queens', 13: 'Kings', 14: 'Aces',
};

export const rankLabel = (r: number) => RANK_LABEL[r === 1 ? 14 : r];
export const rankName = (r: number) => RANK_NAME[r === 1 ? 14 : r];
export const rankPlural = (r: number) => RANK_PLURAL[r === 1 ? 14 : r];

export const cardKey = (c: Card) => `${RANK_CHAR[c.rank]}${c.suit}`;
export const cardIndex = (c: Card) => (c.rank - 2) * 4 + SUITS.indexOf(c.suit);
export const sameCard = (a: Card, b: Card) => a.rank === b.rank && a.suit === b.suit;
export const isRed = (c: Card) => c.suit === 'h' || c.suit === 'd';

/** Parse "As", "Td", "10h", "9c". Throws on bad input. */
export function parseCard(s: string): Card {
  const m = /^(10|[2-9TJQKA])([shdc])$/i.exec(s.trim());
  if (!m) throw new Error(`Bad card: ${s}`);
  const r = m[1].toUpperCase();
  const map: Record<string, Rank> = { T: 10, '10': 10, J: 11, Q: 12, K: 13, A: 14 };
  const rank = (map[r] ?? Number(r)) as Rank;
  return { rank, suit: m[2].toLowerCase() as Suit };
}

/** Parse a space separated list: "As Kd 7h". */
export const parseCards = (s: string): Card[] => s.trim().split(/\s+/).filter(Boolean).map(parseCard);

export function fullDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) for (const rank of RANKS) deck.push({ rank, suit });
  return deck;
}

export type Rng = () => number;

/** Cryptographically seeded RNG when available; falls back to Math.random. */
export const defaultRng: Rng = (() => {
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') {
    const buf = new Uint32Array(64);
    let i = buf.length;
    return () => {
      if (i >= buf.length) {
        c.getRandomValues(buf);
        i = 0;
      }
      return buf[i++] / 4294967296;
    };
  }
  return Math.random;
})();

/** Small deterministic RNG for tests and replayable scenarios. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates shuffle (returns a new array). */
export function shuffle<T>(arr: T[], rng: Rng = defaultRng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
