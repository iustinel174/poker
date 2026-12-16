import { Award, Lock } from 'lucide-react';
import { ScreenHeader } from './Settings';
import { useStore } from '../state/store';
import { statsStore, ACHIEVEMENTS } from '../state/stats';
import { savedQuickBalance, START_STACK } from '../game/useTable';
import { CATEGORY_NAME } from '../engine/evaluator';
import { navigate } from '../router';

const fmt = (x: number) => x.toLocaleString('en-US');

export function StatsScreen() {
  const s = useStore(statsStore);
  const balance = savedQuickBalance() ?? START_STACK;
  const winPct = s.handsPlayed ? Math.round((s.handsWon / s.handsPlayed) * 100) : 0;
  const net = s.chipsWon - s.chipsLost;
  const unlocked = ACHIEVEMENTS.filter((a) => s.achievements[a.id]).length;

  return (
    <div className="screen">
      <ScreenHeader title="Statistics" />
      <div className="scroll">
        <div className="stat-hero">
          <div className="stat-big">
            <div className="l">Balance</div>
            <div className="v num">{fmt(balance)}</div>
          </div>
          <div className="stat-big">
            <div className="l">Win rate</div>
            <div className="v num">{winPct}%</div>
          </div>
        </div>

        <div className="group-label">Quick Play record</div>
        {s.handsPlayed === 0 ? (
          <div className="group empty">
            No hands recorded yet. Statistics count Quick Play hands only.
            <div style={{ marginTop: 12 }}>
              <button className="btn btn-gold" onClick={() => navigate('play')}>
                Play a hand
              </button>
            </div>
          </div>
        ) : (
          <div className="stat-grid">
            <Cell v={fmt(s.handsPlayed)} l="Hands played" />
            <Cell v={fmt(s.handsWon)} l="Hands won" />
            <Cell v={fmt(s.handsLost)} l="Hands lost" />
            <Cell v={`+${fmt(s.chipsWon)}`} l="Chips won" cls="pos" />
            <Cell v={`−${fmt(s.chipsLost)}`} l="Chips lost" cls="neg" />
            <Cell v={`${net >= 0 ? '+' : '−'}${fmt(Math.abs(net))}`} l="Net result" cls={net >= 0 ? 'pos' : 'neg'} />
            <Cell v={fmt(s.biggestPot)} l="Biggest pot won" />
            <Cell v={fmt(s.bluffs)} l="Successful bluffs" />
            <Cell v={fmt(s.showdownsWon)} l="Showdowns won" />
            <Cell v={fmt(s.allInWins)} l="All-in wins" />
            <Cell v={fmt(s.rebuys)} l="Rebuys" />
            <Cell v={s.bestHand === null ? '—' : CATEGORY_NAME[s.bestHand]} l="Best winning hand" small />
          </div>
        )}

        {s.trainingAnswered > 0 && (
          <>
            <div className="group-label">Training</div>
            <div className="stat-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <Cell v={fmt(s.trainingAnswered)} l="Scenarios answered" />
              <Cell v={`${Math.round((s.trainingCorrect / s.trainingAnswered) * 100)}%`} l="Best-answer rate" />
            </div>
          </>
        )}

        <div className="group-label">
          Achievements · {unlocked}/{ACHIEVEMENTS.length}
        </div>
        <div className="group">
          {ACHIEVEMENTS.map((a) => {
            const at = s.achievements[a.id];
            return (
              <div key={a.id} className={`row ach ${at ? 'on' : ''}`}>
                <span className="ach-icon">{at ? <Award size={20} /> : <Lock size={16} />}</span>
                <div className="row-main">
                  <span className="row-title">{a.title}</span>
                  <span className="row-sub">
                    {a.description}
                    {at ? ` · ${new Date(at).toLocaleDateString()}` : ''}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {s.recent.length > 0 && (
          <>
            <div className="group-label">Recent hands</div>
            <div className="group">
              {s.recent.slice(0, 10).map((r) => (
                <div key={r.at} className="row">
                  <div className="row-main">
                    <span className="row-title" style={{ fontSize: 14 }}>
                      {r.summary}
                    </span>
                    <span className="row-sub">Hand {r.hand}</span>
                  </div>
                  <span className={`num ${r.net > 0 ? 'pos' : r.net < 0 ? 'neg' : ''}`} style={{ fontWeight: 700 }}>
                    {r.net > 0 ? '+' : r.net < 0 ? '−' : ''}
                    {fmt(Math.abs(r.net))}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Cell({ v, l, cls = '', small }: { v: string; l: string; cls?: string; small?: boolean }) {
  return (
    <div className="stat-cell">
      <span className={`v num ${cls}`} style={small ? { fontSize: 14 } : undefined}>
        {v}
      </span>
      <span className="l">{l}</span>
    </div>
  );
}
