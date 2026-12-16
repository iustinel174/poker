import { memo, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, Lightbulb, MoreHorizontal, Undo2, Volume2, VolumeX, X, Eye, RotateCcw, Settings as SettingsIcon } from 'lucide-react';
import { PlayingCard } from '../components/PlayingCard';
import { Avatar, BOTS } from '../components/Avatar';
import { ChipStack, ChipDisc } from '../components/Chips';
import { ActionBar } from '../components/ActionBar';
import { useSize } from '../components/useSize';
import { LANDSCAPE_PHONE, useMedia } from '../components/useMedia';
import { computeLayout, Pt } from './tableLayout';
import { HUMAN, TableController, TableMode, useTable } from '../game/useTable';
import { GameState, PlayerState, isRunout, totalPot } from '../engine/game';
import { Card, cardKey } from '../engine/cards';
import { evaluate } from '../engine/evaluator';
import { navigate } from '../router';
import { useStore } from '../state/store';
import { settingsStore, animationsOn } from '../state/settings';
import { Hint } from '../coach/coach';

const fmt = (x: number) => x.toLocaleString('en-US');


function actionLabel(p: PlayerState): string | null {
  const a = p.lastAction;
  if (!a) return null;
  switch (a.type) {
    case 'fold':
      return 'Fold';
    case 'check':
      return 'Check';
    case 'call':
      return p.allIn ? 'All-in' : 'Call';
    case 'bet':
      return p.allIn ? 'All-in' : 'Bet';
    case 'raise':
      return p.allIn ? 'All-in' : 'Raise';
    case 'allin':
      return 'All-in';
    default:
      return null;
  }
}

interface TableProps {
  mode: TableMode;
  /** Optional coach narration banner (tutorial). */
  narration?: (g: GameState) => string | null;
  onHandComplete?: (g: GameState) => void;
  onExit?: () => void;
  title?: string;
}

export function TableScreen({ mode, narration, onHandComplete, onExit, title }: TableProps) {
  const t = useTable(mode);
  const settings = useStore(settingsStore);
  const anim = animationsOn(settings);
  const [menu, setMenu] = useState(false);
  const [wrapRef, size] = useSize<HTMLDivElement>();
  const landscape = useMedia(LANDSCAPE_PHONE);
  const [feltHost, setFeltHost] = useState<HTMLDivElement | null>(null);
  const [sideHost, setSideHost] = useState<HTMLDivElement | null>(null);
  const [raising, setRaising] = useState(false);
  const host = landscape ? sideHost : feltHost;
  const L = useMemo(() => computeLayout(size.w, size.h, landscape), [size.w, size.h, landscape]);
  const g = t.game;

  useEffect(() => {
    if (g.phase === 'complete' && t.resultVisible) onHandComplete?.(g);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.phase, t.resultVisible]);

  const exit = onExit ?? (() => navigate('home'));
  const result = g.result;
  const showdown = !!result?.showdown;
  const runout = isRunout(g);
  const winningKeys = useMemo(() => {
    if (!result || !t.resultVisible || !result.showdown) return null;
    const keys = new Set<string>();
    for (const pot of result.pots.slice(0, 1)) pot.hand?.cards.forEach((c) => keys.add(cardKey(c)));
    return keys;
  }, [result, t.resultVisible]);

  const boardW = L.cardW;
  const offset = (from: Pt, to: Pt) => ({ x: from.x - to.x, y: from.y - to.y });
  const at = (p: Pt) => ({ left: p.x, top: p.y });
  const dealFrom = useMemo(() => L.seats.map((s) => ({ x: L.pot.x - s.x, y: L.pot.y - s.y })), [L]);
  const showResult = g.phase === 'complete' && t.resultVisible && !!result;
  // Room under the board for the result card (portrait); it may cover the lower rail, never the board.
  // Overlays under the board get exactly the room below it (they scroll inside if needed), never the board itself.
  const belowBoard = Math.floor(L.belowBoard - 8);
  const resultMaxH = Math.max(110, belowBoard);
  const hintMaxH = Math.max(44, belowBoard);

  const revealSeat = (i: number) => {
    const p = g.players[i];
    if (i === HUMAN) return true;
    if (p.sittingOut) return false;
    if (g.phase === 'complete' && t.revealAll) return true;
    if (p.folded) return false;
    return (g.phase === 'complete' && showdown) || runout;
  };

  const pot = totalPot(g);
  const me = g.players[HUMAN];
  const myHand = me.hole.length === 2 && g.board.length >= 3 ? evaluate([...me.hole, ...g.board]).name : null;
  const thinkingName = t.thinking !== null ? g.players[t.thinking].name : null;
  const waitingText =
    g.phase === 'complete'
      ? ''
      : me.folded
        ? 'You folded — watching the hand'
        : me.allIn
          ? 'You are all-in'
          : thinkingName
            ? `${thinkingName} is thinking…`
            : 'Dealing…';
  const narrate = narration?.(g) ?? null;

  return (
    <div className={`screen table-screen ${settings.fourColor ? 'four-color' : ''} ${landscape ? 'landscape' : ''}`}>
      <div className="topbar table-top">
        <button className="icon-btn" onClick={exit} aria-label="Leave table">
          <ChevronLeft size={22} />
        </button>
        <div className="table-title">
          <span className="eyebrow">{title ?? (mode === 'practice' ? 'Practice' : mode === 'tutorial' ? 'Lesson 6' : 'Quick Play')}</span>
          <span className="table-sub num">
            Hand {g.handNumber} · Blinds {g.smallBlind}/{g.bigBlind}
          </span>
        </div>
        {t.canUndo ? (
          <button className="icon-btn" onClick={t.undo} aria-label="Undo last decision">
            <Undo2 size={20} />
          </button>
        ) : (
          <button className="icon-btn" onClick={() => settingsStore.set((s) => ({ ...s, sound: !s.sound }))} aria-label="Toggle sound">
            {settings.sound ? <Volume2 size={20} /> : <VolumeX size={20} />}
          </button>
        )}
        <button className="icon-btn" onClick={() => setMenu((m) => !m)} aria-label="Table menu">
          <MoreHorizontal size={22} />
        </button>
      </div>

      <AnimatePresence>
        {menu && (
          <TableMenu
            mode={mode}
            t={t}
            onClose={() => setMenu(false)}
            onExit={exit}
          />
        )}
      </AnimatePresence>

      {/* Tutorial narration: its own fixed-height bar in portrait, so it never covers a seat. */}
      {narration && !landscape && (
        <div className="narration-bar">
          <AnimatePresence mode="wait" initial={false}>
            {narrate && (
              <motion.div key={narrate} className="narration" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
                {narrate}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      <div className={`felt-wrap ${L.wide ? 'wide' : ''} ${L.compact ? 'compact' : ''}`} ref={wrapRef}>
        <div className="felt">
          <div className="felt-inner" />
          <div className="felt-logo">RIVER</div>
        </div>

        {size.w > 0 && (
          <>
            {/* Pot */}
            <div className="pot" style={at(L.pot)}>
              <AnimatePresence>
                {pot > 0 && !(g.phase === 'complete' && t.resultVisible) && (
                  <motion.div className="pot-inner" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}>
                    <ChipDisc color="gold" size={14} />
                    <span className="pot-label">Pot</span>
                    <span className="num pot-amt">{fmt(g.phase === 'complete' ? result?.totalPot ?? pot : pot)}</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Board */}
            <div className="board" style={{ top: L.boardY }}>
              {[0, 1, 2, 3, 4].map((k) => {
                const c = g.board[k];
                if (!c) return <div key={`slot${k}`} className="card-slot" style={{ ['--w' as string]: `${boardW}px` }} />;
                const flopDelay = k < 3 ? k * 0.12 : 0;
                return (
                  <PlayingCard
                    key={`${g.handNumber}-${cardKey(c)}`}
                    card={c}
                    width={boardW}
                    animate={anim}
                    flipIn
                    delay={anim ? flopDelay : 0}
                    highlight={winningKeys?.has(cardKey(c))}
                    dim={winningKeys ? !winningKeys.has(cardKey(c)) : false}
                  />
                );
              })}
            </div>

            {/* Bets in front of players */}
            {g.players.map((p, i) => (
              <div key={`bet${i}`} className="bet-spot" style={at(L.bets[i])}>
                <AnimatePresence>
                  {p.bet > 0 && (
                    <motion.div
                      key={`${g.handNumber}-${g.street}`}
                      initial={anim ? { ...offset(L.seats[i], L.bets[i]), opacity: 0, scale: 0.6 } : false}
                      animate={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                      exit={anim ? { ...offset(L.pot, L.bets[i]), opacity: 0, scale: 0.7, transition: { duration: 0.35, ease: 'easeIn' } } : { opacity: 0 }}
                      transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                    >
                      <ChipStack amount={p.bet} />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ))}

            {/* Winnings flying to winners */}
            <AnimatePresence>
              {result &&
                t.resultVisible &&
                result.winners.map((w) => (
                  <motion.div
                    key={`win${g.handNumber}-${w}`}
                    className="bet-spot"
                    style={at(L.pot)}
                    initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                    animate={anim ? { ...offset(L.seats[w], L.pot), opacity: [1, 1, 0], scale: [1, 1.1, 0.8] } : { opacity: 0 }}
                    transition={{ duration: 0.9, ease: 'easeInOut' }}
                  >
                    <ChipStack amount={result.payouts[w]} />
                  </motion.div>
                ))}
            </AnimatePresence>

            {/* Dealer button */}
            {g.handNumber > 0 && (
              <div className="dealer-btn" style={{ transform: `translate(${L.buttons[g.dealer].x}px, ${L.buttons[g.dealer].y}px)` }}>
                D
              </div>
            )}

            {/* Bots */}
            {[1, 2, 3].map((i) => (
              <BotSeat
                key={i}
                p={g.players[i]}
                handNumber={g.handNumber}
                street={g.street}
                result={g.result}
                seat={i}
                pos={L.seats[i]}
                avatar={L.avatar}
                compact={L.compact}
                thinking={t.thinking === i}
                reveal={revealSeat(i)}
                winningKeys={winningKeys}
                showResult={t.resultVisible}
                anim={anim}
                dealFrom={dealFrom[i]}
              />
            ))}

          </>
        )}

        {/* Hint, sizing panel and hand result are drawn here in portrait */}
        <div className="felt-overlay-bottom" ref={setFeltHost} />
      </div>

      {/* Landscape: the same overlays live in the side column */}
      <div className="side-slot" ref={setSideHost} />

      {host &&
        createPortal(
          <>
            {landscape && (
              <AnimatePresence mode="wait" initial={false}>
                {narrate && (
                  <motion.div key={narrate} className="narration" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
                    {narrate}
                  </motion.div>
                )}
              </AnimatePresence>
            )}
            <AnimatePresence>
              {t.feedback && !raising && !showResult && <FeedbackCard key={t.feedback.title} hint={t.feedback} onClose={t.dismissFeedback} />}
            </AnimatePresence>
            <AnimatePresence>
              {t.hint && !raising && !showResult && <HintBubble key="hint" hint={t.hint} expanded={mode === 'tutorial'} onClose={t.dismissHint} maxHeight={landscape ? undefined : hintMaxH} />}
            </AnimatePresence>
            <AnimatePresence>
              {showResult && <ResultCard key={`r${g.handNumber}`} t={t} maxHeight={landscape ? undefined : resultMaxH} />}
            </AnimatePresence>
          </>,
          host,
        )}

      {/* Hero */}
      <div className={`hero ${g.toAct === HUMAN ? 'turn' : ''} ${me.folded ? 'folded' : ''}`}>
        <div className="hero-cards">
          {me.hole.map((c: Card, k: number) => (
            <PlayingCard
              key={`${g.handNumber}-h${k}`}
              card={c}
              width={landscape ? 62 : Math.min(78, Math.max(58, Math.floor(size.w / 5.4)))}
              animate={anim}
              from={{ x: 0, y: -Math.max(160, size.h * 0.45) }}
              delay={anim ? 0.08 + k * 0.16 : 0}
              highlight={winningKeys?.has(cardKey(c)) && result?.winners.includes(HUMAN)}
              dim={me.folded}
              style={{ rotate: k === 0 ? '-4deg' : '4deg', marginLeft: k === 1 ? -14 : 0 }}
            />
          ))}
        </div>
        <div className="hero-info">
          <div className="hero-row">
            <Avatar kind="you" size={30} />
            <span className="hero-name">You</span>
            {g.dealer === HUMAN && <span className="tag">D</span>}
            {g.sbIndex === HUMAN && g.handNumber > 0 && <span className="tag">SB</span>}
            {g.bbIndex === HUMAN && g.handNumber > 0 && <span className="tag">BB</span>}
          </div>
          <div className="hero-stack num">
            <ChipDisc color="gold" size={13} /> {fmt(me.stack)}
          </div>
          <div className="hero-hand">
            {me.folded ? 'Folded' : g.phase === 'complete' && result?.hands[HUMAN] ? result.hands[HUMAN]!.name : myHand ?? (g.toAct === HUMAN ? 'Your turn' : ' ')}
          </div>
          {mode === 'practice' && t.equity !== null && !me.folded && (
            <div className="equity" title="Estimated chance to win against the players still in the hand">
              <div className="equity-bar">
                <motion.div className="equity-fill" animate={{ width: `${Math.round(t.equity * 100)}%` }} />
              </div>
              <span className="num">Win chance {Math.round(t.equity * 100)}%</span>
            </div>
          )}
        </div>
      </div>

      {/* Actions or result */}
      <div className="bottom-dock">
        <AnimatePresence mode="wait" initial={false}>
          {showResult ? (
            <ResultActions key={`ra${g.handNumber}`} t={t} mode={mode} onExit={exit} />
          ) : (
            <motion.div key="actions" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
              <ActionBar
                legal={t.legal}
                pot={pot}
                myBet={me.bet}
                bigBlind={g.bigBlind}
                waitingText={waitingText}
                onAction={t.act}
                panelHost={host}
                onRaisingChange={setRaising}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="toasts">
        <AnimatePresence>
          {t.toasts.map((x) => (
            <motion.div
              key={x.id}
              className={`toast ${x.kind}`}
              initial={{ opacity: 0, y: -12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12 }}
            >
              {x.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

const BotSeat = memo(function BotSeat({
  p,
  handNumber,
  street,
  result,
  seat,
  pos,
  avatar,
  compact,
  thinking,
  reveal,
  winningKeys,
  showResult,
  anim,
  dealFrom,
}: {
  p: PlayerState;
  handNumber: number;
  street: GameState['street'];
  result: GameState['result'];
  seat: number;
  pos: Pt;
  avatar: number;
  compact: boolean;
  thinking: boolean;
  reveal: boolean;
  winningKeys: Set<string> | null;
  showResult: boolean;
  anim: boolean;
  dealFrom: Pt;
}) {
  const bot = BOTS[seat - 1];
  const isWinner = showResult && !!result?.winners.includes(seat);
  const label = actionLabel(p);
  const hand = showResult && result?.hands[seat];
  const net = showResult && result ? result.payouts[seat] : 0;
  return (
    <div
      className={`seat ${p.folded ? 'folded' : ''} ${thinking ? 'thinking' : ''} ${isWinner ? 'winner' : ''} ${p.sittingOut ? 'out' : ''}`}
      style={{ left: pos.x, top: pos.y }}
    >
      <div className="seat-cards">
        {p.hole.length === 2 &&
          (!p.folded || reveal) &&
          p.hole.map((c, k) => (
            <PlayingCard
              key={`${handNumber}-${seat}-${k}-${reveal ? 'up' : 'down'}`}
              card={reveal ? c : null}
              faceDown={!reveal}
              width={reveal ? (compact ? 31 : 34) : compact ? 23 : 26}
              compact={reveal}
              animate={anim}
              from={reveal ? undefined : dealFrom}
              flipIn={reveal}
              delay={anim && !reveal ? 0.05 + (seat - 1) * 0.06 + k * 0.24 : 0}
              highlight={!!winningKeys && isWinner && winningKeys.has(cardKey(c))}
              style={{ rotate: reveal ? '0deg' : k === 0 ? '-7deg' : '7deg', marginLeft: k === 1 ? (reveal ? -4 : -12) : 0 }}
            />
          ))}
      </div>
      <div className="seat-avatar">
        <Avatar kind={bot.id} size={avatar} active={thinking} />
        {thinking && <span className="think-dots"><i /><i /><i /></span>}
      </div>
      <div className="seat-plate">
        <span className="seat-name">{p.name}</span>
        <span className="seat-stack num">{p.sittingOut ? 'Busted' : fmt(p.stack)}</span>
      </div>
      <AnimatePresence>
        {label && !showResult && (
          <motion.span
            key={label + street}
            className={`seat-action a-${label.toLowerCase().replace(/[^a-z]/g, '')}`}
            initial={{ opacity: 0, y: 4, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
          >
            {label}
          </motion.span>
        )}
        {showResult && hand && (
          <motion.span key="hand" className={`seat-action hand ${isWinner ? 'win' : ''}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {hand.name}
          </motion.span>
        )}
        {showResult && net > 0 && (
          <motion.span key="net" className="seat-win num" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
            +{fmt(net)}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
});

function HintBubble({ hint, expanded: startExpanded, onClose, maxHeight }: { hint: Hint; expanded?: boolean; onClose: () => void; maxHeight?: number }) {
  const [open, setOpen] = useState(!!startExpanded);
  return (
    <motion.div
      className={`hint ${hint.tone} ${open ? 'open' : ''}`}
      style={maxHeight ? { maxHeight } : undefined}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 10 }}
      transition={{ duration: 0.2 }}
    >
      <button className="hint-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Lightbulb size={15} />
        <span className="hint-first">{open ? hint.title : hint.lines[0]}</span>
      </button>
      <button className="hint-close" onClick={onClose} aria-label="Dismiss hint">
        <X size={14} />
      </button>
      {open && (
        <ul className="hint-lines">
          {hint.lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      )}
    </motion.div>
  );
}

function FeedbackCard({ hint, onClose }: { hint: Hint; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 9000);
    return () => clearTimeout(t);
  }, [hint, onClose]);
  return (
    <motion.div className={`feedback ${hint.tone}`} initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
      <div className="feedback-title">{hint.title}</div>
      <div className="feedback-text">{hint.lines.join(' ')}</div>
      <button className="hint-close" onClick={onClose} aria-label="Dismiss">
        <X size={14} />
      </button>
    </motion.div>
  );
}

function ResultCard({ t, maxHeight }: { t: TableController; maxHeight?: number }) {
  const g = t.game;
  const r = g.result!;
  const humanNet = r.net[HUMAN];
  const winHand = r.pots[0].hand;
  const busted = g.players[HUMAN].stack <= 0;
  return (
    <motion.div
      className="result-sheet"
      style={maxHeight ? { maxHeight } : undefined}
      initial={{ y: 24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 16, opacity: 0, transition: { duration: 0.15 } }}
      transition={{ type: 'spring', stiffness: 320, damping: 30 }}
    >
      <div className="result-top">
        <div className="result-headline">{r.headline}</div>
        <div className={`result-net num ${humanNet > 0 ? 'pos' : humanNet < 0 ? 'neg' : ''}`}>
          {humanNet > 0 ? '+' : ''}
          {fmt(humanNet)}
        </div>
      </div>
      <p className="result-expl">{r.explanation}</p>
      {r.pots.length > 1 && (
        <div className="result-pots">
          {r.pots.map((p, i) => (
            <span key={i} className="pill num">
              {p.label}: {fmt(p.amount)} → {p.winners.map((w) => (w === HUMAN ? 'You' : g.players[w].name)).join(' & ')}
            </span>
          ))}
        </div>
      )}
      {winHand && (
        <div className="result-cards">
          {winHand.cards.map((c, i) => (
            <PlayingCard key={i} card={c} width={26} compact animate={false} />
          ))}
          <span className="result-hand-name">{winHand.name}</span>
        </div>
      )}
      {busted && <p className="result-note">You ran out of virtual chips. A rebuy is free — these chips have no real-money value.</p>}
    </motion.div>
  );
}

function ResultActions({ t, mode, onExit }: { t: TableController; mode: TableMode; onExit: () => void }) {
  const busted = t.game.players[HUMAN].stack <= 0;
  return (
    <motion.div
      className="act-row result-actions"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 10 }}
      transition={{ duration: 0.16 }}
    >
      {busted ? (
        <>
          <button className="act act-ghost" onClick={onExit}>
            Home
          </button>
          <button className="act act-raise act-wide" onClick={t.rebuy}>
            <span className="act-inline">
              <RotateCcw size={17} /> Rebuy 1,000
            </span>
          </button>
        </>
      ) : (
        <>
          {mode === 'practice' && (
            <button className={`act act-ghost ${t.revealAll ? 'on' : ''}`} onClick={() => t.setRevealAll(!t.revealAll)} aria-pressed={t.revealAll}>
              <Eye size={18} />
              <span className="act-small">{t.revealAll ? 'Hide cards' : 'Show all'}</span>
            </button>
          )}
          {mode === 'tutorial' ? (
            <>
              <button className="act act-ghost" onClick={t.nextHand}>
                Another hand
              </button>
              <button className="act act-raise act-wide" onClick={onExit}>
                Finish lesson
              </button>
            </>
          ) : (
            <button className="act act-raise act-wide" onClick={t.nextHand}>
              Next Hand
            </button>
          )}
        </>
      )}
    </motion.div>
  );
}

function TableMenu({ mode, t, onClose, onExit }: { mode: TableMode; t: TableController; onClose: () => void; onExit: () => void }) {
  const settings = useStore(settingsStore);
  const [confirm, setConfirm] = useState(false);
  const toggle = (k: 'sound' | 'hints' | 'animations') => settingsStore.set((s) => ({ ...s, [k]: !s[k] }));
  return (
    <>
      <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div className="menu" initial={{ opacity: 0, y: -8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8 }}>
        <button className="menu-item" onClick={() => toggle('sound')}>
          {settings.sound ? <Volume2 size={18} /> : <VolumeX size={18} />} Sound <span className="menu-val">{settings.sound ? 'On' : 'Off'}</span>
        </button>
        {mode === 'quick' && (
          <button className="menu-item" onClick={() => toggle('hints')}>
            <Lightbulb size={18} /> Hints <span className="menu-val">{settings.hints ? 'On' : 'Off'}</span>
          </button>
        )}
        <button className="menu-item" onClick={() => toggle('animations')}>
          <span style={{ width: 18, textAlign: 'center' }}>✦</span> Animations <span className="menu-val">{settings.animations ? 'On' : 'Off'}</span>
        </button>
        <button
          className="menu-item"
          onClick={() => {
            onClose();
            navigate('settings');
          }}
        >
          <SettingsIcon size={18} /> All settings
        </button>
        {mode !== 'tutorial' &&
          (confirm ? (
            <button
              className="menu-item danger"
              onClick={() => {
                t.newGame();
                onClose();
              }}
            >
              <RotateCcw size={18} /> Tap again to restart (stacks reset to 1,000)
            </button>
          ) : (
            <button className="menu-item" onClick={() => setConfirm(true)}>
              <RotateCcw size={18} /> New game
            </button>
          ))}
        <button className="menu-item" onClick={onExit}>
          <ChevronLeft size={18} /> Leave table
        </button>
      </motion.div>
    </>
  );
}

