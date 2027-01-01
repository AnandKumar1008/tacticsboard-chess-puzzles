import React from 'react';
import {
  Clock,
  Flame,
  Play,
  Target,
  Timer,
  TrendingUp,
  Trophy,
  Zap
} from 'lucide-react';
import { TIMED_MODES, getModeMeta } from '../utils/timedStats';

function formatRelative(iso) {
  if (!iso) return '';
  const diffSec = Math.max(
    0,
    Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  );
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export default function GameHubPage({
  userRating,
  timedStats,
  onStartTimedMode
}) {
  const formats = timedStats?.formats || {};
  const recentRuns = timedStats?.recentRuns || [];

  return (
    <div className="page-section">
      <section className="page-hero">
        <div>
          <span className="hero-eyebrow">TIMED TACTICS ARENA · /GAME</span>
          <h2>Choose Your Format</h2>
          <p className="page-hero-sub">
            Clock starts on your first move. Every solve adds <strong>+5s</strong>,
            every miss deducts <strong>-2s</strong>. Puzzles ramp up non-decreasingly
            from basic Elo to <strong>{userRating}</strong>, then stay in{' '}
            <strong>
              {Math.max(400, userRating - 100)}–{userRating + 150} Elo
            </strong>
            .
          </p>
        </div>
      </section>

      <section className="format-cards-grid">
        {TIMED_MODES.map((mode) => {
          const st = formats[mode.secs] || {};
          return (
            <div key={mode.secs} className="card format-card">
              <div className="format-card-top">
                <div className="format-title-group">
                  <span
                    className="format-time-badge"
                    style={{
                      color: mode.accent,
                      borderColor: `${mode.accent}55`,
                      background: `${mode.accent}18`
                    }}
                  >
                    <Timer size={15} /> {mode.label}
                  </span>
                  <h3>{mode.name}</h3>
                  <p className="format-tagline">{mode.tagline}</p>
                </div>
                <span className="format-runs-pill">
                  {st.totalRuns || 0} {st.totalRuns === 1 ? 'run' : 'runs'}
                </span>
              </div>

              <div className="format-highlights">
                <div className="format-hl-box">
                  <span className="format-hl-lbl">
                    <Trophy size={12} /> All-Time Best
                  </span>
                  <span className="format-hl-val">{st.bestScore || 0}</span>
                </div>
                <div className="format-hl-box">
                  <span className="format-hl-lbl">
                    <Zap size={12} /> Today’s Best
                  </span>
                  <span className="format-hl-val today">
                    {st.todayBest || 0}
                  </span>
                </div>
              </div>

              <div className="format-mini-grid">
                <div className="format-mini-item">
                  <span>Avg Score</span>
                  <strong>{st.avgScore || 0}</strong>
                </div>
                <div className="format-mini-item">
                  <span>Peak Elo</span>
                  <strong>{st.peakElo || '—'}</strong>
                </div>
                <div className="format-mini-item">
                  <span>Best Streak</span>
                  <strong>
                    <Flame size={12} className="inline-flame" />{' '}
                    {st.bestStreak || 0}
                  </strong>
                </div>
                <div className="format-mini-item">
                  <span>Accuracy</span>
                  <strong>
                    {st.totalRuns > 0 ? `${st.avgAccuracy}%` : '—'}
                  </strong>
                </div>
              </div>

              <button
                type="button"
                className="btn-primary format-play-btn"
                onClick={() => onStartTimedMode(mode.secs)}
              >
                <Play size={16} />
                <span>
                  Play {mode.label} {mode.name}
                </span>
              </button>
            </div>
          );
        })}
      </section>

      <section className="card recent-runs-card">
        <div className="puzzle-card-head">
          <span className="card-label history-title">
            <Clock size={13} /> RECENT TIMED RUNS
          </span>
          <span className="history-count">{recentRuns.length} logged</span>
        </div>

        {recentRuns.length === 0 ? (
          <p className="moves-empty">
            No timed runs completed yet. Pick 3:00, 5:00, or 10:00 above to set
            your first high score!
          </p>
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Format</th>
                  <th>Solved</th>
                  <th>Mistakes</th>
                  <th>Accuracy</th>
                  <th>Best Streak</th>
                  <th>Peak Elo</th>
                  <th>Played</th>
                </tr>
              </thead>
              <tbody>
                {recentRuns.map((run) => {
                  const meta = getModeMeta(run.durationSeconds);
                  return (
                    <tr key={run.id}>
                      <td>
                        <span
                          className="table-mode-pill"
                          style={{
                            color: meta.accent,
                            borderColor: `${meta.accent}44`
                          }}
                        >
                          {meta.label} {meta.name}
                        </span>
                      </td>
                      <td className="num-strong">{run.solved}</td>
                      <td>{run.mistakes}</td>
                      <td>
                        <span className="acc-pill">
                          <Target size={11} /> {run.accuracy}%
                        </span>
                      </td>
                      <td>{run.bestStreak}</td>
                      <td>
                        <span className="elo-chip">
                          <TrendingUp size={11} /> {run.peakElo || '—'}
                        </span>
                      </td>
                      <td className="muted-cell">
                        {formatRelative(run.playedAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
