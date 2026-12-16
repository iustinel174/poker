import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Action,
  GameState,
  LegalActions,
  advanceStreet,
  applyAction,
  createGame,
  getLegalActions,
  inHand,
  isLegal,
  isRunout,
  startHand,
} from '../engine/game';
import { decide, buildView, PERSONALITIES, thinkingDelay, Difficulty } from '../ai/bot';
import { BOTS } from '../components/Avatar';
import { safeRead, safeWrite, useStore } from '../state/store';
import { settingsStore } from '../state/settings';
import { statsStore, applyHandToStats, awardAchievements, Achievement } from '../state/stats';
import { Hint, humanEquity, reviewAction, turnHint } from '../coach/coach';
import { play, haptic } from '../audio/sfx';

export type TableMode = 'quick' | 'practice' | 'tutorial';

export const HUMAN = 0;
export const START_STACK = 1000;
export const SMALL_BLIND = 5;
export const BIG_BLIND = 10;

const STORAGE: Record<TableMode, string | null> = {
  quick: 'river.table.quick.v1',
  practice: 'river.table.practice.v1',
  tutorial: null,
};

interface Saved {
  game: GameState;
  recorded: number;
}

export function freshGame(): GameState {
  return createGame(
    [
      { id: 'you', name: 'You', isHuman: true, stack: START_STACK },
      ...BOTS.map((b) => ({ id: b.id, name: b.name, isHuman: false, stack: START_STACK })),
    ],
    { smallBlind: SMALL_BLIND, bigBlind: BIG_BLIND, dealer: Math.floor(Math.random() * 4) },
  );
}

function loadSaved(mode: TableMode): Saved | null {
  const key = STORAGE[mode];
  if (!key) return null;
  const s = safeRead<Saved | null>(key, null);
  if (!s || !s.game || !Array.isArray(s.game.players) || s.game.players.length !== 4) return null;
  return s;
}

/** The current saved Quick Play balance (for the stats screen). */
export function savedQuickBalance(): number | null {
  const s = loadSaved('quick');
  if (!s) return null;
  const p = s.game.players[HUMAN];
  return p.stack + p.bet;
}

export function clearSavedTables() {
  safeWrite(STORAGE.quick!, null);
  safeWrite(STORAGE.practice!, null);
}

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'achievement';
}

const speedFactor = { relaxed: 1.35, normal: 1, fast: 0.55 } as const;

export function useTable(mode: TableMode) {
  const settings = useStore(settingsStore);
  const initial = useMemo(() => {
    const saved = loadSaved(mode);
    if (saved) return saved;
    const g = startHand(freshGame());
    return { game: g, recorded: 0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [game, setGame] = useState<GameState>(initial.game);
  const recordedRef = useRef<number>(initial.recorded);
  const [thinking, setThinking] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<Hint | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [resultVisible, setResultVisible] = useState(initial.game.phase === 'complete');
  const [hintDismissed, setHintDismissed] = useState<string>('');
  const [revealAll, setRevealAll] = useState(false);
  const undoStack = useRef<GameState[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const moods = useRef<Map<number, number>>(new Map());
  const toastId = useRef(1);

  const difficulty: Difficulty = mode === 'tutorial' ? 'beginner' : settings.difficulty;
  const speed = speedFactor[settings.speed];
  const coachOn = mode !== 'quick' || settings.hints;

  // Persist.
  useEffect(() => {
    const key = STORAGE[mode];
    if (key) safeWrite(key, { game, recorded: recordedRef.current } satisfies Saved);
  }, [game, mode]);

  const pushToast = useCallback((text: string, kind: Toast['kind'] = 'info') => {
    const id = toastId.current++;
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'achievement' ? 3800 : 2600);
  }, []);

  const soundFor = (a: Action) => {
    if (a.type === 'fold') play('fold');
    else if (a.type === 'check') play('check');
    else play('chips');
  };

  // ---- Bot turns ----
  useEffect(() => {
    if (game.phase !== 'betting' || game.toAct === null || game.toAct === HUMAN) {
      setThinking(null);
      return;
    }
    const seat = game.toAct;
    setThinking(seat);
    const t = setTimeout(() => {
      const persona = PERSONALITIES[BOTS[seat - 1].id];
      if (!moods.current.has(game.handNumber)) moods.current.set(game.handNumber, Math.random() * 2 - 1);
      const mood = persona.id === 'wildcard' ? moods.current.get(game.handNumber)! : 0;
      const d = decide(buildView(game, seat), persona, difficulty, undefined, mood);
      soundFor(d.action);
      setGame((g) => (g === game ? applyAction(g, seat, d.action) : g));
    }, thinkingDelay(undefined, settings.speed === 'fast') * speed);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, difficulty, speed]);

  // ---- Street progression ----
  useEffect(() => {
    if (game.phase !== 'roundComplete') return;
    const runout = isRunout(game);
    const delay = (runout ? (game.street === 'preflop' ? 900 : 1300) : 650) * speed;
    const t = setTimeout(() => {
      setGame((g) => {
        if (g !== game) return g;
        const next = advanceStreet(g);
        if (next.phase !== 'complete' || next.board.length > g.board.length) play('flip');
        return next;
      });
    }, delay);
    return () => clearTimeout(t);
  }, [game, speed]);

  // ---- Hand complete: stats, sounds, result ----
  useEffect(() => {
    if (game.phase !== 'complete' || !game.result) return;
    const r = game.result;
    const humanWon = r.payouts[HUMAN] > 0;
    const t = setTimeout(() => {
      setResultVisible(true);
      if (humanWon) {
        play('win');
        haptic('medium');
      } else if (!game.players[HUMAN].folded) play('lose');
      else play('chips');
    }, (r.showdown ? 900 : 450) * speed);

    if (mode === 'quick' && recordedRef.current !== game.handNumber) {
      recordedRef.current = game.handNumber;
      const after = applyHandToStats(statsStore.get(), game, HUMAN);
      const { stats, unlocked } = awardAchievements(after);
      statsStore.set(stats);
      announce(unlocked);
      safeWrite(STORAGE.quick!, { game, recorded: recordedRef.current } satisfies Saved);
    }
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);

  const announce = (unlocked: Achievement[]) => {
    unlocked.forEach((a, i) =>
      setTimeout(() => {
        play('achievement');
        pushToast(`Achievement unlocked: ${a.title}`, 'achievement');
      }, 1300 + i * 900),
    );
  };

  // ---- Human turn ----
  const legal: LegalActions | null = game.toAct === HUMAN ? getLegalActions(game, HUMAN) : null;
  const turnKey = legal ? `${game.handNumber}-${game.street}-${game.currentBet}-${game.history.length}` : '';

  // Your win chance (coach hints, practice meter). The simulation runs just after the new cards have
  // landed instead of during the render that starts their animation, so dealing stays smooth on phones.
  const equityEligible = inHand(game.players[HUMAN]) && game.players[HUMAN].hole.length === 2 && game.phase !== 'complete';
  const equityKey = equityEligible ? `${game.handNumber}-${game.board.length}-${game.players.filter(inHand).length}` : '';
  const [equityState, setEquityState] = useState<{ key: string; value: number }>({ key: '', value: 0 });
  useEffect(() => {
    if (!equityKey) return;
    const g = game;
    const id = setTimeout(() => setEquityState({ key: equityKey, value: humanEquity(g, HUMAN, 700) }), settings.animations ? 480 : 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [equityKey]);
  const equity = equityKey && equityState.key === equityKey ? equityState.value : null;

  useEffect(() => {
    if (legal) {
      play('turn');
      haptic('light');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnKey]);

  const hint = useMemo(() => {
    if (!legal || !coachOn || equity === null) return null;
    return turnHint(game, HUMAN, equity, mode === 'tutorial');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnKey, coachOn, equity]);

  /** The last game state a human tap was applied to (double-tap guard). */
  const handledRef = useRef<GameState | null>(null);

  const act = useCallback(
    (a: Action) => {
      if (game.toAct !== HUMAN || game.phase !== 'betting') return;
      // Ignore a second tap that lands before React has re-rendered with the new state.
      if (handledRef.current === game) return;
      const L = getLegalActions(game, HUMAN);
      if (!L || !isLegal(game, HUMAN, a)) return;
      handledRef.current = game;
      if (coachOn) {
        // A very fast tap can beat the deferred simulation: compute it now in that case.
        const eq = equity ?? (equityEligible ? humanEquity(game, HUMAN, 700) : null);
        if (eq !== null) setFeedback(reviewAction(game, HUMAN, a, eq));
      }
      if (mode === 'practice') {
        undoStack.current.push(game);
        setUndoCount(undoStack.current.length);
      }
      soundFor(a);
      haptic('light');
      setGame(applyAction(game, HUMAN, a));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [game, coachOn, equity, equityEligible, mode],
  );

  const undo = useCallback(() => {
    const prev = undoStack.current.pop();
    setUndoCount(undoStack.current.length);
    if (prev) {
      // The restored state is one we already acted on: clear the double-tap guard so it can be played again.
      handledRef.current = null;
      setFeedback(null);
      setResultVisible(false);
      setGame(prev);
    }
  }, []);

  const resetHandUi = () => {
    setResultVisible(false);
    setFeedback(null);
    setRevealAll(false);
    undoStack.current = [];
    setUndoCount(0);
  };

  const nextHand = useCallback(() => {
    if (game.phase !== 'complete' || game.players[HUMAN].stack <= 0) return;
    if (handledRef.current === game) return;
    handledRef.current = game;
    resetHandUi();
    const players = game.players.map((p) => {
      if (!p.isHuman && p.stack <= 0) {
        pushToast(`${p.name} re-buys for ${START_STACK.toLocaleString('en-US')}`);
        return { ...p, stack: START_STACK };
      }
      return p;
    });
    play('deal');
    setTimeout(() => play('deal'), 140);
    setGame(startHand({ ...game, players }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, pushToast]);

  const rebuy = useCallback(() => {
    if (game.players[HUMAN].stack > 0) return;
    if (handledRef.current === game) return;
    handledRef.current = game;
    if (mode === 'quick') statsStore.set((s) => ({ ...s, rebuys: s.rebuys + 1 }));
    resetHandUi();
    const players = game.players.map((p) => (p.stack <= 0 ? { ...p, stack: START_STACK } : p));
    play('deal');
    setGame(startHand({ ...game, players }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, mode]);

  const newGame = useCallback(() => {
    setResultVisible(false);
    setFeedback(null);
    undoStack.current = [];
    setUndoCount(0);
    recordedRef.current = 0;
    handledRef.current = null;
    setGame(startHand(freshGame()));
  }, []);

  return {
    game,
    legal,
    act,
    thinking,
    hint: hint && hintDismissed !== turnKey ? hint : null,
    dismissHint: () => setHintDismissed(turnKey),
    feedback,
    dismissFeedback: () => setFeedback(null),
    equity,
    resultVisible,
    nextHand,
    rebuy,
    newGame,
    undo,
    canUndo: mode === 'practice' && undoCount > 0,
    revealAll,
    setRevealAll,
    toasts,
    coachOn,
    difficulty,
  };
}

export type TableController = ReturnType<typeof useTable>;
