import { describe, it, expect } from 'vitest';
import { seededRng, parseCards, fullDeck, cardKey, Card } from '../engine/cards';
import { createGame, startHand, applyAction, advanceStreet, isLegal, GameState, chipsInPlay } from '../engine/game';
import { buildView, decide, PERSONALITIES, Difficulty } from './bot';
import { monteCarloEquity } from './equity';
import { preflopPercentile, chenScore } from './preflop';
import { findDraws, classify } from '../engine/analysis';

const four = () =>
  createGame(
    ['You', 'Marco', 'Eleanor', 'Jax'].map((name, i) => ({ id: String(i), name, isHuman: i === 0, stack: 1000 })),
    { smallBlind: 5, bigBlind: 10, dealer: 0 },
  );
const personaFor = (seat: number) => [PERSONALITIES.shark, PERSONALITIES.shark, PERSONALITIES.professor, PERSONALITIES.wildcard][seat];

describe('equity', () => {
  it('AA vs one random hand is about 85%', () => {
    const r = monteCarloEquity(parseCards('As Ad'), [], 1, 4000, seededRng(3));
    expect(r.equity).toBeGreaterThan(0.81);
    expect(r.equity).toBeLessThan(0.89);
  });
  it('72o vs one random hand is about 35%', () => {
    const r = monteCarloEquity(parseCards('7s 2d'), [], 1, 4000, seededRng(4));
    expect(r.equity).toBeGreaterThan(0.3);
    expect(r.equity).toBeLessThan(0.4);
  });
  it('the nuts on the river is 100%', () => {
    const r = monteCarloEquity(parseCards('As Ks'), parseCards('Qs Js Ts 2d 3c'), 3, 300, seededRng(5));
    expect(r.equity).toBe(1);
  });
  it('board royal flush means everyone splits', () => {
    const r = monteCarloEquity(parseCards('2c 3d'), parseCards('As Ks Qs Js Ts'), 1, 300, seededRng(5));
    expect(r.equity).toBeCloseTo(0.5, 5);
  });
  it('equity falls with more opponents', () => {
    const one = monteCarloEquity(parseCards('Qh Qd'), [], 1, 2500, seededRng(6)).equity;
    const three = monteCarloEquity(parseCards('Qh Qd'), [], 3, 2500, seededRng(6)).equity;
    expect(three).toBeLessThan(one - 0.15);
  });
});

describe('pre-flop strength', () => {
  it('orders classic hands sensibly', () => {
    const p = (s: string) => preflopPercentile(...(parseCards(s) as [Card, Card]));
    expect(p('As Ad')).toBeGreaterThan(p('Ks Kd') - 0.001);
    expect(p('Ks Kd')).toBeGreaterThan(p('7s 2d'));
    expect(p('Ah Kh')).toBeGreaterThan(p('9c 8c'));
    expect(chenScore(...(parseCards('As Ad') as [Card, Card]))).toBe(20);
    expect(chenScore(...(parseCards('7s 2d') as [Card, Card]))).toBe(-1);
  });
});

describe('draw detection and classification', () => {
  it('flush draw', () => {
    const d = findDraws(parseCards('Ah 7h'), parseCards('Kh 2h 9c'));
    expect(d.flushDraw).toBe(true);
    expect(d.outs).toBe(9);
  });
  it('open-ended straight draw', () => {
    const d = findDraws(parseCards('8s 9d'), parseCards('Th Jc 2s'));
    expect(d.openEnded).toBe(true);
    expect(d.outs).toBe(8);
  });
  it('gutshot', () => {
    const d = findDraws(parseCards('8s 9d'), parseCards('Jh Qc 2s'));
    expect(d.gutshot).toBe(true);
    expect(d.openEnded).toBe(false);
  });
  it('classifies weak, draw and monster', () => {
    expect(classify(parseCards('7s 2d'), parseCards('Ah Kc 9s'), 0.1)).toBe('weak');
    expect(classify(parseCards('Ah 7h'), parseCards('Kh 2h 9c'), 0.35)).toBe('draw');
    expect(classify(parseCards('9s 9d'), parseCards('9h 2c 2s'), 0.98)).toBe('monster');
  });
});

describe('bot decisions', () => {
  it('never sees opponent hole cards', () => {
    const s = startHand(four(), seededRng(1));
    const v = buildView(s, s.toAct!);
    const json = JSON.stringify(v);
    const mine = new Set(v.hole.map(cardKey));
    for (let i = 0; i < 4; i++) {
      if (i === v.seat) continue;
      for (const c of s.players[i].hole) {
        if (!mine.has(cardKey(c))) expect(json).not.toContain(JSON.stringify(c));
      }
    }
    expect('deck' in v).toBe(false);
  });

  it('always returns a legal action across 600 simulated hands at every difficulty', () => {
    const rng = seededRng(77);
    for (const diff of ['beginner', 'intermediate', 'expert'] as Difficulty[]) {
      let s: GameState = four();
      for (let h = 0; h < 200; h++) {
        s = { ...s, players: s.players.map((p) => (p.stack === 0 ? { ...p, stack: 1000 } : p)) };
        const total = s.players.reduce((a, p) => a + p.stack, 0);
        s = startHand(s, rng);
        let guard = 0;
        while (s.phase !== 'complete') {
          if (++guard > 200) throw new Error('stuck');
          if (s.phase === 'betting') {
            const seat = s.toAct!;
            const d = decide(buildView(s, seat), personaFor(seat), diff, rng);
            expect(isLegal(s, seat, d.action)).toBe(true);
            s = applyAction(s, seat, d.action);
          } else s = advanceStreet(s);
        }
        expect(chipsInPlay(s)).toBe(total);
      }
    }
  }, 60000);

  it('folds 7-2 offsuit to a big pre-flop raise and plays aces', () => {
    const results = { trashFold: 0, acesPlay: 0 };
    for (let t = 0; t < 40; t++) {
      const rng = seededRng(100 + t);
      const g = four();
      // Give the professor (seat 2) a specific hand by stacking the deck.
      const mk = (hand: string) => {
        const h = parseCards(hand);
        const used = new Set(h.map(cardKey));
        const rest = fullDeck().filter((c) => !used.has(cardKey(c)));
        // deal order from dealer 0: seats 1,2,3,0,1,2,3,0
        const deck = [rest[0], h[0], rest[1], rest[2], rest[3], h[1], rest[4], rest[5], ...rest.slice(6)];
        return deck;
      };
      let s = startHand(g, rng, mk('7c 2d'));
      s = applyAction(s, 3, { type: 'raise', amount: 120 }); // UTG big raise
      s = applyAction(s, 0, { type: 'fold' });
      s = applyAction(s, 1, { type: 'fold' });
      const d = decide(buildView(s, 2), PERSONALITIES.professor, 'expert', rng);
      if (d.action.type === 'fold') results.trashFold++;

      let s2 = startHand(g, rng, mk('Ac Ad'));
      s2 = applyAction(s2, 3, { type: 'raise', amount: 120 });
      s2 = applyAction(s2, 0, { type: 'fold' });
      s2 = applyAction(s2, 1, { type: 'fold' });
      const d2 = decide(buildView(s2, 2), PERSONALITIES.professor, 'expert', rng);
      if (d2.action.type !== 'fold') results.acesPlay++;
    }
    expect(results.trashFold).toBe(40);
    expect(results.acesPlay).toBe(40);
  });

  it('personalities differ: the shark plays more hands than the professor', () => {
    const rng = seededRng(5);
    const vpip = { shark: 0, professor: 0 };
    for (let t = 0; t < 400; t++) {
      const s = startHand(four(), rng);
      // seat 3 is UTG, first to act
      const v = buildView(s, 3);
      if (decide(v, PERSONALITIES.shark, 'expert', rng).action.type !== 'fold') vpip.shark++;
      if (decide(v, PERSONALITIES.professor, 'expert', rng).action.type !== 'fold') vpip.professor++;
    }
    expect(vpip.shark).toBeGreaterThan(vpip.professor * 1.4);
  }, 30000);

  it('never folds when checking is free', () => {
    const rng = seededRng(11);
    for (let t = 0; t < 200; t++) {
      let s = startHand(four(), rng);
      s = applyAction(s, 3, { type: 'call' });
      s = applyAction(s, 0, { type: 'call' });
      s = applyAction(s, 1, { type: 'call' });
      s = applyAction(s, 2, { type: 'check' });
      s = advanceStreet(s);
      const seat = s.toAct!;
      const d = decide(buildView(s, seat), PERSONALITIES.wildcard, 'beginner', rng);
      expect(d.action.type).not.toBe('fold');
    }
  });
});
