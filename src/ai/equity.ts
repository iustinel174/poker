import { Card, Rng, defaultRng, fullDeck, cardIndex } from '../engine/cards';
import { evaluate } from '../engine/evaluator';
import { preflopPercentile } from './preflop';

export interface EquityResult {
  /** Win share including split-pot fractions, 0..1. */
  equity: number;
  win: number;
  tie: number;
  samples: number;
}

/**
 * Monte Carlo equity of `hole` against `opponents` unknown hands.
 * `minPercentile[k]` optionally narrows opponent k's range to starting hands
 * at or above that pre-flop percentile (rejection sampling) — this is how bots
 * read previous betting actions without ever seeing anyone's cards.
 */
export function monteCarloEquity(
  hole: Card[],
  board: Card[],
  opponents: number,
  iterations: number,
  rng: Rng = defaultRng,
  minPercentile: number[] = [],
): EquityResult {
  if (opponents <= 0) return { equity: 1, win: 1, tie: 0, samples: 0 };
  const known = new Set([...hole, ...board].map(cardIndex));
  const base = fullDeck().filter((c) => !known.has(cardIndex(c)));
  const need = 5 - board.length;
  let equity = 0;
  let wins = 0;
  let ties = 0;

  for (let it = 0; it < iterations; it++) {
    const deck = base.slice();
    let top = deck.length;
    const draw = (): Card => {
      const j = Math.floor(rng() * top);
      const c = deck[j];
      deck[j] = deck[top - 1];
      deck[top - 1] = c;
      top--;
      return c;
    };
    const putBack = (k: number) => {
      top += k; // the last k drawn cards are restored to the pool
    };

    const oppHands: Card[][] = [];
    for (let o = 0; o < opponents; o++) {
      const thr = minPercentile[o] ?? 0;
      let a = draw();
      let b = draw();
      for (let tries = 0; thr > 0 && tries < 12 && preflopPercentile(a, b) < thr; tries++) {
        putBack(2);
        a = draw();
        b = draw();
      }
      oppHands.push([a, b]);
    }
    const runout = board.slice();
    for (let k = 0; k < need; k++) runout.push(draw());

    const mine = evaluate([...hole, ...runout]).score;
    let best = mine;
    let tiedWithMe = 1;
    let beaten = false;
    for (const h of oppHands) {
      const sc = evaluate([...h, ...runout]).score;
      if (sc > best) {
        best = sc;
        beaten = true;
      } else if (sc === mine && !beaten) tiedWithMe++;
    }
    if (!beaten && best === mine) {
      if (tiedWithMe === 1) {
        wins++;
        equity += 1;
      } else {
        ties++;
        equity += 1 / tiedWithMe;
      }
    }
  }
  return { equity: equity / iterations, win: wins / iterations, tie: ties / iterations, samples: iterations };
}
