import { Card, SUIT_NAME, rankName } from '../engine/cards';
import { HandCategory, evaluate } from '../engine/evaluator';
import { GameState, LegalActions, Action, getLegalActions, inHand } from '../engine/game';
import { findDraws, pairQuality, describeHolding, usesHoleCards } from '../engine/analysis';
import { preflopTier, handCode } from '../ai/preflop';
import { monteCarloEquity } from '../ai/equity';

export interface Hint {
  title: string;
  lines: string[];
  tone: 'info' | 'good' | 'warn';
}

const fmt = (x: number) => x.toLocaleString('en-US');
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Estimated win chance for the human vs the opponents still in the hand (uses only the human's own info). */
export function humanEquity(g: GameState, seat: number, iterations = 500): number {
  const opp = g.players.filter((p, i) => i !== seat && inHand(p)).length;
  return monteCarloEquity(g.players[seat].hole, g.board, opp, iterations).equity;
}

/** Position description for the seat. */
export function positionNote(g: GameState, seat: number): string | null {
  const live = g.players.map((p, i) => ({ p, i })).filter(({ p }) => inHand(p));
  const n = g.players.length;
  const order = (i: number) => (i - g.dealer - 1 + n) % n;
  const sorted = live.map(({ i }) => i).sort((a, b) => order(a) - order(b));
  if (g.street === 'preflop') {
    if (seat === g.dealer) return 'You are on the button: after the flop you act last, the best position at the table.';
    if (seat === g.bbIndex) return 'You are the big blind: you already have chips in, so calling is cheaper for you.';
    const first = g.history.filter((h) => h.street === 'preflop' && h.type !== 'sb' && h.type !== 'bb').length === 0;
    if (first) return 'You are first to act, so you have less information about your opponents.';
    return null;
  }
  if (sorted[0] === seat) return 'You act first on this street, so you have less information than your opponents.';
  if (sorted[sorted.length - 1] === seat) return 'You act last on this street: you see what everyone does before deciding.';
  return null;
}

/** Plain-language description of the player's hand and its strength. */
export function handHint(hole: Card[], board: Card[], equity: number, opponents: number): string[] {
  const lines: string[] = [];
  if (board.length === 0) {
    const tier = preflopTier(hole[0], hole[1]);
    const code = handCode(hole[0], hole[1]);
    const desc = describeHolding(hole, board);
    const tierText: Record<string, string> = {
      premium: 'a premium starting hand — one of the best you can be dealt.',
      strong: 'a strong starting hand.',
      playable: 'a playable hand, better in late position.',
      speculative: 'a speculative hand: fine if it is cheap, risky against raises.',
      weak: 'a weak starting hand; folding is usually best unless you can check for free.',
    };
    lines.push(`You have ${desc} (${code}) — ${tierText[tier]}`);
    return lines;
  }

  const h = evaluate([...hole, ...board]);
  const strength =
    equity >= 0.75 ? 'very strong' : equity >= 0.55 ? 'strong' : equity >= 0.35 ? 'decent but vulnerable' : 'weak';
  const pq = pairQuality(hole, board);
  const pqText: Record<string, string> = {
    overpair: ' (an overpair — higher than every board card)',
    top: ' (top pair)',
    middle: ' (middle pair)',
    bottom: ' (bottom pair)',
    underpair: ' (lower than the board cards)',
    board: ' — but the pair is on the board, so everyone shares it',
  };
  if (board.length === 5 && !usesHoleCards(hole, board)) {
    lines.push(`Your best hand is the board itself (${h.name}). Everyone can use it, so it is weak.`);
  } else if (h.category === HandCategory.HighCard) {
    const hi = Math.max(hole[0].rank, hole[1].rank);
    lines.push(`You have no pair yet — your highest card is ${hi === 14 ? 'an' : 'a'} ${rankName(hi)}.`);
  } else {
    lines.push(`You have ${articleFor(h.name)}${pq ? pqText[pq] : ''}. Against ${opponents} opponent${opponents > 1 ? 's' : ''} this is currently ${strength}.`);
  }

  const d = findDraws(hole, board);
  if (d.flushDraw && d.flushSuit) {
    lines.push(
      `You have four ${SUIT_NAME[d.flushSuit].toLowerCase()}. One more ${SUIT_NAME[d.flushSuit].toLowerCase().slice(0, -1)} completes a flush (9 outs).`,
    );
  }
  if (d.openEnded) lines.push('You have an open-ended straight draw: 8 cards complete your straight.');
  else if (d.gutshot) lines.push('You have a gutshot straight draw: only 4 cards fill the gap.');
  if (d.outs > 0) {
    const cardsLeft = 5 - board.length;
    const approx = Math.min(0.9, d.outs * (cardsLeft === 2 ? 0.04 : 0.02));
    lines.push(`Rule of ${cardsLeft === 2 ? 4 : 2}: ${d.outs} outs × ${cardsLeft === 2 ? 4 : 2} ≈ ${Math.round(approx * 100)}% to hit by the river.`);
  }

  // Board texture warnings.
  const suitCounts = new Map<string, number>();
  board.forEach((c) => suitCounts.set(c.suit, (suitCounts.get(c.suit) ?? 0) + 1));
  const maxSuit = Math.max(...suitCounts.values());
  if (maxSuit >= 3 && h.category < HandCategory.Flush && !d.flushDraw) {
    lines.push('Careful: three or more cards of one suit are on the board — someone may have a flush.');
  }
  const ranks = board.map((c) => c.rank);
  if (new Set(ranks).size < ranks.length && h.category < HandCategory.FullHouse && h.category !== HandCategory.ThreeOfAKind) {
    lines.push('The board is paired, so full houses and three of a kind are possible.');
  }
  return lines;
}

/** "Pair of Queens" -> "a pair of Queens", "Two Pair, ..." -> "two pair, ...". */
export function articleFor(name: string) {
  const rules: [RegExp, string][] = [
    [/^Pair/, 'a pair'],
    [/^Two Pair/, 'two pair'],
    [/^Three/, 'three'],
    [/^Four/, 'four'],
    [/^Straight Flush/, 'a straight flush'],
    [/^Straight/, 'a straight'],
    [/^Flush/, 'a flush'],
    [/^Full House/, 'a full house'],
    [/^Royal Flush/, 'a royal flush'],
  ];
  for (const [re, rep] of rules) if (re.test(name)) return name.replace(re, rep);
  return name;
}

/** Pot odds line when facing a bet. */
export function potOddsHint(pot: number, toCall: number, equity: number): string {
  const need = toCall / (pot + toCall);
  const good = equity > need + 0.05;
  return `The pot is ${fmt(pot)} and calling costs ${fmt(toCall)}, so you need to win about ${pct(need)} of the time. Your estimated chance is ~${pct(equity)} — ${good ? 'good pot odds for a call' : equity >= need - 0.03 ? 'a close decision' : 'not enough for this price'}.`;
}

/** Explain which buttons are available (used heavily in the tutorial hand). */
export function optionsHint(L: LegalActions): string {
  const parts: string[] = ['Fold (give up the hand)'];
  if (L.canCheck) parts.push('Check (pass without betting)');
  if (L.canCall) parts.push(`Call ${fmt(L.callAmount)} (match the bet)`);
  if (L.canRaise) parts.push(L.isBet ? `Bet ${fmt(L.minTo)} or more` : `Raise to ${fmt(L.minTo)} or more`);
  return `Your options: ${parts.join(', ')}.`;
}

/** Full contextual hint for the human's turn. */
export function turnHint(g: GameState, seat: number, equity: number, verbose = false): Hint | null {
  const L = getLegalActions(g, seat);
  if (!L) return null;
  const me = g.players[seat];
  const opponents = g.players.filter((p, i) => i !== seat && inHand(p)).length;
  const lines = handHint(me.hole, g.board, equity, opponents);
  const pot = g.pot + g.players.reduce((a, p) => a + p.bet, 0);
  if (L.canCall) lines.push(potOddsHint(pot, L.callAmount, equity));
  else if (L.canCheck && equity < 0.55) lines.push('Nobody has bet, so you can check and see the next card for free.');
  const pos = positionNote(g, seat);
  if (pos) lines.push(pos);
  if (verbose) lines.push(optionsHint(L));

  let tone: Hint['tone'] = 'info';
  if (equity >= 0.6) tone = 'good';
  else if (L.canCall && equity < L.callAmount / (pot + L.callAmount) - 0.05) tone = 'warn';
  const title = g.street === 'preflop' ? 'Your starting hand' : `On the ${g.street}`;
  return { title, lines, tone };
}

/** Feedback after a questionable (or notably good) human decision. Null when nothing worth saying. */
export function reviewAction(g: GameState, seat: number, a: Action, equity: number): Hint | null {
  const L = getLegalActions(g, seat);
  if (!L) return null;
  const pot = g.pot + g.players.reduce((x, p) => x + p.bet, 0);
  const need = L.canCall ? L.callAmount / (pot + L.callAmount) : 0;
  const me = g.players[seat];
  const opponents = g.players.filter((p, i) => i !== seat && inHand(p)).length;

  if (a.type === 'fold' && L.canCheck) {
    return {
      title: 'Free card missed',
      lines: ['You folded when you could have checked for free. Checking costs nothing and lets you see the next card.'],
      tone: 'warn',
    };
  }
  if (a.type === 'fold' && equity >= Math.max(0.5, need + 0.2)) {
    return {
      title: 'A strong hand folded',
      lines: [`Your hand was winning about ${pct(equity)} of the time and you only needed ${pct(need)} to call. Folding here gives up a lot of value.`],
      tone: 'warn',
    };
  }
  if (a.type === 'call' && L.callAmount > g.bigBlind * 2 && equity < need - 0.1) {
    const d = findDraws(me.hole, g.board);
    return {
      title: 'Expensive call',
      lines: [
        `To call profitably you needed about ${pct(need)} equity, but your hand wins roughly ${pct(equity)}.${d.outs ? ' Even counting your draw, the price was too high.' : ''}`,
      ],
      tone: 'warn',
    };
  }
  if (a.type === 'allin' && g.street === 'preflop' && equity < 0.4 && me.stack > g.bigBlind * 15) {
    return {
      title: 'Risky all-in',
      lines: ['Going all-in with a weak starting hand risks your whole stack; stronger hands will call and you rarely win.'],
      tone: 'warn',
    };
  }
  if ((a.type === 'bet' || a.type === 'raise') && equity < 0.2 && opponents >= 2) {
    return {
      title: 'Bluffing a crowd',
      lines: ['Bluffs work best against one opponent. With several players still in, someone usually has a hand worth calling.'],
      tone: 'warn',
    };
  }
  if ((a.type === 'bet' || a.type === 'raise') && equity >= 0.7) {
    return { title: 'Nice value bet', lines: ['Betting a strong hand makes weaker hands pay you. That is how winning players get paid.'], tone: 'good' };
  }
  if (a.type === 'fold' && L.canCall && equity < need - 0.1 && L.callAmount >= g.bigBlind * 3) {
    return { title: 'Disciplined fold', lines: [`You needed ${pct(need)} to call and had about ${pct(equity)}. Good fold.`], tone: 'good' };
  }
  return null;
}

