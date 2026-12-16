import { Card, Rng, defaultRng } from '../engine/cards';
import { ActionRecord, Action, GameState, LegalActions, Street, getLegalActions, inHand } from '../engine/game';
import { findDraws } from '../engine/analysis';
import { monteCarloEquity } from './equity';
import { preflopPercentile } from './preflop';

export type Difficulty = 'beginner' | 'intermediate' | 'expert';

export interface Personality {
  id: 'shark' | 'professor' | 'wildcard';
  /** Share of starting hands willing to play when unopened (0..1). */
  range: number;
  /** Probability to choose a raise over a call when the hand supports aggression. */
  aggression: number;
  /** Base bluff frequency in good spots. */
  bluff: number;
  /** Extra equity demanded over pot odds before calling (negative = sticky). */
  callMargin: number;
  /** Random noise added to thresholds (unpredictability). */
  noise: number;
  /** Probability of slow-playing a monster. */
  trap: number;
  /** Continuation-bet frequency after raising pre-flop. */
  cbet: number;
}

export const PERSONALITIES: Record<Personality['id'], Personality> = {
  shark: { id: 'shark', range: 0.5, aggression: 0.78, bluff: 0.14, callMargin: 0.0, noise: 0.03, trap: 0.08, cbet: 0.7 },
  professor: { id: 'professor', range: 0.27, aggression: 0.42, bluff: 0.03, callMargin: 0.07, noise: 0.02, trap: 0.15, cbet: 0.45 },
  wildcard: { id: 'wildcard', range: 0.62, aggression: 0.55, bluff: 0.2, callMargin: -0.03, noise: 0.13, trap: 0.25, cbet: 0.55 },
};

const DIFFICULTY = {
  beginner: { iterations: 160, noise: 0.1, ranges: false, sticky: -0.08, bluffScale: 0.4, aggrScale: 0.6 },
  intermediate: { iterations: 320, noise: 0.04, ranges: true, sticky: -0.02, bluffScale: 0.85, aggrScale: 0.9 },
  expert: { iterations: 650, noise: 0.015, ranges: true, sticky: 0, bluffScale: 1, aggrScale: 1 },
} as const;

/** Everything a bot is allowed to know: public table info plus its own two cards. */
export interface BotView {
  seat: number;
  hole: Card[];
  board: Card[];
  street: Street;
  pot: number;
  currentBet: number;
  bigBlind: number;
  dealer: number;
  players: { stack: number; bet: number; totalBet: number; folded: boolean; allIn: boolean; inHand: boolean }[];
  history: ActionRecord[];
  legal: LegalActions;
}

/** Build the restricted view for a seat. Opponents' hole cards and the deck are never included. */
export function buildView(s: GameState, seat: number): BotView {
  const legal = getLegalActions(s, seat);
  if (!legal) throw new Error('Not this seat’s turn');
  return {
    seat,
    hole: s.players[seat].hole.slice(),
    board: s.board.slice(),
    street: s.street,
    pot: s.pot + s.players.reduce((a, p) => a + p.bet, 0),
    currentBet: s.currentBet,
    bigBlind: s.bigBlind,
    dealer: s.dealer,
    players: s.players.map((p) => ({
      stack: p.stack,
      bet: p.bet,
      totalBet: p.totalBet,
      folded: p.folded,
      allIn: p.allIn,
      inHand: inHand(p),
    })),
    history: s.history.map((h) => ({ ...h })),
    legal,
  };
}

export interface BotDecision {
  action: Action;
  /** Debug/learning info (not shown to the human during play). */
  equity: number;
  reason: string;
}

const roundTo = (x: number, step: number) => Math.max(step, Math.round(x / step) * step);

/** Position: 0 = first to act post-flop … 1 = on the button. */
function positionScore(v: BotView): number {
  const n = v.players.length;
  const live = v.players.map((p, i) => ({ p, i })).filter(({ p }) => p.inHand);
  const order = live.map(({ i }) => (i - v.dealer - 1 + n) % n).sort((a, b) => a - b);
  const mine = (v.seat - v.dealer - 1 + n) % n;
  const idx = order.indexOf(mine);
  return live.length <= 1 ? 1 : idx / (live.length - 1);
}

/** Estimate each live opponent's range from what they have done this hand. */
function opponentRanges(v: BotView): number[] {
  const res: number[] = [];
  v.players.forEach((p, i) => {
    if (i === v.seat || !p.inHand) return;
    const acts = v.history.filter((h) => h.player === i && h.street === 'preflop');
    const raised = acts.filter((a) => a.type === 'raise' || (a.type === 'allin' && a.fullRaise)).length;
    const called = acts.some((a) => a.type === 'call');
    let thr = 0;
    if (raised >= 2) thr = 0.85;
    else if (raised === 1) thr = 0.62;
    else if (called) thr = 0.35;
    res.push(thr);
  });
  return res;
}

export function decide(
  v: BotView,
  persona: Personality,
  difficulty: Difficulty,
  rng: Rng = defaultRng,
  mood = 0,
): BotDecision {
  const D = DIFFICULTY[difficulty];
  const L = v.legal;
  const me = v.players[v.seat];
  const opponents = v.players.filter((p, i) => i !== v.seat && p.inHand).length;
  const toCall = L.callAmount;
  const potOdds = toCall > 0 ? toCall / (v.pot + toCall) : 0;
  const pos = positionScore(v);
  const noise = () => (rng() * 2 - 1) * (persona.noise + D.noise);
  const aggression = Math.min(0.95, Math.max(0.05, persona.aggression * D.aggrScale + mood * 0.15));
  const bluff = persona.bluff * D.bluffScale * (1 + mood * 0.5);
  const bb = v.bigBlind;
  const effStack = me.stack + me.bet;
  const stackBB = effStack / bb;

  // Equity estimate (Monte Carlo), reading opponents' ranges from their actions.
  // Pre-flop decisions use the starting-hand percentile instead (cheaper and just as informative).
  const ranges = D.ranges ? opponentRanges(v) : [];
  let equity =
    v.street === 'preflop'
      ? preflopPercentile(v.hole[0], v.hole[1])
      : monteCarloEquity(v.hole, v.board, opponents, D.iterations, rng, ranges).equity;

  // Post-flop aggression from opponents suggests strength: discount equity a little per bet/raise this street.
  if (v.street !== 'preflop' && D.ranges) {
    const aggro = v.history.filter((h) => h.street === v.street && h.player !== v.seat && (h.type === 'bet' || h.type === 'raise' || h.type === 'allin')).length;
    equity = Math.max(0, equity - 0.045 * aggro);
  }

  // Helpers that always produce a legal action.
  const check = (): Action => (L.canCheck ? { type: 'check' } : { type: 'fold' });
  const call = (): Action => (L.canCheck ? { type: 'check' } : { type: 'call' });
  const fold = (): Action => (L.canCheck ? { type: 'check' } : { type: 'fold' });
  const raiseTo = (target: number): Action => {
    if (!L.canRaise) return L.canCall ? { type: 'call' } : { type: 'check' };
    let to = roundTo(target, bb >= 10 ? 5 : 1);
    to = Math.max(L.minTo, Math.min(L.maxTo, to));
    // Commit fully when the raise would leave a tiny stack behind.
    if (L.maxTo - to < bb * 3 || to > L.maxTo * 0.6) to = L.maxTo;
    if (to >= L.maxTo) return { type: 'allin' };
    return { type: L.isBet ? 'bet' : 'raise', amount: to };
  };
  const out = (action: Action, reason: string): BotDecision => ({ action, equity, reason });

  // ---------------- PRE-FLOP ----------------
  if (v.street === 'preflop') {
    const pct = preflopPercentile(v.hole[0], v.hole[1]);
    const raises = v.history.filter((h) => h.street === 'preflop' && (h.type === 'raise' || (h.type === 'allin' && h.fullRaise))).length;
    const lateBonus = pos * 0.12;
    const tableBonus = (3 - Math.min(3, opponents)) * 0.04; // fewer opponents -> play wider
    const strength = pct + lateBonus + tableBonus + noise();
    const openThr = 1 - persona.range;
    const facingThr = [openThr, 1 - persona.range * 0.42, 1 - persona.range * 0.2, 1 - persona.range * 0.1][Math.min(3, raises)];
    const valueThr = raises === 0 ? Math.max(openThr + 0.18, 0.72) : facingThr + (1 - facingThr) * 0.5;

    // Short stack: push or fold.
    if (stackBB <= 12) {
      if (strength >= Math.max(0.62, facingThr - 0.05)) return out({ type: 'allin' }, 'short-stack shove');
      if (L.canCheck) return out(check(), 'short stack, free check');
      return out(fold(), 'short stack fold');
    }

    // Cheap completes / BB defence when the price is tiny.
    const cheap = toCall > 0 && toCall <= bb && potOdds < 0.3;

    if (strength >= valueThr && L.canRaise && rng() < Math.max(aggression, 0.55)) {
      const lastRaiseTo = v.currentBet;
      const target = raises === 0 ? bb * (2.5 + rng() * 0.7) + v.history.filter((h) => h.type === 'call').length * bb : lastRaiseTo * (2.8 + rng() * 0.6);
      return out(raiseTo(target), 'value raise');
    }
    if (strength >= facingThr) {
      if (raises === 0 && L.canRaise && rng() < aggression * 0.8) {
        return out(raiseTo(bb * (2.4 + rng() * 0.8)), 'open raise');
      }
      // Calling a raise that costs much of the stack needs a stronger hand.
      if (toCall > effStack * 0.35 && strength < valueThr) return out(fold(), 'too expensive');
      return out(call(), 'playable hand');
    }
    // Steal attempts from late position when nobody has raised.
    if (raises === 0 && pos >= 0.66 && L.canRaise && rng() < bluff * 2.2) {
      return out(raiseTo(bb * 2.5), 'late-position steal');
    }
    if (cheap && strength >= openThr - 0.25) return out(call(), 'cheap price');
    return out(fold(), 'weak starting hand');
  }

  // ---------------- POST-FLOP ----------------
  const draws = findDraws(v.hole, v.board);
  const hasDraw = (draws.flushDraw || draws.openEnded) && v.street !== 'river';
  const wasPreflopRaiser = (() => {
    const pre = v.history.filter((h) => h.street === 'preflop' && (h.type === 'raise' || h.type === 'allin'));
    return pre.length > 0 && pre[pre.length - 1].player === v.seat;
  })();
  const eq = equity + noise();
  const valueThr = opponents > 1 ? 0.54 : 0.5;
  const strongThr = opponents > 1 ? 0.68 : 0.72;

  if (L.canCheck) {
    // Nobody has bet yet.
    if (eq >= 0.82 && rng() < persona.trap) return out(check(), 'slow-play');
    if (eq >= valueThr && rng() < Math.min(0.95, aggression + 0.25)) {
      const frac = eq >= strongThr ? 0.6 + rng() * 0.4 : 0.4 + rng() * 0.25;
      return out(raiseTo(v.pot * frac), 'value bet');
    }
    if (hasDraw && rng() < aggression * 0.55) return out(raiseTo(v.pot * (0.5 + rng() * 0.2)), 'semi-bluff');
    const cbetSpot = wasPreflopRaiser && v.street === 'flop' && opponents <= 2;
    if (cbetSpot && rng() < persona.cbet * D.aggrScale) return out(raiseTo(v.pot * (0.45 + rng() * 0.2)), 'continuation bet');
    const bluffSpot = (opponents === 1 ? 1.4 : 0.5) * (0.6 + pos * 0.8);
    if (eq < 0.35 && rng() < bluff * bluffSpot) return out(raiseTo(v.pot * (0.55 + rng() * 0.3)), 'bluff');
    return out(check(), 'check');
  }

  // Facing a bet.
  const impliedOdds = hasDraw && me.stack > toCall * 4 ? 0.06 : 0;
  const bigBetPenalty = toCall > effStack * 0.5 ? 0.06 + (persona.id === 'professor' ? 0.04 : 0) : 0;
  const required = potOdds + persona.callMargin + D.sticky + bigBetPenalty - impliedOdds;

  if (eq >= strongThr + 0.05 && L.canRaise && rng() < aggression) {
    return out(raiseTo(v.currentBet * 2.5 + v.pot * 0.3), 'value raise');
  }
  if (eq >= required) {
    if (hasDraw && L.canRaise && rng() < bluff * 1.2 && v.street === 'flop') {
      return out(raiseTo(v.currentBet * 2.6), 'semi-bluff raise');
    }
    return out(call(), eq >= 0.5 ? 'call with a good hand' : 'call — price is right');
  }
  if (L.canRaise && opponents === 1 && rng() < bluff * 0.35 && toCall < effStack * 0.25) {
    return out(raiseTo(v.currentBet * 2.7), 'bluff raise');
  }
  return out(fold(), 'not enough equity for the price');
}

/** Human-feeling thinking delay in ms. */
export function thinkingDelay(rng: Rng = defaultRng, fast = false): number {
  const base = fast ? 380 : 750;
  return base + Math.floor(rng() * (fast ? 350 : 800));
}
