import { Card, Rng, defaultRng, fullDeck, shuffle, cardKey } from './cards';
import { HandValue, evaluate, explainComparison, compareHands } from './evaluator';

export type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';
export type Phase = 'idle' | 'betting' | 'roundComplete' | 'complete';
export type ActionType = 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'allin';

export interface Action {
  type: ActionType;
  /** For bet / raise: the total amount the player's bet will be this street ("raise to"). */
  amount?: number;
}

export interface ActionRecord {
  player: number;
  street: Street;
  type: ActionType | 'sb' | 'bb';
  /** Chips moved into the pot by this action. */
  added: number;
  /** The player's total bet this street after the action. */
  to: number;
  /** Was this a full raise (re-opens betting)? */
  fullRaise?: boolean;
  allIn?: boolean;
}

export interface PlayerState {
  id: string;
  name: string;
  isHuman: boolean;
  stack: number;
  hole: Card[];
  /** Chips put in this street. */
  bet: number;
  /** Chips put in this hand (all streets). */
  totalBet: number;
  folded: boolean;
  allIn: boolean;
  /** Not dealt in (no chips). */
  sittingOut: boolean;
  hasActed: boolean;
  /** The table's current bet when this player last acted (for re-open rules). */
  actedAtBet: number;
  lastAction: ActionRecord | null;
}

export interface PotResult {
  label: string;
  amount: number;
  eligible: number[];
  winners: number[];
  /** Chips paid to each winner (parallel to `winners`). */
  shares: number[];
  /** Winning hand value (null when won uncontested). */
  hand: HandValue | null;
}

export interface HandResult {
  showdown: boolean;
  pots: PotResult[];
  /** Total chips paid to each seat this hand. */
  payouts: number[];
  /** Net chip change for each seat this hand (payout - contribution). */
  net: number[];
  /** Best hand for every player that reached showdown (null otherwise). */
  hands: (HandValue | null)[];
  /** Seats that won any chips. */
  winners: number[];
  /** One-line headline, e.g. "Marco wins 340 with Two Pair". */
  headline: string;
  /** One or two sentences explaining the result. */
  explanation: string;
  /** True when the five community cards are the best hand for every winner and they split. */
  boardPlays: boolean;
  totalPot: number;
}

export interface GameState {
  handNumber: number;
  players: PlayerState[];
  dealer: number;
  sbIndex: number;
  bbIndex: number;
  smallBlind: number;
  bigBlind: number;
  deck: Card[];
  board: Card[];
  street: Street;
  phase: Phase;
  toAct: number | null;
  currentBet: number;
  /** Size of the last full bet/raise this street (min-raise increment). */
  lastRaiseSize: number;
  /** Chips collected from completed streets. */
  pot: number;
  history: ActionRecord[];
  result: HandResult | null;
}

export interface LegalActions {
  player: number;
  canFold: boolean;
  canCheck: boolean;
  canCall: boolean;
  /** Chips needed to call (capped by stack). */
  callAmount: number;
  /** True when no bet has been made this street (so an aggressive action is a "bet"). */
  isBet: boolean;
  canRaise: boolean;
  /** Minimum legal total for a bet/raise (equals maxTo when only an all-in is possible). */
  minTo: number;
  /** Maximum total (all-in). */
  maxTo: number;
  /** Can the player go all-in (as a call or as a raise)? */
  canAllIn: boolean;
}

export interface PlayerSetup {
  id: string;
  name: string;
  isHuman: boolean;
  stack: number;
}

export function createGame(
  players: PlayerSetup[],
  opts: { smallBlind: number; bigBlind: number; dealer?: number },
): GameState {
  if (players.length < 2) throw new Error('Need at least two players');
  return {
    handNumber: 0,
    players: players.map((p) => ({
      ...p,
      hole: [],
      bet: 0,
      totalBet: 0,
      folded: false,
      allIn: false,
      sittingOut: p.stack <= 0,
      hasActed: false,
      actedAtBet: 0,
      lastAction: null,
    })),
    dealer: opts.dealer ?? players.length - 1,
    sbIndex: -1,
    bbIndex: -1,
    smallBlind: opts.smallBlind,
    bigBlind: opts.bigBlind,
    deck: [],
    board: [],
    street: 'preflop',
    phase: 'idle',
    toAct: null,
    currentBet: 0,
    lastRaiseSize: opts.bigBlind,
    pot: 0,
    history: [],
    result: null,
  };
}

const clone = (s: GameState): GameState => ({
  ...s,
  players: s.players.map((p) => ({ ...p, hole: p.hole.slice() })),
  deck: s.deck.slice(),
  board: s.board.slice(),
  history: s.history.slice(),
});

const n = (s: GameState) => s.players.length;

/** Next seat after `from` (cyclic) satisfying `pred`. Returns -1 if none. */
function nextSeat(s: GameState, from: number, pred: (p: PlayerState, i: number) => boolean): number {
  for (let k = 1; k <= n(s); k++) {
    const i = (from + k) % n(s);
    if (pred(s.players[i], i)) return i;
  }
  return -1;
}

export const inHand = (p: PlayerState) => !p.sittingOut && !p.folded;
export const canAct = (p: PlayerState) => inHand(p) && !p.allIn;
export const totalPot = (s: GameState) => s.pot + s.players.reduce((a, p) => a + p.bet, 0);
export const seatedCount = (s: GameState) => s.players.filter((p) => p.stack > 0).length;

/** Deal a new hand: rotate the button, post blinds, deal hole cards. */
export function startHand(prev: GameState, rng: Rng = defaultRng, deckOverride?: Card[]): GameState {
  const s = clone(prev);
  for (const p of s.players) {
    p.sittingOut = p.stack <= 0;
    p.hole = [];
    p.bet = 0;
    p.totalBet = 0;
    p.folded = false;
    p.allIn = false;
    p.hasActed = false;
    p.actedAtBet = 0;
    p.lastAction = null;
  }
  const active = s.players.filter((p) => !p.sittingOut).length;
  if (active < 2) throw new Error('Need at least two players with chips to deal');

  s.handNumber += 1;
  s.board = [];
  s.pot = 0;
  s.history = [];
  s.result = null;
  s.street = 'preflop';
  s.lastRaiseSize = s.bigBlind;

  // Button moves to the next seated player (the first hand uses the configured dealer if seated).
  const firstHand = prev.handNumber === 0;
  if (!(firstHand && !s.players[s.dealer]?.sittingOut)) {
    s.dealer = nextSeat(s, s.dealer, (p) => !p.sittingOut);
  }
  if (active === 2) {
    // Heads-up: the button posts the small blind and acts first pre-flop.
    s.sbIndex = s.dealer;
    s.bbIndex = nextSeat(s, s.dealer, (p) => !p.sittingOut);
  } else {
    s.sbIndex = nextSeat(s, s.dealer, (p) => !p.sittingOut);
    s.bbIndex = nextSeat(s, s.sbIndex, (p) => !p.sittingOut);
  }

  s.deck = deckOverride ? deckOverride.slice() : shuffle(fullDeck(), rng);
  // Deal one card at a time starting left of the button.
  for (let round = 0; round < 2; round++) {
    let i = s.dealer;
    for (let k = 0; k < active; k++) {
      i = nextSeat(s, i, (p) => !p.sittingOut);
      s.players[i].hole.push(s.deck.shift()!);
    }
  }

  post(s, s.sbIndex, s.smallBlind, 'sb');
  post(s, s.bbIndex, s.bigBlind, 'bb');
  s.currentBet = s.bigBlind;

  s.phase = 'betting';
  s.toAct = findNextToAct(s, s.bbIndex);
  if (s.toAct === null) s.phase = 'roundComplete';
  return s;
}

function post(s: GameState, i: number, amount: number, type: 'sb' | 'bb') {
  const p = s.players[i];
  const a = Math.min(amount, p.stack);
  p.stack -= a;
  p.bet += a;
  p.totalBet += a;
  if (p.stack === 0) p.allIn = true;
  const rec: ActionRecord = { player: i, street: 'preflop', type, added: a, to: p.bet, allIn: p.allIn };
  s.history.push(rec);
}

function needsToAct(s: GameState, p: PlayerState): boolean {
  if (!canAct(p)) return false;
  if (p.bet < s.currentBet) return true;
  if (p.hasActed) return false;
  // Nobody left to bet against: a lone player with chips need not act once matched.
  const others = s.players.filter((q) => q !== p && canAct(q)).length;
  return others > 0;
}

function findNextToAct(s: GameState, from: number): number | null {
  const i = nextSeat(s, from, (p) => needsToAct(s, p));
  return i === -1 ? null : i;
}

export function getLegalActions(s: GameState, i: number = s.toAct ?? -1): LegalActions | null {
  if (s.phase !== 'betting' || s.toAct !== i || i < 0) return null;
  const p = s.players[i];
  const owed = Math.max(0, s.currentBet - p.bet);
  const callAmount = Math.min(owed, p.stack);
  const maxTo = p.bet + p.stack;
  const opponentsWithChips = s.players.some((q, j) => j !== i && canAct(q));
  const reopened = !p.hasActed || s.currentBet - p.actedAtBet >= s.lastRaiseSize;
  const canRaise = p.stack > owed && opponentsWithChips && reopened;
  const minTo = Math.min(maxTo, s.currentBet === 0 ? s.bigBlind : s.currentBet + s.lastRaiseSize);
  return {
    player: i,
    canFold: true,
    canCheck: owed === 0,
    canCall: owed > 0,
    callAmount,
    isBet: s.currentBet === 0,
    canRaise,
    minTo: canRaise ? minTo : 0,
    maxTo,
    canAllIn: canRaise || (owed > 0 && p.stack <= owed),
  };
}

/** Is a given action legal right now for the player to act? */
export function isLegal(s: GameState, i: number, a: Action): boolean {
  const L = getLegalActions(s, i);
  if (!L) return false;
  switch (a.type) {
    case 'fold':
      return L.canFold;
    case 'check':
      return L.canCheck;
    case 'call':
      return L.canCall;
    case 'allin':
      return L.canAllIn;
    case 'bet':
    case 'raise': {
      if (!L.canRaise || a.amount === undefined || !Number.isFinite(a.amount)) return false;
      if ((a.type === 'bet') !== L.isBet) return false;
      const to = Math.floor(a.amount);
      return to <= L.maxTo && (to >= L.minTo || to === L.maxTo) && to > s.currentBet;
    }
  }
}

/** Apply an action for the player to act. Throws if illegal. */
export function applyAction(prev: GameState, i: number, action: Action): GameState {
  if (!isLegal(prev, i, action)) {
    throw new Error(`Illegal action ${action.type}${action.amount ? ' ' + action.amount : ''} by seat ${i}`);
  }
  const s = clone(prev);
  const p = s.players[i];
  const L = getLegalActions(prev, i)!;
  let type = action.type;
  let to = p.bet;

  if (type === 'allin') {
    if (L.maxTo <= s.currentBet) type = 'call';
    else {
      type = L.isBet ? 'bet' : 'raise';
      to = L.maxTo;
    }
  }
  if (type === 'bet' || type === 'raise') to = action.type === 'allin' ? to : Math.floor(action.amount!);

  const rec: ActionRecord = { player: i, street: s.street, type: action.type, added: 0, to: p.bet };

  switch (type) {
    case 'fold':
      p.folded = true;
      break;
    case 'check':
      break;
    case 'call': {
      const add = Math.min(s.currentBet - p.bet, p.stack);
      p.stack -= add;
      p.bet += add;
      p.totalBet += add;
      rec.added = add;
      break;
    }
    case 'bet':
    case 'raise': {
      const add = to - p.bet;
      const raiseSize = to - s.currentBet;
      p.stack -= add;
      p.bet = to;
      p.totalBet += add;
      rec.added = add;
      if (raiseSize >= s.lastRaiseSize) {
        s.lastRaiseSize = raiseSize;
        rec.fullRaise = true;
      }
      s.currentBet = to;
      break;
    }
  }
  if (p.stack === 0 && !p.folded) p.allIn = true;
  p.hasActed = true;
  p.actedAtBet = s.currentBet;
  rec.to = p.bet;
  rec.allIn = p.allIn;
  // Record the semantic type actually performed (an all-in is still labelled all-in).
  if (action.type !== 'allin') rec.type = type;
  p.lastAction = rec;
  s.history.push(rec);

  // Hand over if only one player remains.
  const live = s.players.filter(inHand);
  if (live.length === 1) return finishUncontested(s, s.players.indexOf(live[0]));

  const next = findNextToAct(s, i);
  if (next === null) {
    s.toAct = null;
    s.phase = 'roundComplete';
  } else {
    s.toAct = next;
  }
  return s;
}

/** Return the part of the largest bet nobody matched. */
function returnUncalled(s: GameState) {
  let top = -1;
  let topBet = 0;
  let second = 0;
  s.players.forEach((p, i) => {
    if (p.bet > topBet) {
      second = topBet;
      topBet = p.bet;
      top = i;
    } else if (p.bet > second) second = p.bet;
  });
  if (top >= 0 && topBet > second) {
    const back = topBet - second;
    const p = s.players[top];
    p.bet -= back;
    p.totalBet -= back;
    p.stack += back;
    if (p.stack > 0) p.allIn = false;
  }
}

function collectBets(s: GameState) {
  returnUncalled(s);
  for (const p of s.players) {
    s.pot += p.bet;
    p.bet = 0;
    p.hasActed = false;
    p.actedAtBet = 0;
  }
  s.currentBet = 0;
  s.lastRaiseSize = s.bigBlind;
}

/** Number of players who can still bet (not folded / all-in). */
export const playersAbleToAct = (s: GameState) => s.players.filter(canAct).length;

/** True while the remaining cards are being dealt with no betting possible (all-in run-out). */
export const isRunout = (s: GameState) =>
  s.phase === 'roundComplete' && s.players.filter(inHand).length > 1 && playersAbleToAct(s) < 2;

/** After a betting round completes: collect bets and deal the next street (or go to showdown). */
export function advanceStreet(prev: GameState): GameState {
  if (prev.phase !== 'roundComplete') throw new Error('Betting round is not complete');
  const s = clone(prev);
  collectBets(s);
  for (const p of s.players) p.lastAction = null;

  if (s.street === 'river') return showdown(s);

  const burnAndDeal = (count: number) => {
    s.deck.shift();
    for (let k = 0; k < count; k++) s.board.push(s.deck.shift()!);
  };
  if (s.street === 'preflop') {
    burnAndDeal(3);
    s.street = 'flop';
  } else if (s.street === 'flop') {
    burnAndDeal(1);
    s.street = 'turn';
  } else {
    burnAndDeal(1);
    s.street = 'river';
  }

  if (playersAbleToAct(s) < 2) {
    s.phase = 'roundComplete';
    s.toAct = null;
    return s;
  }
  s.phase = 'betting';
  s.toAct = findNextToAct(s, s.dealer);
  if (s.toAct === null) s.phase = 'roundComplete';
  return s;
}

function finishUncontested(s: GameState, winner: number): GameState {
  returnUncalled(s);
  const contributions = s.players.map((p) => p.totalBet);
  const amount = s.pot + s.players.reduce((a, p) => a + p.bet, 0);
  for (const p of s.players) p.bet = 0;
  s.pot = 0;
  s.players[winner].stack += amount;
  const payouts = s.players.map((_, i) => (i === winner ? amount : 0));
  const name = s.players[winner].name;
  s.result = {
    showdown: false,
    pots: [{ label: 'Pot', amount, eligible: [winner], winners: [winner], shares: [amount], hand: null }],
    payouts,
    net: payouts.map((x, i) => x - contributions[i]),
    hands: s.players.map(() => null),
    winners: [winner],
    headline: `${name} ${s.players[winner].isHuman ? 'win' : 'wins'} ${amount.toLocaleString('en-US')}`,
    explanation: `Everyone else folded, so ${s.players[winner].isHuman ? 'you take' : name + ' takes'} the pot without showing cards.`,
    boardPlays: false,
    totalPot: amount,
  };
  s.phase = 'complete';
  s.street = 'showdown';
  s.toAct = null;
  return s;
}

/** Split contributions into main and side pots. Exported for tests. */
export function buildPots(players: Pick<PlayerState, 'totalBet' | 'folded' | 'sittingOut'>[]): { amount: number; eligible: number[] }[] {
  const live = players.map((p, i) => ({ p, i })).filter(({ p }) => !p.folded && !p.sittingOut && p.totalBet > 0);
  const levels = [...new Set(live.map(({ p }) => p.totalBet))].sort((a, b) => a - b);
  const pots: { amount: number; eligible: number[] }[] = [];
  let prevLevel = 0;
  for (const level of levels) {
    let amount = 0;
    for (const p of players) amount += Math.min(p.totalBet, level) - Math.min(p.totalBet, prevLevel);
    const eligible = live.filter(({ p }) => p.totalBet >= level).map(({ i }) => i);
    if (amount > 0) pots.push({ amount, eligible });
    prevLevel = level;
  }
  // Dead money above the highest live contribution (should not happen after uncalled bets are returned).
  const leftover = players.reduce((a, p) => a + Math.max(0, p.totalBet - prevLevel), 0);
  if (leftover > 0 && pots.length) pots[pots.length - 1].amount += leftover;
  return pots;
}

function showdown(s: GameState): GameState {
  s.street = 'showdown';
  s.phase = 'complete';
  s.toAct = null;

  // Run out any missing board cards (defensive; normally dealt street by street).
  while (s.board.length < 5) {
    s.deck.shift();
    s.board.push(s.deck.shift()!);
  }

  const hands = s.players.map((p) => (inHand(p) ? evaluate([...p.hole, ...s.board]) : null));
  const pots = buildPots(s.players);
  const payouts = s.players.map(() => 0);
  const potResults: PotResult[] = [];
  const order = (i: number) => (i - s.dealer - 1 + n(s)) % n(s); // clockwise from left of button

  pots.forEach((pot, k) => {
    let best: HandValue | null = null;
    let winners: number[] = [];
    for (const i of pot.eligible) {
      const h = hands[i]!;
      if (!best || h.score > best.score) {
        best = h;
        winners = [i];
      } else if (h.score === best.score) winners.push(i);
    }
    winners.sort((a, b) => order(a) - order(b));
    const base = Math.floor(pot.amount / winners.length);
    let rem = pot.amount - base * winners.length;
    const shares = winners.map(() => base);
    for (let w = 0; rem > 0; w++, rem--) shares[w % winners.length] += 1;
    winners.forEach((w, j) => (payouts[w] += shares[j]));
    potResults.push({
      label: pots.length === 1 ? 'Pot' : k === 0 ? 'Main pot' : `Side pot ${k}`,
      amount: pot.amount,
      eligible: pot.eligible,
      winners,
      shares,
      hand: best,
    });
  });

  payouts.forEach((x, i) => (s.players[i].stack += x));
  const contributions = s.players.map((p) => p.totalBet);
  s.pot = 0;

  const total = pots.reduce((a, p) => a + p.amount, 0);
  const allWinners = [...new Set(potResults.flatMap((p) => p.winners))];
  const main = potResults[0];
  const mainHand = main.hand!;
  const who = (i: number) => (s.players[i].isHuman ? 'You' : s.players[i].name);
  const fmt = (x: number) => x.toLocaleString('en-US');

  let headline: string;
  const distinct = allWinners.filter((w) => payouts[w] > 0);
  if (potResults.length > 1 && distinct.length > 1 && main.winners.length === 1) {
    headline = distinct
      .sort((a, b) => payouts[b] - payouts[a])
      .map((w) => `${who(w)} ${s.players[w].isHuman ? 'win' : 'wins'} ${fmt(payouts[w])}`)
      .join(' · ');
  } else if (main.winners.length > 1) {
    headline = `Split pot — ${main.winners.map(who).join(' & ')}`;
  } else {
    const w = main.winners[0];
    headline = `${who(w)} ${s.players[w].isHuman ? 'win' : 'wins'} ${fmt(payouts[w])} with ${mainHand.name}`;
  }

  // Compare against the best losing hand in the main pot.
  const losers = main.eligible.filter((i) => !main.winners.includes(i));
  let explanation = '';
  const boardKeys = new Set(s.board.map(cardKey));
  const boardPlays = main.winners.length > 1 && mainHand.cards.every((c) => boardKeys.has(cardKey(c)));
  if (boardPlays) {
    explanation = `The board plays: the five community cards (${mainHand.name}) are the best hand for everyone still in, so the pot is split.`;
  } else if (main.winners.length > 1) {
    explanation = `${main.winners.map(who).join(' and ')} have hands of equal value (${mainHand.name}), so the pot is shared.`;
  }
  if (losers.length) {
    const bestLoser = losers.map((i) => ({ i, h: hands[i]! })).sort((a, b) => compareHands(b.h, a.h))[0];
    const vs = `${explainComparison(mainHand, bestLoser.h)} (${who(bestLoser.i)}: ${bestLoser.h.name}.)`;
    explanation = explanation ? `${explanation} ${vs}` : vs;
  }
  for (let k = 1; k < potResults.length; k++) {
    const sp = potResults[k];
    if (sp.winners.join() !== main.winners.join()) {
      explanation += ` ${sp.label} (${fmt(sp.amount)}) goes to ${sp.winners.map(who).join(' & ')} with ${sp.hand!.name}.`;
    }
  }

  s.result = {
    showdown: true,
    pots: potResults,
    payouts,
    net: payouts.map((x, i) => x - contributions[i]),
    hands,
    winners: allWinners,
    headline,
    explanation: explanation.trim(),
    boardPlays,
    totalPot: total,
  };
  return s;
}

/** Run the hand forward through any streets that need no decisions (used by tests & simulations). */
export function advanceUntilDecision(s: GameState): GameState {
  let g = s;
  while (g.phase === 'roundComplete') g = advanceStreet(g);
  return g;
}

/** Chips on the table including stacks (conservation check). */
export const chipsInPlay = (s: GameState) => s.players.reduce((a, p) => a + p.stack + p.bet, 0) + s.pot;
