import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, ChevronRight, X as XIcon, Minus } from 'lucide-react';
import { ScreenHeader } from './Settings';
import { PlayingCard } from '../components/PlayingCard';
import { SCENARIOS, Scenario, Choice, Level } from '../coach/scenarios';
import { parseCards } from '../engine/cards';
import { evaluate } from '../engine/evaluator';
import { describeHolding } from '../engine/analysis';
import { statsStore, awardAchievements } from '../state/stats';
import { useStore } from '../state/store';
import { settingsStore } from '../state/settings';
import { play } from '../audio/sfx';

const fmt = (x: number) => x.toLocaleString('en-US');
const LABEL: Record<Choice, string> = { fold: 'Fold', check: 'Check', call: 'Call', bet: 'Bet', raise: 'Raise' };
const LEVELS: { id: Level; name: string; sub: string }[] = [
  { id: 'easy', name: 'Easy', sub: 'Starting hands, free cards, the nuts' },
  { id: 'medium', name: 'Medium', sub: 'Pot odds, position, value bets' },
  { id: 'hard', name: 'Hard', sub: 'Draws, reads and stack sizes' },
];

const DONE_KEY = 'river.training.done.v1';
function loadDone(): Record<string, 'best' | 'ok' | 'miss'> {
  try {
    return JSON.parse(localStorage.getItem(DONE_KEY) || '{}');
  } catch {
    return {};
  }
}

export function Training() {
  const [level, setLevel] = useState<Level | null>(null);
  const [done, setDone] = useState(loadDone);
  const settings = useStore(settingsStore);

  const record = (s: Scenario, grade: 'best' | 'ok' | 'miss') => {
    const next = { ...done, [s.id]: grade };
    setDone(next);
    try {
      localStorage.setItem(DONE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    statsStore.set((st) => {
      const after = { ...st, trainingAnswered: st.trainingAnswered + 1, trainingCorrect: st.trainingCorrect + (grade !== 'miss' ? 1 : 0) };
      return awardAchievements(after).stats;
    });
  };

  return (
    <div className={`screen ${settings.fourColor ? 'four-color' : ''}`}>
      <ScreenHeader title="Training" />
      {level === null ? (
        <div className="scroll">
          <p className="lead">Real poker situations. Pick the decision you would make, then see why. No chips at stake.</p>
          {LEVELS.map((l) => {
            const list = SCENARIOS.filter((s) => s.level === l.id);
            const answered = list.filter((s) => done[s.id]).length;
            const good = list.filter((s) => done[s.id] && done[s.id] !== 'miss').length;
            return (
              <motion.button key={l.id} className="level-card" onClick={() => setLevel(l.id)} whileTap={{ scale: 0.98 }}>
                <div className="row-main">
                  <span className="level-name">{l.name}</span>
                  <span className="row-sub">{l.sub}</span>
                  <div className="level-dots">
                    {list.map((s) => (
                      <span key={s.id} className={`ldot ${done[s.id] ?? ''}`} />
                    ))}
                  </div>
                </div>
                <div className="level-score num">
                  {answered ? `${good}/${list.length}` : `${list.length} spots`}
                  <ChevronRight size={18} />
                </div>
              </motion.button>
            );
          })}
        </div>
      ) : (
        <Drill level={level} done={done} onRecord={record} onExit={() => setLevel(null)} />
      )}
    </div>
  );
}

function Drill({
  level,
  done,
  onRecord,
  onExit,
}: {
  level: Level;
  done: Record<string, string>;
  onRecord: (s: Scenario, g: 'best' | 'ok' | 'miss') => void;
  onExit: () => void;
}) {
  const list = useMemo(() => SCENARIOS.filter((s) => s.level === level), [level]);
  const firstOpen = Math.max(0, list.findIndex((s) => !done[s.id]));
  const [idx, setIdx] = useState(firstOpen);
  const [choice, setChoice] = useState<Choice | null>(null);
  const s = list[idx];
  const hole = parseCards(s.hole);
  const board = s.board ? parseCards(s.board) : [];
  const handName = board.length >= 3 ? evaluate([...hole, ...board]).name : describeHolding(hole, board);
  const grade = choice === null ? null : choice === s.best ? 'best' : s.ok?.includes(choice) ? 'ok' : 'miss';
  const need = s.toCall > 0 ? s.toCall / (s.pot + s.toCall) : 0;

  const answer = (c: Choice) => {
    if (choice) return;
    setChoice(c);
    const g = c === s.best ? 'best' : s.ok?.includes(c) ? 'ok' : 'miss';
    play(g === 'miss' ? 'lose' : 'win');
    onRecord(s, g);
  };
  const next = () => {
    setChoice(null);
    play('deal');
    if (idx + 1 < list.length) setIdx(idx + 1);
    else onExit();
  };

  return (
    <div className="scroll drill">
      <div className="drill-top">
        <button className="pill" onClick={onExit}>
          ← Levels
        </button>
        <span className="pill num">
          {level[0].toUpperCase() + level.slice(1)} · {idx + 1}/{list.length}
        </span>
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={s.id} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.2 }}>
          <div className="eyebrow">{s.concept}</div>
          <h2 className="drill-title">{s.title}</h2>
          <div className="mini-felt">
            <div className="mini-board">
              {[0, 1, 2, 3, 4].map((k) =>
                board[k] ? <PlayingCard key={k} card={board[k]} width={46} delay={k * 0.05} /> : <div key={k} className="card-slot" style={{ ['--w' as string]: '46px' }} />,
              )}
            </div>
            <div className="mini-facts num">
              <span>Pot {fmt(s.pot)}</span>
              <span>{s.toCall > 0 ? `To call ${fmt(s.toCall)}` : 'Nothing to call'}</span>
              <span>Stack {fmt(s.stack)}</span>
            </div>
          </div>
          <div className="drill-hero">
            <div style={{ display: 'flex' }}>
              {hole.map((c, k) => (
                <PlayingCard key={k} card={c} width={64} delay={0.1 + k * 0.08} style={{ rotate: k ? '4deg' : '-4deg', marginLeft: k ? -10 : 0 }} />
              ))}
            </div>
            <div className="row-main">
              <span className="row-sub">{s.position}</span>
              <span className="row-title">{handName.charAt(0).toUpperCase() + handName.slice(1)}</span>
            </div>
          </div>
          <p className="drill-situation">{s.situation}</p>

          <div className="drill-options">
            {s.options.map((c) => {
              const state = choice === null ? '' : c === s.best ? 'best' : s.ok?.includes(c) ? 'ok' : c === choice ? 'miss' : 'faded';
              return (
                <button key={c} className={`act drill-opt ${c === 'fold' ? 'act-fold' : c === 'raise' || c === 'bet' ? 'act-raise' : 'act-call'} ${state}`} onClick={() => answer(c)} disabled={!!choice}>
                  {LABEL[c]}
                  {c === 'call' && <span className="num">{fmt(s.toCall)}</span>}
                </button>
              );
            })}
          </div>

          {choice && grade && (
            <motion.div className={`drill-result ${grade}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
              <div className="quiz-verdict">
                {grade === 'best' ? <Check size={18} /> : grade === 'ok' ? <Minus size={18} /> : <XIcon size={18} />}
                {grade === 'best' ? 'Best decision' : grade === 'ok' ? `Acceptable — best is ${LABEL[s.best]}` : `Not the best — ${LABEL[s.best]} is better`}
              </div>
              {s.toCall > 0 && (s.best === 'call' || s.best === 'fold') && (
                <div className="odds-line num">
                  Pot odds: call {fmt(s.toCall)} to win {fmt(s.pot + s.toCall)} → you need {Math.round(need * 100)}% equity
                </div>
              )}
              <p>{s.explanation}</p>
              <button className="btn btn-gold btn-block" onClick={next}>
                {idx + 1 < list.length ? 'Next scenario' : 'Finish level'}
              </button>
            </motion.div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
