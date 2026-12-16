import { createStore } from './store';
import { GameState } from '../engine/game';
import { HandCategory, evaluate } from '../engine/evaluator';
import { preflopPercentile } from '../ai/preflop';

export interface Stats {
  handsPlayed: number;
  handsWon: number;
  handsLost: number;
  chipsWon: number;
  chipsLost: number;
  biggestPot: number;
  bluffs: number;
  showdownsWon: number;
  allInWins: number;
  rebuys: number;
  bestHand: HandCategory | null;
  /** Wins by final hand category (index = category). */
  winsByCategory: number[];
  achievements: Record<string, number>;
  lessonsDone: number[];
  trainingAnswered: number;
  trainingCorrect: number;
  recent: RecentHand[];
}

export interface RecentHand {
  hand: number;
  net: number;
  summary: string;
  at: number;
}

export const EMPTY_STATS: Stats = {
  handsPlayed: 0,
  handsWon: 0,
  handsLost: 0,
  chipsWon: 0,
  chipsLost: 0,
  biggestPot: 0,
  bluffs: 0,
  showdownsWon: 0,
  allInWins: 0,
  rebuys: 0,
  bestHand: null,
  winsByCategory: Array(10).fill(0),
  achievements: {},
  lessonsDone: [],
  trainingAnswered: 0,
  trainingCorrect: 0,
  recent: [],
};

export const statsStore = createStore<Stats>('river.stats.v1', EMPTY_STATS);

export interface Achievement {
  id: string;
  title: string;
  description: string;
  test: (s: Stats) => boolean;
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first_win', title: 'First Victory', description: 'Win your first pot.', test: (s) => s.handsWon >= 1 },
  { id: 'hands_10', title: 'Getting Started', description: 'Play 10 hands.', test: (s) => s.handsPlayed >= 10 },
  { id: 'hands_50', title: 'Regular', description: 'Play 50 hands.', test: (s) => s.handsPlayed >= 50 },
  { id: 'hands_100', title: 'Grinder', description: 'Play 100 hands.', test: (s) => s.handsPlayed >= 100 },
  { id: 'first_straight', title: 'First Straight', description: 'Win a hand with a Straight.', test: (s) => s.winsByCategory[HandCategory.Straight] > 0 },
  { id: 'first_flush', title: 'First Flush', description: 'Win a hand with a Flush.', test: (s) => s.winsByCategory[HandCategory.Flush] > 0 },
  { id: 'first_full_house', title: 'First Full House', description: 'Win a hand with a Full House.', test: (s) => s.winsByCategory[HandCategory.FullHouse] > 0 },
  { id: 'first_quads', title: 'Four of a Kind', description: 'Win a hand with Four of a Kind.', test: (s) => s.winsByCategory[HandCategory.FourOfAKind] > 0 },
  {
    id: 'first_straight_flush',
    title: 'Lightning Strikes',
    description: 'Win with a Straight Flush or Royal Flush.',
    test: (s) => s.winsByCategory[HandCategory.StraightFlush] + s.winsByCategory[HandCategory.RoyalFlush] > 0,
  },
  { id: 'first_allin_win', title: 'All-in Win', description: 'Win a hand after going all-in.', test: (s) => s.allInWins >= 1 },
  { id: 'first_bluff', title: 'Poker Face', description: 'Win a pot with a bluff (a weak hand that made everyone fold).', test: (s) => s.bluffs >= 1 },
  { id: 'big_pot', title: 'High Roller', description: 'Win a pot of 1,000 chips or more.', test: (s) => s.biggestPot >= 1000 },
  { id: 'showdown_10', title: 'Showdown Specialist', description: 'Win 10 showdowns.', test: (s) => s.showdownsWon >= 10 },
  { id: 'graduate', title: 'Graduate', description: 'Complete all six tutorial lessons.', test: (s) => [1, 2, 3, 4, 5, 6].every((l) => s.lessonsDone.includes(l)) },
  { id: 'sharp_mind', title: 'Sharp Mind', description: 'Answer 10 training scenarios correctly.', test: (s) => s.trainingCorrect >= 10 },
];

/** Award any achievements whose condition is now true. Returns the new stats and the newly unlocked ones. */
export function awardAchievements(s: Stats, now = Date.now()): { stats: Stats; unlocked: Achievement[] } {
  const unlocked = ACHIEVEMENTS.filter((a) => !s.achievements[a.id] && a.test(s));
  if (!unlocked.length) return { stats: s, unlocked };
  const achievements = { ...s.achievements };
  unlocked.forEach((a) => (achievements[a.id] = now));
  return { stats: { ...s, achievements }, unlocked };
}

/** Facts about the human's hand, extracted from a completed hand. Pure: unit-tested. */
export function summarizeHumanHand(g: GameState, seat: number) {
  const r = g.result;
  if (!r) throw new Error('Hand not complete');
  const me = g.players[seat];
  const payout = r.payouts[seat];
  const net = r.net[seat];
  const won = payout > 0;
  const hand = r.hands[seat];
  const wentAllIn = g.history.some((h) => h.player === seat && h.allIn);

  // A bluff: won without showdown, made the last aggressive action, and held a weak hand at that moment.
  let bluff = false;
  if (won && !r.showdown) {
    const aggressive = g.history.filter((h) => h.type === 'bet' || h.type === 'raise' || h.type === 'allin');
    const last = aggressive[aggressive.length - 1];
    if (last && last.player === seat) {
      const boardAt = { preflop: 0, flop: 3, turn: 4, river: 5, showdown: 5 }[last.street];
      const board = g.board.slice(0, boardAt);
      if (board.length === 0) bluff = preflopPercentile(me.hole[0], me.hole[1]) < 0.3;
      else bluff = evaluate([...me.hole, ...board]).category === HandCategory.HighCard;
    }
  }
  return { payout, net, won, hand, wentAllIn, bluff, showdown: r.showdown };
}

export function applyHandToStats(s: Stats, g: GameState, seat: number): Stats {
  const f = summarizeHumanHand(g, seat);
  const next: Stats = {
    ...s,
    winsByCategory: s.winsByCategory.slice(),
    handsPlayed: s.handsPlayed + 1,
    handsWon: s.handsWon + (f.won ? 1 : 0),
    handsLost: s.handsLost + (f.won ? 0 : 1),
    chipsWon: s.chipsWon + Math.max(0, f.net),
    chipsLost: s.chipsLost + Math.max(0, -f.net),
    biggestPot: f.won ? Math.max(s.biggestPot, f.payout) : s.biggestPot,
    bluffs: s.bluffs + (f.bluff ? 1 : 0),
    showdownsWon: s.showdownsWon + (f.won && f.showdown ? 1 : 0),
    allInWins: s.allInWins + (f.won && f.wentAllIn ? 1 : 0),
  };
  if (f.won && f.showdown && f.hand) {
    next.winsByCategory[f.hand.category] += 1;
    if (next.bestHand === null || f.hand.category > next.bestHand) next.bestHand = f.hand.category;
  }
  const summary = g.result!.headline;
  next.recent = [{ hand: g.handNumber, net: f.net, summary, at: Date.now() }, ...s.recent].slice(0, 25);
  return next;
}
