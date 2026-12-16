import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { Action, LegalActions } from '../engine/game';
import { play } from '../audio/sfx';

const fmt = (x: number) => x.toLocaleString('en-US');

interface Props {
  legal: LegalActions | null;
  /** Pot including all current bets. */
  pot: number;
  /** The player's chips already in front of them this street. */
  myBet: number;
  bigBlind: number;
  waitingText: string;
  onAction: (a: Action) => void;
}

export function ActionBar({ legal, pot, myBet, bigBlind, waitingText, onAction }: Props) {
  const [raising, setRaising] = useState(false);
  const [amount, setAmount] = useState(0);

  // Close the raise panel whenever the decision changes.
  useEffect(() => setRaising(false), [legal?.player, legal?.minTo, legal?.callAmount, legal === null]);

  const presets = useMemo(() => {
    if (!legal || !legal.canRaise) return [];
    // Pot-sized raise: call first, then raise by the pot after calling.
    const potAfterCall = pot + legal.callAmount;
    const base = myBet + legal.callAmount;
    const mk = (label: string, frac: number) => {
      const to = Math.round(base + potAfterCall * frac);
      return { label, to: Math.max(legal.minTo, Math.min(legal.maxTo, to)) };
    };
    const list = [mk('½ Pot', 0.5), mk('⅔ Pot', 2 / 3), mk('Pot', 1), { label: 'All-in', to: legal.maxTo }];
    return list;
  }, [legal, pot, myBet]);

  if (!legal) {
    return (
      <div className="action-bar waiting">
        <div className="waiting-text">{waitingText}</div>
      </div>
    );
  }

  const L = legal;
  const onlyAllIn = L.canRaise && L.minTo >= L.maxTo;
  const callIsAllIn = L.canCall && L.callAmount >= 0 && L.maxTo <= L.callAmount + myBet;

  const openRaise = () => {
    play('tap');
    if (onlyAllIn) {
      onAction({ type: 'allin' });
      return;
    }
    setAmount(L.minTo);
    setRaising(true);
  };

  const confirmRaise = () => {
    const to = Math.max(L.minTo, Math.min(L.maxTo, Math.round(amount)));
    if (to >= L.maxTo) onAction({ type: 'allin' });
    else onAction({ type: L.isBet ? 'bet' : 'raise', amount: to });
    setRaising(false);
  };

  const step = bigBlind >= 10 ? 5 : 1;
  const verb = L.isBet ? 'Bet' : 'Raise to';

  return (
    <div className="action-bar">
      <AnimatePresence initial={false} mode="wait">
        {raising ? (
          <motion.div
            key="raise"
            className="raise-panel"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 14 }}
            transition={{ duration: 0.16 }}
          >
            <div className="raise-head">
              <button className="icon-btn small" onClick={() => setRaising(false)} aria-label="Cancel raise">
                <X size={18} />
              </button>
              <div className="raise-amount">
                <span className="raise-label">{amount >= L.maxTo ? 'All-in' : verb}</span>
                <span className="num">{fmt(Math.round(amount))}</span>
              </div>
              <div className="raise-sub num">{Math.round((amount - myBet) / Math.max(1, pot) * 100)}% pot</div>
            </div>
            <div className="presets">
              {presets.map((p) => (
                <button
                  key={p.label}
                  className={`preset ${Math.round(amount) === p.to ? 'on' : ''}`}
                  onClick={() => {
                    play('tap');
                    setAmount(p.to);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="slider-row">
              <button className="step-btn" aria-label="Decrease" onClick={() => setAmount((a) => Math.max(L.minTo, a - step * 2))}>
                −
              </button>
              <input
                type="range"
                className="slider"
                min={L.minTo}
                max={L.maxTo}
                step={1}
                value={amount}
                aria-label="Bet amount"
                onChange={(e) => {
                  const v = Number(e.target.value);
                  // Snap to the step except at the extremes.
                  setAmount(v >= L.maxTo ? L.maxTo : v <= L.minTo ? L.minTo : Math.round(v / step) * step);
                }}
                style={{ ['--fill' as string]: `${((amount - L.minTo) / Math.max(1, L.maxTo - L.minTo)) * 100}%` }}
              />
              <button className="step-btn" aria-label="Increase" onClick={() => setAmount((a) => Math.min(L.maxTo, a + step * 2))}>
                +
              </button>
            </div>
            <button className="btn btn-gold btn-block act-confirm" onClick={confirmRaise}>
              {amount >= L.maxTo ? `All-in ${fmt(L.maxTo)}` : `${verb} ${fmt(Math.round(amount))}`}
            </button>
          </motion.div>
        ) : (
          <motion.div
            key="main"
            className="act-row"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.14 }}
          >
            <button className="act act-fold" onClick={() => onAction({ type: 'fold' })}>
              Fold
            </button>
            {L.canCheck ? (
              <button className="act act-check" onClick={() => onAction({ type: 'check' })}>
                Check
              </button>
            ) : (
              <button className="act act-call" onClick={() => onAction({ type: callIsAllIn ? 'allin' : 'call' })}>
                {callIsAllIn ? 'All-in' : 'Call'}
                <span className="num">{fmt(L.callAmount)}</span>
              </button>
            )}
            {L.canRaise && (
              <button className="act act-raise" onClick={openRaise}>
                {onlyAllIn ? 'All-in' : L.isBet ? 'Bet' : 'Raise'}
                <span className="num">{onlyAllIn ? fmt(L.maxTo) : `${fmt(L.minTo)}+`}</span>
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
