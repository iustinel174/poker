import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { Action, LegalActions } from '../engine/game';
import { play } from '../audio/sfx';

const fmt = (x: number) => x.toLocaleString('en-US');
const SLIDER_MAX = 1000;

interface Props {
  legal: LegalActions | null;
  /** Pot including all current bets. */
  pot: number;
  /** The player's chips already in front of them this street. */
  myBet: number;
  bigBlind: number;
  waitingText: string;
  onAction: (a: Action) => void;
  /** Where the sizing panel is drawn (above the hero cards, so the table never shrinks). */
  panelHost: HTMLElement | null;
  onRaisingChange?: (raising: boolean) => void;
}

export function ActionBar({ legal, pot, myBet, bigBlind, waitingText, onAction, panelHost, onRaisingChange }: Props) {
  const [raising, setRaising] = useState(false);
  const [amount, setAmount] = useState(0);

  // Close the raise panel whenever the decision changes.
  useEffect(() => setRaising(false), [legal?.player, legal?.minTo, legal?.callAmount, legal === null]);
  useEffect(() => onRaisingChange?.(raising), [raising, onRaisingChange]);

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
  // The slider is curved (squared) so small bets get most of its travel: easier to dial with a finger.
  const span = Math.max(1, L.maxTo - L.minTo);
  const sliderPos = Math.round(Math.sqrt(Math.max(0, Math.min(1, (amount - L.minTo) / span))) * SLIDER_MAX);
  const fromSlider = (pos: number) => {
    if (pos >= SLIDER_MAX) return L.maxTo;
    if (pos <= 0) return L.minTo;
    const raw = L.minTo + span * (pos / SLIDER_MAX) ** 2;
    return Math.max(L.minTo, Math.min(L.maxTo, Math.round(raw / step) * step));
  };
  // Size of the raise on top of a call, as a share of the pot after calling (a pot-sized raise reads 100%).
  const potPct = Math.round(((amount - myBet - L.callAmount) / Math.max(1, pot + L.callAmount)) * 100);
  const verb = L.isBet ? 'Bet' : 'Raise to';

  const panel = (
    <AnimatePresence>
      {raising && (
        <motion.div
          key="raise"
          className="raise-panel"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          transition={{ duration: 0.16 }}
        >
          <div className="raise-head">
            <div className="raise-amount">
              <span className="raise-label">{amount >= L.maxTo ? 'All-in' : verb}</span>
              <span className="num">{fmt(Math.round(amount))}</span>
            </div>
            <div className="raise-sub num">{potPct}% pot</div>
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
              min={0}
              max={SLIDER_MAX}
              step={1}
              value={sliderPos}
              aria-label="Bet amount"
              aria-valuetext={`${fmt(Math.round(amount))} chips`}
              onChange={(e) => setAmount(fromSlider(Number(e.target.value)))}
              style={{ ['--fill' as string]: `${(sliderPos / SLIDER_MAX) * 100}%` }}
            />
            <button className="step-btn" aria-label="Increase" onClick={() => setAmount((a) => Math.min(L.maxTo, a + step * 2))}>
              +
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div className="action-bar">
      {panelHost && createPortal(panel, panelHost)}
      <AnimatePresence initial={false} mode="wait">
        {raising ? (
          <motion.div
            key="confirm"
            className="act-row"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.14 }}
          >
            <button className="act act-cancel" onClick={() => setRaising(false)} aria-label="Cancel raise">
              <X size={20} />
              <span className="act-small">Cancel</span>
            </button>
            <button className="act act-raise act-wide" onClick={confirmRaise}>
              {amount >= L.maxTo ? 'All-in' : L.isBet ? 'Bet' : 'Raise to'}
              <span className="num">{fmt(amount >= L.maxTo ? L.maxTo : Math.round(amount))}</span>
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
