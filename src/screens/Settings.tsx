import { useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { navigate } from '../router';
import { useStore } from '../state/store';
import { settingsStore, Settings, prefersReducedMotion } from '../state/settings';
import { statsStore } from '../state/stats';
import { clearSavedTables } from '../game/useTable';
import { play, haptic } from '../audio/sfx';
import { Avatar, BOTS } from '../components/Avatar';
import { PlayingCard } from '../components/PlayingCard';
import { parseCards } from '../engine/cards';

export function ScreenHeader({ title, back = 'home' as Parameters<typeof navigate>[0] }: { title: string; back?: Parameters<typeof navigate>[0] }) {
  return (
    <div className="topbar">
      <button className="icon-btn" onClick={() => navigate(back)} aria-label="Back">
        <ChevronLeft size={22} />
      </button>
      <h1>{title}</h1>
      <span className="icon-btn spacer" />
    </div>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      className={`switch ${on ? 'on' : ''}`}
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => {
        onChange(!on);
        haptic('light');
      }}
    />
  );
}

export function SettingsScreen() {
  const s = useStore(settingsStore);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => settingsStore.set((p) => ({ ...p, [k]: v }));
  const reduced = prefersReducedMotion();

  return (
    <div className="screen">
      <ScreenHeader title="Settings" />
      <div className="scroll">
        <div className="group-label">Game</div>
        <div className="group">
          <div className="row">
            <div className="row-main">
              <span className="row-title">Hints & coaching</span>
              <span className="row-sub">Optional tips during Quick Play and feedback on risky decisions.</span>
            </div>
            <Toggle label="Hints" on={s.hints} onChange={(v) => set('hints', v)} />
          </div>
          <div className="row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
            <div className="row-main">
              <span className="row-title">Bot difficulty</span>
              <span className="row-sub">
                {s.difficulty === 'beginner'
                  ? 'Bots make more mistakes, call too much and rarely bluff.'
                  : s.difficulty === 'intermediate'
                    ? 'Solid opponents that read betting and pot odds.'
                    : 'Sharper reads, more simulations, well-timed bluffs.'}
              </span>
            </div>
            <div className="segmented">
              {(['beginner', 'intermediate', 'expert'] as const).map((d) => (
                <button key={d} className={s.difficulty === d ? 'on' : ''} onClick={() => set('difficulty', d)}>
                  {d[0].toUpperCase() + d.slice(1)}
                </button>
              ))}
            </div>
          </div>
          <div className="row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
            <div className="row-main">
              <span className="row-title">Game speed</span>
              <span className="row-sub">How long bots think and how fast cards come out.</span>
            </div>
            <div className="segmented">
              {(['relaxed', 'normal', 'fast'] as const).map((d) => (
                <button key={d} className={s.speed === d ? 'on' : ''} onClick={() => set('speed', d)}>
                  {d[0].toUpperCase() + d.slice(1)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="group-label">Look & feel</div>
        <div className="group">
          <div className="row">
            <div className="row-main">
              <span className="row-title">Sound effects</span>
              <span className="row-sub">Cards, chips, checks and wins.</span>
            </div>
            <Toggle
              label="Sound"
              on={s.sound}
              onChange={(v) => {
                set('sound', v);
                if (v) setTimeout(() => play('chips'), 30);
              }}
            />
          </div>
          <div className="row">
            <div className="row-main">
              <span className="row-title">Animations</span>
              <span className="row-sub">{reduced ? 'Your device asks for reduced motion, so animations stay off.' : 'Dealing, chip movement and transitions.'}</span>
            </div>
            <Toggle label="Animations" on={s.animations} onChange={(v) => set('animations', v)} />
          </div>
          <div className="row">
            <div className="row-main">
              <span className="row-title">Haptic feedback</span>
              <span className="row-sub">Light taps on your actions, where the device supports it.</span>
            </div>
            <Toggle label="Haptics" on={s.haptics} onChange={(v) => set('haptics', v)} />
          </div>
          <div className="row">
            <div className="row-main">
              <span className="row-title">Four-colour deck</span>
              <span className="row-sub">Blue diamonds and green clubs — easier to read flushes.</span>
            </div>
            <div className={s.fourColor ? 'four-color' : ''} style={{ display: 'flex', gap: 3, marginRight: 6 }}>
              {parseCards('Ad Kc').map((c, i) => (
                <PlayingCard key={i} card={c} width={26} compact animate={false} />
              ))}
            </div>
            <Toggle label="Four-colour deck" on={s.fourColor} onChange={(v) => set('fourColor', v)} />
          </div>
        </div>

        <div className="group-label">Your opponents</div>
        <div className="group">
          {BOTS.map((b) => (
            <div className="row" key={b.id}>
              <Avatar kind={b.id} size={40} />
              <div className="row-main">
                <span className="row-title">
                  {b.name} · <span style={{ color: b.ring2 }}>{b.title}</span>
                </span>
                <span className="row-sub">{b.blurb}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="group-label">Progress</div>
        <div className="group">
          <div className="row">
            <div className="row-main">
              <span className="row-title">Reset progress</span>
              <span className="row-sub">Clears statistics, achievements, lesson progress and your saved tables. Settings are kept.</span>
            </div>
            <button
              className={`btn ${confirmReset ? 'btn-gold' : 'btn-outline'}`}
              style={{ minHeight: 40, padding: '0 14px', fontSize: 14 }}
              onClick={() => {
                if (!confirmReset) {
                  setConfirmReset(true);
                  setTimeout(() => setConfirmReset(false), 4000);
                  return;
                }
                statsStore.reset();
                clearSavedTables();
                try {
                  localStorage.removeItem('river.training.done.v1');
                } catch {
                  /* ignore */
                }
                setConfirmReset(false);
                setResetDone(true);
              }}
            >
              {confirmReset ? 'Confirm' : resetDone ? 'Done' : 'Reset'}
            </button>
          </div>
        </div>
        <p className="row-sub" style={{ textAlign: 'center', marginTop: 24 }}>
          RIVER uses virtual chips only. There is no real money, no deposits and no withdrawals. Everything is stored on this device.
        </p>
      </div>
    </div>
  );
}
