import { motion } from 'framer-motion';
import { BarChart3, BookOpen, ChevronRight, Crown, FlaskConical, GraduationCap, Layers, Settings, Target } from 'lucide-react';
import { PlayingCard } from '../components/PlayingCard';
import { Avatar, BOTS } from '../components/Avatar';
import { ChipDisc } from '../components/Chips';
import { navigate } from '../router';
import { useStore } from '../state/store';
import { statsStore } from '../state/stats';
import { savedQuickBalance, START_STACK } from '../game/useTable';
import { parseCards } from '../engine/cards';

const HERO_CARDS = parseCards('As Ks Qs Js Ts');

export function Home() {
  const stats = useStore(statsStore);
  const balance = savedQuickBalance() ?? START_STACK;
  const lessons = stats.lessonsDone.length;

  return (
    <div className="screen home">
      <div className="scroll home-scroll">
        <header className="home-hero">
          <div className="home-fan" aria-hidden>
            {HERO_CARDS.map((c, i) => (
              <motion.div
                key={i}
                className="fan-card"
                initial={{ opacity: 0, y: 30, rotate: 0 }}
                animate={{ opacity: 1, y: Math.abs(i - 2) * 6, rotate: (i - 2) * 9 }}
                transition={{ delay: 0.08 * i, type: 'spring', stiffness: 160, damping: 18 }}
                style={{ zIndex: i }}
              >
                <PlayingCard card={c} width={58} animate={false} />
              </motion.div>
            ))}
          </div>
          <h1 className="logo">RIVER</h1>
          <div className="logo-sub">Texas Hold'em</div>
          <div className="balance">
            <ChipDisc color="gold" size={16} />
            <span className="num">{balance.toLocaleString('en-US')}</span>
            <span className="balance-label">virtual chips</span>
          </div>
        </header>

        <motion.button
          className="play-card"
          onClick={() => navigate('play')}
          whileTap={{ scale: 0.98 }}
          aria-label="Quick Play"
        >
          <div className="play-left">
            <span className="eyebrow">Quick Play</span>
            <span className="play-title">Play now</span>
            <span className="play-sub">You vs three AI opponents · Blinds 5/10</span>
          </div>
          <div className="play-avatars">
            {BOTS.map((b) => (
              <Avatar key={b.id} kind={b.id} size={34} />
            ))}
          </div>
        </motion.button>

        {lessons < 6 && (
          <button className="nudge" onClick={() => navigate('tutorial')}>
            <GraduationCap size={20} />
            <div>
              <strong>{lessons === 0 ? 'New to poker? Start here.' : 'Continue learning'}</strong>
              <span>{lessons === 0 ? 'Six short lessons, then a guided practice hand.' : `${lessons} of 6 lessons complete`}</span>
            </div>
            <ChevronRight size={18} />
          </button>
        )}

        <div className="tile-grid">
          <Tile icon={<BookOpen size={20} />} title="Tutorial" sub={`${lessons}/6 lessons`} onClick={() => navigate('tutorial')} />
          <Tile icon={<FlaskConical size={20} />} title="Practice" sub="No pressure, undo, win %" onClick={() => navigate('practice')} />
          <Tile icon={<Target size={20} />} title="Training" sub="Decision drills" onClick={() => navigate('training')} />
          <Tile icon={<Layers size={20} />} title="Hand Rankings" sub="Gallery & quiz" onClick={() => navigate('rankings')} />
          <Tile icon={<BarChart3 size={20} />} title="Statistics" sub={`${stats.handsPlayed} hands played`} onClick={() => navigate('stats')} />
          <Tile icon={<Settings size={20} />} title="Settings" sub="Sound, hints, bots" onClick={() => navigate('settings')} />
        </div>

        <div className="home-foot">
          <Crown size={13} /> Virtual chips only · no real money, no deposits
        </div>
      </div>
    </div>
  );
}

function Tile({ icon, title, sub, onClick }: { icon: React.ReactNode; title: string; sub: string; onClick: () => void }) {
  return (
    <motion.button className="tile" onClick={onClick} whileTap={{ scale: 0.97 }}>
      <span className="tile-icon">{icon}</span>
      <span className="tile-title">{title}</span>
      <span className="tile-sub">{sub}</span>
    </motion.button>
  );
}
