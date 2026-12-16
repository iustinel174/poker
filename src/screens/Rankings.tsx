import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, X as XIcon, Shuffle } from 'lucide-react';
import { ScreenHeader } from './Settings';
import { PlayingCard } from '../components/PlayingCard';
import { Card, cardKey, fullDeck, parseCards, shuffle } from '../engine/cards';
import { evaluate, explainComparison, HandValue } from '../engine/evaluator';
import { play } from '../audio/sfx';
import { useStore } from '../state/store';
import { settingsStore } from '../state/settings';

export const RANKINGS: { name: string; cards: string; text: string; odds: string; key: string }[] = [
  { name: 'Royal Flush', cards: 'Ah Kh Qh Jh Th', key: 'Ah Kh Qh Jh Th', text: 'A, K, Q, J, 10 all of the same suit. The best possible hand.', odds: '0.003%' },
  { name: 'Straight Flush', cards: '9s 8s 7s 6s 5s', key: '9s 8s 7s 6s 5s', text: 'Five cards in a row, all the same suit.', odds: '0.03%' },
  { name: 'Four of a Kind', cards: 'Qc Qd Qh Qs 7d', key: 'Qc Qd Qh Qs', text: 'Four cards of the same rank.', odds: '0.17%' },
  { name: 'Full House', cards: 'Jh Jc Jd 4s 4h', key: 'Jh Jc Jd 4s 4h', text: 'Three of a kind plus a pair. Ranked by the three-of-a-kind first.', odds: '2.6%' },
  { name: 'Flush', cards: 'Kd Td 8d 5d 2d', key: 'Kd Td 8d 5d 2d', text: 'Any five cards of the same suit, not in a row. Highest card decides ties.', odds: '3.0%' },
  { name: 'Straight', cards: '9c 8d 7h 6s 5c', key: '9c 8d 7h 6s 5c', text: 'Five cards in a row, mixed suits. Ace can be high (A-K-Q-J-10) or low (5-4-3-2-A).', odds: '4.6%' },
  { name: 'Three of a Kind', cards: '7s 7h 7d Kc 2h', key: '7s 7h 7d', text: 'Three cards of the same rank.', odds: '4.8%' },
  { name: 'Two Pair', cards: 'As Ad 8c 8h Qs', key: 'As Ad 8c 8h', text: 'Two different pairs. Highest pair decides, then the second pair, then the kicker.', odds: '23.5%' },
  { name: 'One Pair', cards: 'Th Tc Ks 6d 3c', key: 'Th Tc', text: 'Two cards of the same rank. Kickers (the other cards) break ties.', odds: '43.8%' },
  { name: 'High Card', cards: 'Ac Jd 8s 6h 3c', key: 'Ac', text: 'No combination at all — your highest card plays.', odds: '17.4%' },
];

export function RankingLadder({ width = 38, compact = false }: { width?: number; compact?: boolean }) {
  return (
    <div className="ladder">
      {RANKINGS.map((r, i) => {
        const keys = new Set(parseCards(r.key).map(cardKey));
        return (
          <div key={r.name} className="ladder-row">
            <span className="ladder-n num">{i + 1}</span>
            <div className="ladder-main">
              <div className="ladder-head">
                <span className="ladder-name">{r.name}</span>
                {!compact && <span className="ladder-odds">{r.odds}</span>}
              </div>
              <div className="ladder-cards">
                {parseCards(r.cards).map((c, k) => (
                  <PlayingCard key={k} card={c} width={width} compact={width < 36} animate={false} dim={!keys.has(cardKey(c))} />
                ))}
              </div>
              {!compact && <div className="ladder-text">{r.text}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Rankings() {
  const [tab, setTab] = useState<'gallery' | 'quiz'>('gallery');
  const settings = useStore(settingsStore);
  return (
    <div className={`screen ${settings.fourColor ? 'four-color' : ''}`}>
      <ScreenHeader title="Hand Rankings" />
      <div style={{ padding: '0 18px 6px' }}>
        <div className="segmented">
          <button className={tab === 'gallery' ? 'on' : ''} onClick={() => setTab('gallery')}>
            Gallery
          </button>
          <button className={tab === 'quiz' ? 'on' : ''} onClick={() => setTab('quiz')}>
            Which hand wins?
          </button>
        </div>
      </div>
      <div className="scroll">
        {tab === 'gallery' ? (
          <>
            <p className="lead">From strongest to weakest. Your best five cards from the seven available (your two + five on the board) make your hand. The highlighted cards form the combination.</p>
            <RankingLadder width={44} />
            <p className="row-sub" style={{ marginTop: 14 }}>Percentages: how often you end up with each hand using seven cards.</p>
          </>
        ) : (
          <Quiz />
        )}
      </div>
    </div>
  );
}

interface Deal {
  board: Card[];
  a: Card[];
  b: Card[];
  ha: HandValue;
  hb: HandValue;
}

function newDeal(): Deal {
  // Prefer deals where at least one player has a pair or better (more instructive).
  for (let tries = 0; ; tries++) {
    const d = shuffle(fullDeck());
    const board = d.slice(0, 5);
    const a = d.slice(5, 7);
    const b = d.slice(7, 9);
    const ha = evaluate([...a, ...board]);
    const hb = evaluate([...b, ...board]);
    if ((ha.category > 0 || hb.category > 0) || tries > 20) return { board, a, b, ha, hb };
  }
}

function Quiz() {
  const [deal, setDeal] = useState<Deal>(() => newDeal());
  const [answer, setAnswer] = useState<'a' | 'b' | 'split' | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0, streak: 0 });

  const truth: 'a' | 'b' | 'split' = deal.ha.score > deal.hb.score ? 'a' : deal.hb.score > deal.ha.score ? 'b' : 'split';
  const correct = answer === truth;
  const winner = truth === 'b' ? deal.hb : deal.ha;
  const best = useMemo(() => new Set((answer ? winner.cards : []).map(cardKey)), [answer, winner]);
  const explanation = truth === 'a' ? explainComparison(deal.ha, deal.hb) : truth === 'b' ? explainComparison(deal.hb, deal.ha) : explainComparison(deal.ha, deal.hb);

  const pick = (x: 'a' | 'b' | 'split') => {
    if (answer) return;
    setAnswer(x);
    const ok = x === truth;
    play(ok ? 'win' : 'lose');
    setScore((s) => ({ right: s.right + (ok ? 1 : 0), total: s.total + 1, streak: ok ? s.streak + 1 : 0 }));
  };
  const next = () => {
    setDeal(newDeal());
    setAnswer(null);
    play('deal');
  };
  const hl = (c: Card, own: 'a' | 'b') => !!answer && (truth === own || truth === 'split') && best.has(cardKey(c));

  return (
    <div className="quiz">
      <div className="quiz-score num">
        Score {score.right}/{score.total} {score.streak >= 2 && <span className="streak">· streak {score.streak}</span>}
      </div>
      <div className="quiz-board">
        <span className="eyebrow">Board</span>
        <div className="quiz-cards">
          {deal.board.map((c, i) => (
            <PlayingCard key={cardKey(c)} card={c} width={52} delay={i * 0.05} highlight={!!answer && best.has(cardKey(c))} dim={!!answer && !best.has(cardKey(c))} />
          ))}
        </div>
      </div>
      <div className="quiz-players">
        {(['a', 'b'] as const).map((p) => {
          const cards = p === 'a' ? deal.a : deal.b;
          const h = p === 'a' ? deal.ha : deal.hb;
          return (
            <button key={p} className={`quiz-player ${answer && (truth === p || truth === 'split') ? 'won' : ''}`} onClick={() => pick(p)} disabled={!!answer}>
              <span className="eyebrow">Player {p.toUpperCase()}</span>
              <div className="quiz-cards">
                {cards.map((c) => (
                  <PlayingCard key={cardKey(c)} card={c} width={50} highlight={hl(c, p)} />
                ))}
              </div>
              <AnimatePresence>
                {answer && (
                  <motion.span className="quiz-hand" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
                    {h.name}
                  </motion.span>
                )}
              </AnimatePresence>
            </button>
          );
        })}
      </div>
      {!answer ? (
        <>
          <p className="row-sub" style={{ textAlign: 'center' }}>Tap the player with the better hand — or call it a split.</p>
          <button className="btn btn-ghost btn-block" onClick={() => pick('split')}>
            It's a split pot
          </button>
        </>
      ) : (
        <motion.div className={`quiz-result ${correct ? 'ok' : 'bad'}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <div className="quiz-verdict">
            {correct ? <Check size={18} /> : <XIcon size={18} />}
            {correct ? 'Correct!' : truth === 'split' ? 'Not quite — it is a split.' : `Not quite — Player ${truth.toUpperCase()} wins.`}
          </div>
          <p>{explanation}</p>
          <button className="btn btn-gold btn-block" onClick={next}>
            <Shuffle size={17} /> Next deal
          </button>
        </motion.div>
      )}
    </div>
  );
}
