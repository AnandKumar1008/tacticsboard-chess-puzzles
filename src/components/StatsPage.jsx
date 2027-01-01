import React, { useState } from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  Flame,
  History,
  Play,
  Target,
  Timer,
  TrendingUp,
  Trophy,
  Zap
} from 'lucide-react';
import RatingChart from './RatingChart';
import { getRatingTier } from '../utils/elo';
import { TIMED_MODES } from '../utils/timedStats';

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

export default function StatsPage({
  userProfile,
  userRating,
  bestRating,
  ratingHistory,
  stats,
  analytics,
  puzzleHistory,
  timedStats,
  onNavigate,
  onStartTimedMode
}) {
  const [historyFilter, setHistoryFilter] = useState('all'); // 'all' | 'solved' | 'miss'

  const tier = getRatingTier(userRating);
  const totalAttempts = stats.solved + stats.wrongSubmissions;
  const accuracy =
    totalAttempts > 0 ? Math.round((stats.solved / totalAttempts) * 100) : 100;
  const formats = timedStats?.formats || {};

  const filteredHistory = puzzleHistory.filter((item) => {
    if (historyFilter === 'solved') return item.solved;
    if (historyFilter === 'miss') return !item.solved;
    return true;
  });

  const totalTimedRuns = TIMED_MODES.reduce(
    (sum, m) => sum + (formats[m.secs]?.totalRuns || 0),
    0
  );
  const totalTimedSolved = TIMED_MODES.reduce(
    (sum, m) => sum + (formats[m.secs]?.totalSolved || 0),
    0
  );

  return (
    <div className="page-section">
      <section className="page-hero">
        <div>
          <span className="hero-eyebrow">
            ANALYTICS &amp; PERFORMANCE · /STATS
          </span>
          <h2>
            {userProfile ? `${userProfile.username}’s Statistics` : 'Guest Statistics'}
          </h2>
          <p className="page-hero-sub">
            Complete breakdown of your rated Elo progression, weekly activity,
            and per-format Timed Tactics records.
          </p>
        </div>
        <button
          type="button"
          className="btn-primary"
          onClick={() => onNavigate('/puzzles')}
        >
          <Play size={16} />
          <span>Train Puzzles</span>
        </button>
      </section>

      <section className="kpi-row">
        <div className="card kpi-card">
          <span className="card-label">
            <TrendingUp size={12} /> CURRENT RATING
          </span>
          <div className="kpi-val-row">
            <span className="kpi-val">{userRating}</span>
            <span
              className="tier-badge"
              style={{ color: tier.color, borderColor: `${tier.color}44` }}
            >
              {tier.label}
            </span>
          </div>
          <span className="kpi-sub">All-time best: {bestRating}</span>
        </div>

        <div className="card kpi-card">
          <span className="card-label">
            <Target size={12} /> RATED ACCURACY
          </span>
          <span className="kpi-val">{accuracy}%</span>
          <span className="kpi-sub">
            {stats.solved} solved · {stats.wrongSubmissions} misses
          </span>
        </div>

        <div className="card kpi-card">
          <span className="card-label">
            <Calendar size={12} /> 7-DAY IMPROVEMENT
          </span>
          <span
            className={`kpi-val ${
              analytics.weeklyImprovement > 0
                ? 'pos'
                : analytics.weeklyImprovement < 0
                ? 'neg'
                : ''
            }`}
          >
            {analytics.weeklyImprovement > 0
              ? `+${analytics.weeklyImprovement}`
              : analytics.weeklyImprovement}
          </span>
          <span className="kpi-sub">
            {analytics.weeklyPuzzlesSolved} solved (7d) ·{' '}
            {analytics.monthlyPuzzlesSolved} (30d)
          </span>
        </div>

        <div className="card kpi-card">
          <span className="card-label">
            <Flame size={12} /> BEST STREAK &amp; TIMED
          </span>
          <span className="kpi-val">{stats.bestStreak}</span>
          <span className="kpi-sub">
            {totalTimedRuns} timed runs · {totalTimedSolved} timed solves
          </span>
        </div>
      </section>

      <section className="card chart-section-card">
        <div className="puzzle-card-head">
          <span className="card-label history-title">
            <BarChart3 size={13} /> RATED ELO PROGRESSION
          </span>
          <span className="history-count">
            Last {ratingHistory.length} rating checkpoints
          </span>
        </div>
        <RatingChart history={ratingHistory} />
      </section>

      <section className="card">
        <div className="puzzle-card-head">
          <span className="card-label history-title">
            <Timer size={13} /> TIMED TACTICS FORMAT STATISTICS
          </span>
          <span className="history-count">3:00 · 5:00 · 10:00</span>
        </div>

        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Format</th>
                <th>All-Time Best</th>
                <th>Today’s Best</th>
                <th>Avg Score</th>
                <th>Peak Elo</th>
                <th>Best Streak</th>
                <th>Avg Accuracy</th>
                <th>Runs</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {TIMED_MODES.map((mode) => {
                const st = formats[mode.secs] || {};
                return (
                  <tr key={mode.secs}>
                    <td>
                      <span
                        className="table-mode-pill"
                        style={{
                          color: mode.accent,
                          borderColor: `${mode.accent}44`
                        }}
                      >
                        {mode.label} {mode.name}
                      </span>
                    </td>
                    <td className="num-strong">
                      <Trophy size={12} className="inline-trophy" />{' '}
                      {st.bestScore || 0}
                    </td>
                    <td className="num-today">
                      <Zap size={12} className="inline-zap" />{' '}
                      {st.todayBest || 0}
                    </td>
                    <td>{st.avgScore || 0}</td>
                    <td>{st.peakElo || '—'}</td>
                    <td>{st.bestStreak || 0}</td>
                    <td>{st.totalRuns > 0 ? `${st.avgAccuracy}%` : '—'}</td>
                    <td>{st.totalRuns || 0}</td>
                    <td>
                      <button
                        type="button"
                        className="btn-ghost btn-compact"
                        onClick={() => onStartTimedMode(mode.secs)}
                      >
                        Play
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div className="puzzle-card-head">
          <span className="card-label history-title">
            <History size={13} /> RATED PUZZLE ATTEMPT HISTORY
          </span>
          <div className="filter-pills">
            {[
              { id: 'all', label: `All (${puzzleHistory.length})` },
              {
                id: 'solved',
                label: `Solved (${puzzleHistory.filter((i) => i.solved).length})`
              },
              {
                id: 'miss',
                label: `Misses (${puzzleHistory.filter((i) => !i.solved).length})`
              }
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`filter-pill ${historyFilter === f.id ? 'active' : ''}`}
                onClick={() => setHistoryFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <p className="moves-empty">
            No attempts match this filter yet. Head to Puzzles to start solving!
          </p>
        ) : (
          <div className="history-list">
            {filteredHistory.map((item) => (
              <div key={item.id} className="history-row">
                <div className="history-row-left">
                  <Award size={14} className="muted-icon" />
                  <span className="history-pid">#{item.puzzleId}</span>
                  <span className="history-pelo">Elo {item.puzzleRating}</span>
                  <span
                    className={`history-badge ${item.solved ? 'ok' : 'miss'}`}
                  >
                    {item.solved ? 'Solved' : 'Miss'}
                  </span>
                </div>
                <div className="history-row-right">
                  <span
                    className={`history-delta ${
                      item.ratingDelta >= 0 ? 'pos' : 'neg'
                    }`}
                  >
                    {item.ratingDelta >= 0
                      ? `+${item.ratingDelta}`
                      : item.ratingDelta}
                  </span>
                  <span className="history-time">
                    {formatRelative(item.attemptedAt)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
