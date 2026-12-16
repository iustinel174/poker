import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronLeft, ChevronRight, Lock, Play } from 'lucide-react';
import { ScreenHeader } from './Settings';
import { TableScreen } from './Table';
import { RankingLadder } from './Rankings';
import { PlayingCard } from '../components/PlayingCard';
import { Avatar } from '../components/Avatar';
import { ChipDisc, ChipStack } from '../components/Chips';
import { Card, cardKey, parseCards } from '../engine/cards';
import { evaluate } from '../engine/evaluator';
import { GameState } from '../engine/game';
import { navigate } from '../router';
import { useStore } from '../state/store';
import { statsStore, awardAchievements } from '../state/stats';
import { settingsStore } from '../state/settings';
import { play } from '../audio/sfx';
import { HUMAN } from '../game/useTable';

export const LESSONS = [
  { n: 1, title: 'Understanding the table', sub: 'Private cards, community cards and the goal' },
  { n: 2, title: 'Hand rankings', sub: 'The ten hands and which beats which' },
  { n: 3, title: 'The betting actions', sub: 'Fold, check, call, bet, raise, all-in' },
  { n: 4, title: 'The four betting rounds', sub: 'Pre-flop, flop, turn and river' },
  { n: 5, title: 'Blinds and positions', sub: 'The button, the blinds and why position matters' },
  { n: 6, title: 'Your first practice hand', sub: 'Play a real hand with a coach at your side' },
];

function markLessonDone(n: number) {
  statsStore.set((s) => {
    if (s.lessonsDone.includes(n)) return s;
    const next = { ...s, lessonsDone: [...s.lessonsDone, n].sort() };
    return awardAchievements(next).stats;
  });
}

export function TutorialMenu() {
  const stats = useStore(statsStore);
  const done = stats.lessonsDone;
  const nextLesson = LESSONS.find((l) => !done.includes(l.n))?.n ?? 1;
  return (
    <div className="screen">
      <ScreenHeader title="Tutorial" />
      <div className="scroll">
        <p className="lead">Learn Texas Hold'em from zero in six short lessons. Each takes about two minutes — the last one is a real hand with a coach.</p>
        <div className="tut-progress">
          <div className="tut-bar">
            <motion.div className="tut-fill" animate={{ width: `${(done.length / 6) * 100}%` }} />
          </div>
          <span className="num">{done.length}/6</span>
        </div>
        <div className="group">
          {LESSONS.map((l) => {
            const isDone = done.includes(l.n);
            return (
              <button
                key={l.n}
                className="row lesson-row"
                onClick={() => (l.n === 6 ? navigate('tutorial-hand') : navigate('lesson', String(l.n)))}
              >
                <span className={`lesson-n ${isDone ? 'done' : l.n === nextLesson ? 'next' : ''}`}>{isDone ? <Check size={16} /> : l.n}</span>
                <div className="row-main">
                  <span className="row-title">{l.title}</span>
                  <span className="row-sub">{l.sub}</span>
                </div>
                {l.n === 6 ? <Play size={16} color="var(--gold-2)" /> : <ChevronRight size={18} color="var(--muted)" />}
              </button>
            );
          })}
        </div>
        <button className="btn btn-gold btn-block" style={{ marginTop: 18 }} onClick={() => (nextLesson === 6 ? navigate('tutorial-hand') : navigate('lesson', String(nextLesson)))}>
          {done.length === 0 ? 'Start lesson 1' : done.length === 6 ? 'Review lesson 1' : `Continue with lesson ${nextLesson}`}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Lesson building blocks
// ---------------------------------------------------------------------------

interface Quiz {
  question: string;
  options: string[];
  answer: number;
  explain: string;
}
interface Step {
  title: string;
  body: React.ReactNode;
  visual?: React.ReactNode;
  quiz?: Quiz;
}

const cards = (s: string) => parseCards(s);

function Row({ list, w = 44, hl, faceDown }: { list: Card[]; w?: number; hl?: Set<string>; faceDown?: boolean }) {
  return (
    <div className="viz-row">
      {list.map((c, i) => (
        <PlayingCard key={cardKey(c) + i} card={c} faceDown={faceDown} width={w} delay={i * 0.06} highlight={hl?.has(cardKey(c))} dim={hl ? !hl.has(cardKey(c)) : false} />
      ))}
    </div>
  );
}

function PeekCards() {
  const [up, setUp] = useState(false);
  const hole = cards('Ah Kh');
  return (
    <div className="viz">
      <button className="peek" onClick={() => { setUp(!up); play('flip'); }} aria-label="Reveal your cards">
        <div className="viz-row">
          {hole.map((c, i) => (
            <PlayingCard key={`${i}${up}`} card={up ? c : null} faceDown={!up} width={70} flipIn={up} animate />
          ))}
        </div>
        <span className="viz-cap">{up ? 'Ace-King suited — only you can see these' : 'Tap to look at your cards'}</span>
      </button>
    </div>
  );
}

function MiniTable({ dealer, labels = true }: { dealer: number; labels?: boolean }) {
  // Seats clockwise: 0 bottom (you), 1 left, 2 top, 3 right
  const pos = [
    [50, 88],
    [12, 50],
    [50, 12],
    [88, 50],
  ];
  const names = ['You', 'Marco', 'Eleanor', 'Jax'];
  const kinds = ['you', 'shark', 'professor', 'wildcard'] as const;
  const sb = (dealer + 1) % 4;
  const bb = (dealer + 2) % 4;
  const first = (dealer + 3) % 4;
  return (
    <div className="mini-table">
      <div className="mini-table-felt" />
      {pos.map(([x, y], i) => (
        <div key={i} className="mini-seat" style={{ left: `${x}%`, top: `${y}%` }}>
          <Avatar kind={kinds[i]} size={36} />
          <span className="mini-name">{names[i]}</span>
          {labels && (
            <span className="mini-tags">
              {i === dealer && <b className="t-d">D</b>}
              {i === sb && <b className="t-sb">SB 5</b>}
              {i === bb && <b className="t-bb">BB 10</b>}
              {i === first && <b className="t-first">acts first</b>}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

function RotatingTable() {
  const [d, setD] = useState(0);
  return (
    <div className="viz">
      <MiniTable dealer={d} />
      <button className="btn btn-outline" onClick={() => { setD((x) => (x + 1) % 4); play('chip'); }}>
        Next hand — move the button
      </button>
    </div>
  );
}

const ROUNDS = [
  { name: 'Pre-flop', n: 0, text: 'Everyone has two private cards. The first betting round starts left of the big blind.' },
  { name: 'The Flop', n: 3, text: 'Three community cards are dealt at once. Second betting round, starting left of the button.' },
  { name: 'The Turn', n: 4, text: 'A fourth community card. Third betting round.' },
  { name: 'The River', n: 5, text: 'The fifth and final card. Last betting round.' },
  { name: 'Showdown', n: 5, text: 'Players still in show their cards. The best five-card hand wins the pot.' },
];

function RoundsDemo() {
  const [r, setR] = useState(0);
  const board = cards('Qs 9h 4d Qc 2s');
  const hole = cards('Qh Jh');
  const round = ROUNDS[r];
  const best = r === 4 ? new Set(evaluate([...hole, ...board]).cards.map(cardKey)) : undefined;
  return (
    <div className="viz">
      <div className="rounds-steps">
        {ROUNDS.map((x, i) => (
          <span key={x.name} className={`rstep ${i === r ? 'on' : i < r ? 'past' : ''}`}>
            {x.name.replace('The ', '')}
          </span>
        ))}
      </div>
      <div className="viz-row">
        {[0, 1, 2, 3, 4].map((k) =>
          k < round.n ? (
            <PlayingCard key={k} card={board[k]} width={46} flipIn delay={k < 3 && r === 1 ? k * 0.12 : 0} highlight={best?.has(cardKey(board[k]))} dim={best ? !best.has(cardKey(board[k])) : false} />
          ) : (
            <div key={k} className="card-slot" style={{ ['--w' as string]: '46px' }} />
          ),
        )}
      </div>
      <div className="viz-row" style={{ marginTop: 8 }}>
        {hole.map((c, i) => (
          <PlayingCard key={i} card={c} width={50} animate={false} highlight={best?.has(cardKey(c))} dim={best ? !best.has(cardKey(c)) : false} />
        ))}
      </div>
      <p className="viz-cap" style={{ minHeight: 40 }}>
        <strong>{round.name}.</strong> {round.text}
        {r === 4 && ' You win with three Queens!'}
      </p>
      <button
        className="btn btn-outline"
        onClick={() => {
          setR((x) => (x + 1) % ROUNDS.length);
          play(r === 4 ? 'deal' : 'flip');
        }}
      >
        {r === 4 ? 'Start over' : `Deal ${ROUNDS[r + 1].name.toLowerCase()}`}
      </button>
    </div>
  );
}

function Compare({ a, b, labelA, labelB }: { a: string; b: string; labelA: string; labelB: string }) {
  return (
    <div className="viz compare">
      <div>
        <span className="eyebrow">{labelA}</span>
        <Row list={cards(a)} w={38} />
      </div>
      <div className="vs">vs</div>
      <div>
        <span className="eyebrow">{labelB}</span>
        <Row list={cards(b)} w={38} />
      </div>
    </div>
  );
}

function ActionCard({ name, chip, children }: { name: string; chip?: number; children: React.ReactNode }) {
  return (
    <div className="viz action-viz">
      <div className={`act ${name === 'Fold' ? 'act-fold' : name === 'Check' || name === 'Call' ? 'act-call' : 'act-raise'} act-demo`}>
        {name}
        {chip ? <span className="num">{chip}</span> : null}
      </div>
      <div className="action-example">{children}</div>
    </div>
  );
}

function lessonSteps(n: number): Step[] {
  switch (n) {
    case 1: {
      const hole = cards('Kh Kc');
      const board = cards('Kd 7s 7c 2h 9d');
      const best = new Set(evaluate([...hole, ...board]).cards.map(cardKey));
      return [
        {
          title: 'Welcome to the table',
          body: 'You play against three opponents. Every hand, players bet chips into the pot in the middle. Your goal: win the pot.',
          visual: <MiniTable dealer={3} labels={false} />,
        },
        { title: 'Your two private cards', body: 'Each player is dealt two cards face down — your hole cards. Nobody else can see them.', visual: <PeekCards /> },
        {
          title: 'The community cards',
          body: 'Up to five cards are dealt face up in the middle of the table. They are shared: every player can use them.',
          visual: <Row list={board} w={50} />,
        },
        {
          title: 'Your best five cards',
          body: 'Your hand is the best five-card combination from your two cards plus the five on the board. Here, Kings with Sevens make a Full House.',
          visual: (
            <div className="viz">
              <Row list={board} w={44} hl={best} />
              <div style={{ height: 8 }} />
              <Row list={hole} w={52} hl={best} />
              <span className="viz-cap">Highlighted: the five cards that count.</span>
            </div>
          ),
        },
        {
          title: 'Quick check',
          body: '',
          quiz: {
            question: 'How many cards make up your final poker hand?',
            options: ['2 cards', '5 cards', '7 cards'],
            answer: 1,
            explain: 'Always five. You choose the best five out of seven (your two + five community cards). You may use both, one, or none of your own cards.',
          },
        },
        {
          title: 'Two ways to win',
          body: 'Win at the showdown with the best hand — or bet so that everyone else folds (gives up) before the end. Then you win without even showing your cards.',
          visual: (
            <div className="viz">
              <div className="viz-row" style={{ alignItems: 'center', gap: 10 }}>
                <ChipStack amount={340} />
                <span className="viz-cap" style={{ margin: 0 }}>→ the winner takes the pot</span>
              </div>
            </div>
          ),
        },
      ];
    }
    case 2:
      return [
        {
          title: 'Ten hands, one ladder',
          body: 'Poker hands rank from Royal Flush (best) down to High Card (worst). A higher hand always beats a lower one, regardless of the card values.',
          visual: (
            <div className="viz">
              <RankingLadder width={24} compact />
            </div>
          ),
        },
        {
          title: 'Which is stronger?',
          body: '',
          visual: <Compare a="Kd Td 8d 5d 2d" b="9c 8d 7h 6s 5c" labelA="Hand A" labelB="Hand B" />,
          quiz: {
            question: 'A Flush (A) or a Straight (B)?',
            options: ['Flush wins', 'Straight wins', 'They tie'],
            answer: 0,
            explain: 'A Flush beats a Straight. Five of one suit is rarer than five in a row.',
          },
        },
        {
          title: 'Which is stronger?',
          body: '',
          visual: <Compare a="Jh Jc Jd 4s 4h" b="Ah Qh 9h 6h 3h" labelA="Hand A" labelB="Hand B" />,
          quiz: {
            question: 'A Full House (A) or an Ace-high Flush (B)?',
            options: ['Full House wins', 'Flush wins'],
            answer: 0,
            explain: 'Full House ranks above Flush — even a small full house beats the best flush.',
          },
        },
        {
          title: 'Which is stronger?',
          body: '',
          visual: <Compare a="As Ad Kc Kh 2s" b="5s 5h 5d 9c 2h" labelA="Hand A" labelB="Hand B" />,
          quiz: {
            question: 'Two Pair Aces & Kings (A) or Three Fives (B)?',
            options: ['Two Pair wins', 'Three of a Kind wins'],
            answer: 1,
            explain: 'Three of a Kind beats Two Pair, even when the two pair are Aces and Kings.',
          },
        },
        {
          title: 'Same hand? Kickers decide',
          body: 'When two players have the same combination, the remaining cards — kickers — break the tie, highest first. If all five cards match in rank, the pot is split.',
          visual: <Compare a="As Ad Kc 9s 4h" b="Ah Ac Qd 9h 4c" labelA="Pair of Aces, K kicker" labelB="Pair of Aces, Q kicker" />,
        },
        {
          title: 'Quick check',
          body: '',
          visual: <Row list={cards('5s 4d 3h 2c Ah')} w={46} />,
          quiz: {
            question: 'Is A-2-3-4-5 a straight?',
            options: ['Yes — the Ace can be low', 'No — the Ace is always high'],
            answer: 0,
            explain: 'Yes. The Ace counts low in A-2-3-4-5 (the "wheel", the lowest straight) and high in 10-J-Q-K-A. It cannot wrap around, so Q-K-A-2-3 is not a straight.',
          },
        },
      ];
    case 3:
      return [
        {
          title: 'Fold',
          body: 'Give up your cards. You lose any chips you already put in, but nothing more.',
          visual: <ActionCard name="Fold">You hold 7-2 and an opponent bets big. Folding is the smart move.</ActionCard>,
        },
        {
          title: 'Check',
          body: 'Pass without betting. Only possible when nobody has bet yet in the current round.',
          visual: <ActionCard name="Check">Nobody has bet on the flop. You check and the action moves on — it costs nothing.</ActionCard>,
        },
        {
          title: 'Call',
          body: 'Match the current bet to stay in the hand.',
          visual: <ActionCard name="Call" chip={20}>Marco bets 20. You call by putting in 20 as well.</ActionCard>,
        },
        {
          title: 'Bet',
          body: 'Be the first to put chips in during a betting round. Others must call, raise or fold.',
          visual: <ActionCard name="Bet" chip={40}>You flop top pair and bet 40 to make weaker hands pay.</ActionCard>,
        },
        {
          title: 'Raise',
          body: 'Increase a bet someone already made. A raise must be at least as big as the previous bet or raise.',
          visual: <ActionCard name="Raise" chip={60}>Marco bets 20. You raise to 60: 20 to call plus 40 more.</ActionCard>,
        },
        {
          title: 'All-in',
          body: 'Bet every chip you have. You can never be forced out of a hand: if others bet more than you have, the extra goes into a side pot you cannot win.',
          visual: <ActionCard name="All-in" chip={1000}>Only go all-in when you are confident — or when your stack is very short.</ActionCard>,
        },
        {
          title: 'Quick check',
          body: '',
          quiz: {
            question: 'Nobody has bet yet on the turn. What can you do?',
            options: ['Check or bet', 'Call or raise', 'Only fold'],
            answer: 0,
            explain: 'With no bet in front of you, you can check (free) or bet. Calling and raising only exist once someone has bet.',
          },
        },
        {
          title: 'Quick check',
          body: '',
          quiz: {
            question: 'Jax bets 30. You call. How many chips do you put in?',
            options: ['0', '30', '60'],
            answer: 1,
            explain: 'Calling means matching the bet: 30 chips.',
          },
        },
      ];
    case 4:
      return [
        {
          title: 'Four betting rounds',
          body: 'Cards are revealed in stages, with a round of betting after each. Tap the button to deal the next stage.',
          visual: <RoundsDemo />,
        },
        {
          title: 'When a round ends',
          body: 'A betting round ends when every player still in the hand has put in the same amount (or is all-in). If everyone but one player folds, that player wins immediately.',
        },
        {
          title: 'Quick check',
          body: '',
          quiz: {
            question: 'How many community cards are dealt on the flop?',
            options: ['1', '3', '5'],
            answer: 1,
            explain: 'The flop is three cards at once. The turn and the river add one card each, for five in total.',
          },
        },
      ];
    case 5:
      return [
        {
          title: 'The dealer button',
          body: 'The "D" button marks the dealer position. It moves one seat clockwise after every hand, so everyone takes turns.',
          visual: <RotatingTable />,
        },
        {
          title: 'The blinds',
          body: 'The two players left of the button must bet before seeing cards: the small blind (5) and the big blind (10). Blinds make sure there is always something to win.',
          visual: (
            <div className="viz">
              <div className="viz-row" style={{ gap: 18 }}>
                <span className="blind-chip"><ChipDisc color="white" size={26} /> Small blind 5</span>
                <span className="blind-chip"><ChipDisc color="red" size={26} /> Big blind 10</span>
              </div>
            </div>
          ),
        },
        {
          title: 'Order of action',
          body: 'Before the flop, the player left of the big blind acts first. After the flop, the first player still in left of the button acts first — and the button acts last.',
          visual: <MiniTable dealer={0} />,
        },
        {
          title: 'Why position matters',
          body: 'Acting last is a big advantage: you see what everyone else does before you decide. Play more hands on the button and fewer when you act first.',
        },
        {
          title: 'Quick check',
          body: '',
          quiz: {
            question: 'Who acts last after the flop?',
            options: ['The player on the button', 'The big blind', 'The small blind'],
            answer: 0,
            explain: 'The button acts last on the flop, turn and river — the best position at the table.',
          },
        },
      ];
    default:
      return [];
  }
}

export function LessonScreen({ lesson }: { lesson: number }) {
  const steps = useMemo(() => lessonSteps(lesson), [lesson]);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const settings = useStore(settingsStore);
  const step = steps[i];
  const meta = LESSONS[lesson - 1];
  if (!step || !meta) {
    navigate('tutorial', undefined, true);
    return null;
  }
  const last = i === steps.length - 1;
  const blocked = !!step.quiz && picked === null;

  const go = (d: number) => {
    setPicked(null);
    setI((x) => Math.max(0, Math.min(steps.length - 1, x + d)));
    play('tap');
  };
  const finish = () => {
    markLessonDone(lesson);
    play('achievement');
    navigate(lesson === 5 ? 'tutorial-hand' : 'lesson', lesson === 5 ? undefined : String(lesson + 1));
  };

  return (
    <div className={`screen ${settings.fourColor ? 'four-color' : ''}`}>
      <div className="topbar">
        <button className="icon-btn" onClick={() => navigate('tutorial')} aria-label="Back to lessons">
          <ChevronLeft size={22} />
        </button>
        <h1>
          <span className="eyebrow" style={{ display: 'block' }}>
            Lesson {lesson}
          </span>
          <span style={{ fontSize: 17 }}>{meta.title}</span>
        </h1>
        <span className="icon-btn spacer" />
      </div>
      <div className="step-dots">
        {steps.map((_, k) => (
          <span key={k} className={k === i ? 'on' : k < i ? 'past' : ''} />
        ))}
      </div>
      <div className="scroll lesson">
        <AnimatePresence mode="wait">
          <motion.div key={i} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.2 }}>
            <h2 className="lesson-title">{step.title}</h2>
            {step.body && <p className="lesson-body">{step.body}</p>}
            {step.visual}
            {step.quiz && (
              <div className="quiz-box">
                <div className="quiz-q">{step.quiz.question}</div>
                {step.quiz.options.map((o, k) => {
                  const state = picked === null ? '' : k === step.quiz!.answer ? 'right' : k === picked ? 'wrong' : 'faded';
                  return (
                    <button
                      key={k}
                      className={`quiz-opt ${state}`}
                      disabled={picked !== null}
                      onClick={() => {
                        setPicked(k);
                        play(k === step.quiz!.answer ? 'win' : 'lose');
                      }}
                    >
                      {o}
                      {state === 'right' && <Check size={18} />}
                    </button>
                  );
                })}
                {picked !== null && (
                  <motion.p className={`quiz-explain ${picked === step.quiz.answer ? 'ok' : 'bad'}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                    {picked === step.quiz.answer ? 'Correct! ' : 'Not quite. '}
                    {step.quiz.explain}
                  </motion.p>
                )}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="lesson-nav">
        <button className="btn btn-ghost" onClick={() => go(-1)} disabled={i === 0}>
          Back
        </button>
        {last ? (
          <button className="btn btn-gold" style={{ flex: 1 }} onClick={finish} disabled={blocked}>
            {blocked ? <Lock size={16} /> : null} Complete lesson
          </button>
        ) : (
          <button className="btn btn-gold" style={{ flex: 1 }} onClick={() => go(1)} disabled={blocked}>
            {blocked ? 'Answer to continue' : 'Next'}
          </button>
        )}
      </div>
    </div>
  );
}

/** Lesson 6: a real hand against beginner bots with step-by-step narration. */
export function TutorialHand() {
  const narration = (g: GameState): string | null => {
    const me = g.players[HUMAN];
    if (g.phase === 'complete') {
      return g.result?.showdown
        ? 'Showdown! The best five-card hand wins. The glowing cards show the winning combination.'
        : 'Everyone but one player folded, so that player wins the pot without showing cards.';
    }
    if (me.folded) return 'You folded. Watch how the rest of the hand plays out.';
    const yourTurn = g.toAct === HUMAN;
    switch (g.street) {
      case 'preflop':
        return yourTurn
          ? 'Pre-flop: you have your two private cards. Read the coach note below, then choose an action.'
          : 'The blinds are posted and cards are dealt. Players act in turn, starting left of the big blind.';
      case 'flop':
        return yourTurn ? 'The flop: three shared cards. How does your hand look now? Check the coach note.' : 'The flop: three community cards everyone can use. A new betting round begins.';
      case 'turn':
        return 'The turn: a fourth community card and another round of betting.';
      case 'river':
        return 'The river: the last card. Final chance to bet before the showdown.';
      default:
        return null;
    }
  };
  return (
    <TableScreen
      mode="tutorial"
      title="Lesson 6 · Practice hand"
      narration={narration}
      onHandComplete={() => markLessonDone(6)}
      onExit={() => navigate('tutorial')}
    />
  );
}
