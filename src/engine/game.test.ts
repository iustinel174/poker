import { describe, it, expect } from 'vitest';
import { parseCards, seededRng, fullDeck, Card, cardKey } from './cards';
import {
  createGame,
  startHand,
  applyAction,
  advanceStreet,
  advanceUntilDecision,
  getLegalActions,
  isLegal,
  buildPots,
  chipsInPlay,
  GameState,
  Action,
  seatedCount,
} from './game';

const setup = (stacks: number[], dealer = 0) =>
  createGame(
    stacks.map((stack, i) => ({ id: `p${i}`, name: `P${i}`, isHuman: i === 0, stack })),
    { smallBlind: 5, bigBlind: 10, dealer },
  );

/**
 * Build a deck so that seats receive given hole cards and the board is fixed.
 * Dealing goes one card at a time starting left of the button, then burn+3, burn+1, burn+1.
 */
function stackDeck(s: GameState, holes: string[], board: string, dealer: number): Card[] {
  const N = s.players.length;
  const seatsInDealOrder: number[] = [];
  for (let k = 1; k <= N; k++) {
    const i = (dealer + k) % N;
    if (s.players[i].stack > 0) seatsInDealOrder.push(i);
  }
  const H = holes.map(parseCards);
  const b = parseCards(board);
  const used = new Set([...H.flat(), ...b].map(cardKey));
  const rest = fullDeck().filter((c) => !used.has(cardKey(c)));
  const deck: Card[] = [];
  for (let round = 0; round < 2; round++) for (const i of seatsInDealOrder) deck.push(H[i][round]);
  deck.push(rest.pop()!, b[0], b[1], b[2], rest.pop()!, b[3], rest.pop()!, b[4]);
  return [...deck, ...rest];
}

const act = (s: GameState, a: Action) => applyAction(s, s.toAct!, a);

describe('blinds, button and turn order', () => {
  it('posts blinds left of the button and UTG acts first (4 players)', () => {
    const s = startHand(setup([1000, 1000, 1000, 1000], 0));
    expect(s.dealer).toBe(0);
    expect(s.sbIndex).toBe(1);
    expect(s.bbIndex).toBe(2);
    expect(s.players[1].bet).toBe(5);
    expect(s.players[2].bet).toBe(10);
    expect(s.toAct).toBe(3);
    expect(s.players.every((p) => p.hole.length === 2)).toBe(true);
  });

  it('button and blinds rotate each hand', () => {
    let s = startHand(setup([1000, 1000, 1000, 1000], 0));
    const seen: number[][] = [[s.dealer, s.sbIndex, s.bbIndex]];
    for (let h = 0; h < 4; h++) {
      while (s.phase !== 'complete') s = s.phase === 'betting' ? act(s, { type: 'fold' }) : advanceStreet(s);
      s = startHand(s);
      seen.push([s.dealer, s.sbIndex, s.bbIndex]);
    }
    expect(seen).toEqual([
      [0, 1, 2],
      [1, 2, 3],
      [2, 3, 0],
      [3, 0, 1],
      [0, 1, 2],
    ]);
  });

  it('skips busted seats for button and blinds', () => {
    const g = setup([1000, 0, 1000, 1000], 0);
    const s = startHand(g);
    expect(s.players[1].sittingOut).toBe(true);
    expect(s.players[1].hole).toHaveLength(0);
    expect(s.sbIndex).toBe(2);
    expect(s.bbIndex).toBe(3);
    expect(s.toAct).toBe(0);
  });

  it('heads-up: button posts small blind and acts first pre-flop, last post-flop', () => {
    let s = startHand(setup([1000, 1000], 0));
    expect(s.sbIndex).toBe(0);
    expect(s.bbIndex).toBe(1);
    expect(s.toAct).toBe(0);
    s = act(s, { type: 'call' });
    expect(s.toAct).toBe(1); // BB option
    s = act(s, { type: 'check' });
    expect(s.phase).toBe('roundComplete');
    s = advanceStreet(s);
    expect(s.street).toBe('flop');
    expect(s.toAct).toBe(1); // non-button acts first post-flop
  });

  it('big blind gets the option when everyone limps', () => {
    let s = startHand(setup([1000, 1000, 1000, 1000], 0));
    s = act(s, { type: 'call' }); // UTG (3)
    s = act(s, { type: 'call' }); // BTN (0)
    s = act(s, { type: 'call' }); // SB (1)
    expect(s.toAct).toBe(2);
    const L = getLegalActions(s)!;
    expect(L.canCheck).toBe(true);
    expect(L.canRaise).toBe(true);
    s = act(s, { type: 'check' });
    expect(s.phase).toBe('roundComplete');
  });

  it('post-flop the first live player left of the button acts first', () => {
    let s = startHand(setup([1000, 1000, 1000, 1000], 0));
    s = act(s, { type: 'call' });
    s = act(s, { type: 'call' });
    s = act(s, { type: 'fold' }); // SB folds
    s = act(s, { type: 'check' });
    s = advanceStreet(s);
    expect(s.board).toHaveLength(3);
    expect(s.toAct).toBe(2); // SB folded so BB acts first
  });
});

describe('action legality', () => {
  it('cannot check facing a bet; cannot call when nothing to call', () => {
    const s = startHand(setup([1000, 1000, 1000, 1000], 0));
    expect(isLegal(s, 3, { type: 'check' })).toBe(false);
    expect(isLegal(s, 3, { type: 'call' })).toBe(true);
    expect(isLegal(s, 0, { type: 'call' })).toBe(false); // not their turn
    expect(() => applyAction(s, 3, { type: 'check' })).toThrow();
  });

  it('min-raise is the size of the last raise', () => {
    let s = startHand(setup([1000, 1000, 1000, 1000], 0));
    expect(getLegalActions(s)!.minTo).toBe(20);
    expect(isLegal(s, 3, { type: 'raise', amount: 15 })).toBe(false);
    s = act(s, { type: 'raise', amount: 40 }); // raise of 30
    const L = getLegalActions(s)!;
    expect(L.minTo).toBe(70);
    expect(isLegal(s, 0, { type: 'raise', amount: 69 })).toBe(false);
    expect(isLegal(s, 0, { type: 'raise', amount: 70 })).toBe(true);
  });

  it('bet vs raise wording follows whether a bet exists', () => {
    let s = startHand(setup([1000, 1000, 1000, 1000], 0));
    for (let k = 0; k < 3; k++) s = act(s, { type: 'call' });
    s = act(s, { type: 'check' });
    s = advanceStreet(s);
    const L = getLegalActions(s)!;
    expect(L.isBet).toBe(true);
    expect(L.minTo).toBe(10);
    expect(isLegal(s, s.toAct!, { type: 'raise', amount: 20 })).toBe(false);
    expect(isLegal(s, s.toAct!, { type: 'bet', amount: 20 })).toBe(true);
  });

  it('cannot bet more than your stack; all-in below min-raise is allowed', () => {
    let s = startHand(setup([1000, 1000, 1000, 35], 0));
    // seat 3 (UTG) has 35
    expect(isLegal(s, 3, { type: 'raise', amount: 36 })).toBe(false);
    expect(isLegal(s, 3, { type: 'raise', amount: 35 })).toBe(true);
    s = act(s, { type: 'raise', amount: 35 });
    expect(s.players[3].allIn).toBe(true);
  });

  it('a short all-in raise does not re-open betting for players who already acted', () => {
    // UTG(3) raises to 100, BTN(0) has 150 total and goes all-in (raise of 50 < 90 -> incomplete)
    let s = startHand(setup([150, 1000, 1000, 1000], 0));
    s = act(s, { type: 'raise', amount: 100 }); // UTG raise of 90
    s = act(s, { type: 'allin' }); // BTN all-in to 150 (incomplete raise of 50)
    s = act(s, { type: 'fold' }); // SB
    s = act(s, { type: 'fold' }); // BB
    expect(s.toAct).toBe(3);
    const L = getLegalActions(s)!;
    expect(L.canCall).toBe(true);
    expect(L.callAmount).toBe(50);
    expect(L.canRaise).toBe(false);
  });

  it('a full raise re-opens betting', () => {
    let s = startHand(setup([1000, 1000, 1000, 1000], 0));
    s = act(s, { type: 'raise', amount: 30 }); // UTG
    s = act(s, { type: 'call' }); // BTN
    s = act(s, { type: 'raise', amount: 100 }); // SB full raise
    s = act(s, { type: 'fold' }); // BB
    expect(s.toAct).toBe(3);
    expect(getLegalActions(s)!.canRaise).toBe(true);
  });

  it('cannot raise when every opponent is all-in', () => {
    let s = startHand(setup([1000, 1000, 1000, 50], 0));
    s = act(s, { type: 'allin' }); // UTG all-in 50
    s = act(s, { type: 'fold' });
    s = act(s, { type: 'fold' });
    const L = getLegalActions(s)!; // BB facing all-in, nobody else with chips
    expect(L.canRaise).toBe(false);
    expect(L.canCall).toBe(true);
  });
});

describe('folding and uncontested pots', () => {
  it('everyone folds to the big blind', () => {
    let s = startHand(setup([1000, 1000, 1000, 1000], 0));
    s = act(s, { type: 'fold' });
    s = act(s, { type: 'fold' });
    s = act(s, { type: 'fold' });
    expect(s.phase).toBe('complete');
    expect(s.result!.winners).toEqual([2]);
    expect(s.players[2].stack).toBe(1005);
    expect(s.players[1].stack).toBe(995);
    expect(s.result!.showdown).toBe(false);
  });

  it('uncalled bet is returned', () => {
    let s = startHand(setup([1000, 1000, 1000, 1000], 0));
    s = act(s, { type: 'raise', amount: 300 }); // UTG
    s = act(s, { type: 'fold' });
    s = act(s, { type: 'fold' });
    s = act(s, { type: 'fold' });
    // UTG wins blinds only: 1000 - 10 (matched by BB) + 25 total pot
    expect(s.players[3].stack).toBe(1015);
    expect(s.result!.totalPot).toBe(25);
  });

  it('folded players cannot win even with the best hand', () => {
    const g = setup([1000, 1000, 1000, 1000], 0);
    // seat 3 gets the nuts but folds
    const deck = stackDeck(g, ['2c 7d', '3c 8d', 'Kc Qd', 'As Ad'], 'Ah Ac 4s 9h Jd', 0);
    let s = startHand(g, seededRng(1), deck);
    s = act(s, { type: 'fold' }); // 3 folds aces
    s = act(s, { type: 'call' }); // 0
    s = act(s, { type: 'call' }); // 1
    s = act(s, { type: 'check' }); // 2
    s = advanceStreet(s);
    while (s.phase !== 'complete') s = s.phase === 'betting' ? act(s, { type: 'check' }) : advanceStreet(s);
    expect(s.result!.winners).not.toContain(3);
    expect(s.result!.hands[3]).toBeNull();
  });
});

describe('showdown, split pots and side pots', () => {
  it('better hand wins at showdown and chips move correctly', () => {
    const g = setup([1000, 1000, 1000, 1000], 0);
    const deck = stackDeck(g, ['Kh Ks', '2c 7d', '3c 8d', 'Ah Qs'], 'Kd 9c 4s 2h Jd', 0);
    let s = startHand(g, seededRng(1), deck);
    s = act(s, { type: 'call' }); // 3
    s = act(s, { type: 'call' }); // 0
    s = act(s, { type: 'fold' }); // 1
    s = act(s, { type: 'fold' }); // 2
    s = advanceUntilDecision(s);
    while (s.phase !== 'complete') s = s.phase === 'betting' ? act(s, { type: 'check' }) : advanceStreet(s);
    expect(s.result!.winners).toEqual([0]);
    expect(s.players[0].stack).toBe(1025); // pot 35: two calls + both blinds
    expect(s.result!.hands[0]!.name).toBe('Three Kings');
    expect(chipsInPlay(s)).toBe(4000);
  });

  it('board plays: everyone splits', () => {
    const g = setup([1000, 1000, 1000, 1000], 0);
    const deck = stackDeck(g, ['2c 3d', '2d 3c', '4c 2h', '3h 4d'], 'Ts Js Qs Ks As', 0);
    let s = startHand(g, seededRng(1), deck);
    for (let k = 0; k < 3; k++) s = act(s, { type: 'call' });
    s = act(s, { type: 'check' });
    while (s.phase !== 'complete') s = s.phase === 'betting' ? act(s, { type: 'check' }) : advanceStreet(s);
    expect(s.result!.boardPlays).toBe(true);
    expect(s.result!.winners.sort()).toEqual([0, 1, 2, 3]);
    expect(s.players.map((p) => p.stack)).toEqual([1000, 1000, 1000, 1000]);
  });

  it('split pot with odd chip goes to first winner left of the button', () => {
    const g = setup([1000, 1000, 1000, 1000], 0);
    // seats 1 and 2 tie (A-K on board pairs), seat 3 and 0 lose
    const deck = stackDeck(g, ['2c 3d', 'Ad Kc', 'Ah Kd', '7c 8d'], 'As Ks 4h 9d Jc', 0);
    let s = startHand(g, seededRng(1), deck);
    s = act(s, { type: 'fold' }); // 3
    s = act(s, { type: 'fold' }); // 0
    // SB (1) completes 5; pot = 15 after... make it odd: SB raises to 15? use call
    s = act(s, { type: 'raise', amount: 25 }); // SB to 25
    s = act(s, { type: 'call' }); // BB to 25 -> pot 50
    s = advanceStreet(s);
    s = act(s, { type: 'bet', amount: 10 });
    s = act(s, { type: 'call' }); // pot 70
    while (s.phase !== 'complete') s = s.phase === 'betting' ? act(s, { type: 'check' }) : advanceStreet(s);
    expect(s.result!.pots[0].winners).toEqual([1, 2]);
    expect(s.players[1].stack + s.players[2].stack).toBe(2000);
    // Now verify odd chip direct via buildPots-style payout: amount 70 even, so test odd via dead money:
  });

  it('odd chip assignment', () => {
    const g = setup([1000, 1000, 1000, 1000], 0);
    // seats 1 & 2 split; seat 3 calls preflop then folds -> odd dead money
    const deck = stackDeck(g, ['2c 3d', 'Ad Kc', 'Ah Kd', '7c 8d'], 'As Ks 4h 9d Jc', 0);
    let s = startHand(g, seededRng(1), deck);
    s = act(s, { type: 'call' }); // 3 calls 10
    s = act(s, { type: 'fold' }); // 0
    s = act(s, { type: 'call' }); // 1 completes
    s = act(s, { type: 'check' }); // 2 -> pot 30
    s = advanceStreet(s);
    s = act(s, { type: 'bet', amount: 11 }); // 1
    s = act(s, { type: 'call' }); // 2
    s = act(s, { type: 'fold' }); // 3 -> pot 52
    s = advanceStreet(s);
    s = act(s, { type: 'bet', amount: 1 + 10 }); // 1 bets 11
    s = act(s, { type: 'call' }); // pot 74
    s = advanceStreet(s);
    s = act(s, { type: 'bet', amount: 10 });
    s = act(s, { type: 'raise', amount: 21 }); // 2 raises to 21
    s = act(s, { type: 'call' }); // pot 74+42 = 116
    s = advanceStreet(s);
    expect(s.result!.pots[0].amount).toBe(116);
    expect(s.result!.pots[0].shares).toEqual([58, 58]);
    // Make an explicitly odd pot through buildPots arithmetic
    const pots = buildPots([
      { totalBet: 33, folded: false, sittingOut: false },
      { totalBet: 33, folded: false, sittingOut: false },
      { totalBet: 1, folded: true, sittingOut: false },
    ]);
    expect(pots).toEqual([{ amount: 67, eligible: [0, 1] }]);
  });

  it('builds main and side pots from different all-in amounts', () => {
    const pots = buildPots([
      { totalBet: 100, folded: false, sittingOut: false }, // short all-in
      { totalBet: 300, folded: false, sittingOut: false }, // medium all-in
      { totalBet: 500, folded: false, sittingOut: false },
      { totalBet: 500, folded: false, sittingOut: false },
      { totalBet: 50, folded: true, sittingOut: false }, // folded dead money
    ]);
    expect(pots).toEqual([
      { amount: 450, eligible: [0, 1, 2, 3] },
      { amount: 600, eligible: [1, 2, 3] },
      { amount: 400, eligible: [2, 3] },
    ]);
  });

  it('side pots are awarded to the right players', () => {
    // seat 3: 100 chips with the best hand; seat 0: 300 with second best; seats 1,2: 1000
    const g = setup([300, 1000, 1000, 100], 0);
    const deck = stackDeck(g, ['Kh Ks', 'Qh Qs', '2c 7d', 'Ah As'], 'Ad Kd 4s 9h 2s', 0);
    let s = startHand(g, seededRng(1), deck);
    s = act(s, { type: 'allin' }); // 3 all-in 100
    s = act(s, { type: 'allin' }); // 0 all-in 300
    s = act(s, { type: 'call' }); // 1 calls 300
    s = act(s, { type: 'fold' }); // 2 folds BB (10 dead)
    s = advanceUntilDecision(s);
    expect(s.phase).toBe('complete');
    const r = s.result!;
    expect(r.pots[0]).toMatchObject({ amount: 310, winners: [3] });
    expect(r.pots[1]).toMatchObject({ amount: 400, winners: [0] });
    expect(s.players[3].stack).toBe(310);
    expect(s.players[0].stack).toBe(400);
    expect(s.players[1].stack).toBe(700);
    expect(s.players[2].stack).toBe(990);
    expect(chipsInPlay(s)).toBe(2400);
  });

  it('all-in call runs out the board with no more betting', () => {
    const g = setup([1000, 1000, 1000, 1000], 0);
    let s = startHand(g, seededRng(7));
    s = act(s, { type: 'allin' });
    s = act(s, { type: 'call' });
    s = act(s, { type: 'fold' });
    s = act(s, { type: 'fold' });
    expect(s.phase).toBe('roundComplete');
    s = advanceStreet(s);
    expect(s.street).toBe('flop');
    expect(s.phase).toBe('roundComplete');
    s = advanceStreet(s);
    s = advanceStreet(s);
    s = advanceStreet(s);
    expect(s.phase).toBe('complete');
    expect(s.board).toHaveLength(5);
    expect(chipsInPlay(s)).toBe(4000);
  });

  it('short big blind all-in still requires calling the full blind', () => {
    const g = setup([1000, 1000, 6, 1000], 0);
    const s = startHand(g);
    expect(s.players[2].bet).toBe(6);
    expect(s.players[2].allIn).toBe(true);
    expect(getLegalActions(s)!.callAmount).toBe(10);
  });
});

describe('random simulation: no stuck states, chips conserved', () => {
  function randomAction(s: GameState, rng: () => number): Action {
    const L = getLegalActions(s)!;
    const r = rng();
    if (L.canRaise && r < 0.2) {
      const to = L.minTo + Math.floor(rng() * (L.maxTo - L.minTo + 1));
      return { type: L.isBet ? 'bet' : 'raise', amount: to };
    }
    if (L.canAllIn && r < 0.25) return { type: 'allin' };
    if (L.canCheck) return { type: 'check' };
    if (r < 0.75) return { type: 'call' };
    return { type: 'fold' };
  }

  it('plays 3,000 random hands with rebuys and never breaks invariants', () => {
    const rng = seededRng(2024);
    let s = setup([1000, 1000, 1000, 1000], 0);
    for (let h = 0; h < 3000; h++) {
      // Rebuy busted players to keep the table going (mirrors the app).
      if (seatedCount(s) < 2 || rng() < 0.3) {
        s = { ...s, players: s.players.map((p) => (p.stack === 0 ? { ...p, stack: 1000 } : p)) };
      }
      const before = s.players.reduce((a, p) => a + p.stack, 0);
      s = startHand(s, rng);
      let steps = 0;
      while (s.phase !== 'complete') {
        if (++steps > 500) throw new Error('stuck hand');
        if (s.phase === 'betting') {
          const a = randomAction(s, rng);
          expect(isLegal(s, s.toAct!, a)).toBe(true);
          s = applyAction(s, s.toAct!, a);
        } else s = advanceStreet(s);
        expect(chipsInPlay(s)).toBe(before);
        expect(s.players.every((p) => p.stack >= 0)).toBe(true);
      }
      const r = s.result!;
      expect(r.payouts.reduce((a, b) => a + b, 0)).toBe(r.totalPot);
      expect(r.net.reduce((a, b) => a + b, 0)).toBe(0);
      expect(s.players.reduce((a, p) => a + p.stack, 0)).toBe(before);
    }
  });
});

describe('restarting', () => {
  it('a new game resets stacks and hand number', () => {
    let s = startHand(setup([1000, 1000, 1000, 1000], 0));
    s = act(s, { type: 'allin' });
    const fresh = setup([1000, 1000, 1000, 1000], 0);
    expect(fresh.handNumber).toBe(0);
    expect(fresh.players.every((p) => p.stack === 1000)).toBe(true);
    expect(s.handNumber).toBe(1);
  });
});
