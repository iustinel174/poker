import { describe, it, expect } from 'vitest';
import { createGame, startHand, applyAction, advanceUntilDecision, GameState } from '../engine/game';
import { parseCards, fullDeck, cardKey, Card } from '../engine/cards';
import { EMPTY_STATS, applyHandToStats, awardAchievements } from './stats';
import { HandCategory } from '../engine/evaluator';

const g4 = () =>
  createGame(
    [0, 1, 2, 3].map((i) => ({ id: `${i}`, name: i === 0 ? 'You' : `B${i}`, isHuman: i === 0, stack: 1000 })),
    { smallBlind: 5, bigBlind: 10, dealer: 0 },
  );

function deckFor(holes: string[], board: string): Card[] {
  // dealer 0 → deal order 1,2,3,0
  const H = holes.map(parseCards);
  const b = parseCards(board);
  const used = new Set([...H.flat(), ...b].map(cardKey));
  const rest = fullDeck().filter((c) => !used.has(cardKey(c)));
  const order = [1, 2, 3, 0];
  const d: Card[] = [];
  for (let r = 0; r < 2; r++) for (const i of order) d.push(H[i][r]);
  d.push(rest.pop()!, b[0], b[1], b[2], rest.pop()!, b[3], rest.pop()!, b[4]);
  return [...d, ...rest];
}

describe('stats recording', () => {
  it('records a showdown win with a flush and unlocks achievements honestly', () => {
    let s: GameState = startHand(g4(), Math.random, deckFor(['Ah 5h', '2c 7d', '3c 8d', 'Ks Qd'], 'Kh 9h 2h 4s Jd'));
    s = applyAction(s, 3, { type: 'allin' });
    s = applyAction(s, 0, { type: 'allin' });
    s = applyAction(s, 1, { type: 'fold' });
    s = applyAction(s, 2, { type: 'fold' });
    s = advanceUntilDecision(s);
    expect(s.phase).toBe('complete');
    const st = applyHandToStats(EMPTY_STATS, s, 0);
    expect(st.handsPlayed).toBe(1);
    expect(st.handsWon).toBe(1);
    expect(st.allInWins).toBe(1);
    expect(st.winsByCategory[HandCategory.Flush]).toBe(1);
    expect(st.biggestPot).toBe(2015);
    expect(st.chipsWon).toBe(1015);
    const { unlocked } = awardAchievements(st);
    const ids = unlocked.map((a) => a.id).sort();
    expect(ids).toEqual(['big_pot', 'first_allin_win', 'first_flush', 'first_win'].sort());
  });

  it('a fold counts as a lost hand and awards nothing', () => {
    let s = startHand(g4());
    s = applyAction(s, 3, { type: 'raise', amount: 30 });
    s = applyAction(s, 0, { type: 'fold' });
    s = applyAction(s, 1, { type: 'fold' });
    s = applyAction(s, 2, { type: 'fold' });
    const st = applyHandToStats(EMPTY_STATS, s, 0);
    expect(st.handsLost).toBe(1);
    expect(st.handsWon).toBe(0);
    expect(st.chipsLost).toBe(0); // folded without investing
    expect(awardAchievements(st).unlocked).toHaveLength(0);
  });

  it('detects a successful pre-flop bluff with a weak hand', () => {
    let s = startHand(g4(), Math.random, deckFor(['7c 2d', 'Kc Kd', 'Qc Qd', '9c 8d'], 'As Ks 4h 9d Jc'));
    s = applyAction(s, 3, { type: 'fold' });
    s = applyAction(s, 0, { type: 'raise', amount: 60 });
    s = applyAction(s, 1, { type: 'fold' });
    s = applyAction(s, 2, { type: 'fold' });
    const st = applyHandToStats(EMPTY_STATS, s, 0);
    expect(st.bluffs).toBe(1);
    expect(awardAchievements(st).unlocked.map((a) => a.id)).toContain('first_bluff');
  });
});
