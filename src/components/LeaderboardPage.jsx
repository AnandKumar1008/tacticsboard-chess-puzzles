import React, { useEffect, useState } from 'react';
import {
  Flame,
  Loader2,
  Medal,
  Target,
  Timer,
  TrendingUp,
  Trophy
} from 'lucide-react';
import { fetchLeaderboard } from '../utils/api';
import { getRatingTier } from '../utils/elo';

const TABS = [
  { id: 'rated', label: 'Rated Elo' },
  { id: '180', label: '3:00 Blitz' },
  { id: '300', label: '5:00 Rapid' },
  { id: '600', label: '10:00 Marathon' }
];

export default function LeaderboardPage({ userProfile }) {
  const [activeTab, setActiveTab] = useState('rated');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState({
    rated: [],
    timed: { 180: [], 300: [], 600: [] }
  });

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchLeaderboard()
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setError('');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message || 'Could not load leaderboard right now.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const timedRows = data.timed?.[activeTab] || [];

  return (
    <div className="page-section">
      <section className="page-hero">
        <div>
          <span className="hero-eyebrow">GLOBAL RANKINGS · /LEADERBOARD</span>
          <h2>TacticsBoard Leaderboard</h2>
          <p className="page-hero-sub">
            Top registered players ranked by live Rated Elo and highest Timed
            Tactics scores across 3:00, 5:00, and 10:00 formats.
          </p>
        </div>
      </section>

      <div className="leaderboard-tabs" role="tablist">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`lb-tab ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.id === 'rated' ? <Trophy size={14} /> : <Timer size={14} />}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      <section className="card">
        {loading ? (
          <div className="lb-loading">
            <Loader2 size={22} className="spin-icon" />
            <span>Loading leaderboard...</span>
          </div>
        ) : error ? (
          <p className="moves-empty">{error}</p>
        ) : activeTab === 'rated' ? (
          data.rated.length === 0 ? (
            <p className="moves-empty">
              No registered players yet. Register an account to claim #1!
            </p>
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Player</th>
                    <th>Rating</th>
                    <th>Best Elo</th>
                    <th>Solved</th>
                    <th>Accuracy</th>
                    <th>Best Streak</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rated.map((player, idx) => {
                    const tier = getRatingTier(player.currentRating);
                    const isMe =
                      userProfile &&
                      userProfile.username === player.username;
                    return (
                      <tr
                        key={player.id}
                        className={isMe ? 'lb-row-me' : ''}
                      >
                        <td className="rank-cell">
                          {idx < 3 ? (
                            <span className={`rank-medal rank-${idx + 1}`}>
                              <Medal size={14} /> #{idx + 1}
                            </span>
                          ) : (
                            `#${idx + 1}`
                          )}
                        </td>
                        <td className="player-cell">
                          <strong>{player.username}</strong>
                          {isMe && <span className="you-tag">You</span>}
                        </td>
                        <td>
                          <span className="num-strong">
                            {player.currentRating}
                          </span>{' '}
                          <span
                            className="tier-badge tier-sm"
                            style={{
                              color: tier.color,
                              borderColor: `${tier.color}44`
                            }}
                          >
                            {tier.label}
                          </span>
                        </td>
                        <td>{player.bestRating}</td>
                        <td>{player.puzzlesSolved}</td>
                        <td>
                          <span className="acc-pill">
                            <Target size={11} /> {player.accuracy}%
                          </span>
                        </td>
                        <td>
                          <Flame size={12} className="inline-flame" />{' '}
                          {player.bestStreak}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : timedRows.length === 0 ? (
          <p className="moves-empty">
            No completed runs recorded for this format yet. Finish a run while
            signed in to take #1!
          </p>
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Player</th>
                  <th>Best Score</th>
                  <th>Accuracy</th>
                  <th>Peak Elo</th>
                  <th>Best Streak</th>
                </tr>
              </thead>
              <tbody>
                {timedRows.map((row, idx) => {
                  const isMe =
                    userProfile && userProfile.username === row.username;
                  return (
                    <tr
                      key={`${row.username}-${idx}`}
                      className={isMe ? 'lb-row-me' : ''}
                    >
                      <td className="rank-cell">
                        {idx < 3 ? (
                          <span className={`rank-medal rank-${idx + 1}`}>
                            <Medal size={14} /> #{idx + 1}
                          </span>
                        ) : (
                          `#${idx + 1}`
                        )}
                      </td>
                      <td className="player-cell">
                        <strong>{row.username}</strong>
                        {isMe && <span className="you-tag">You</span>}
                      </td>
                      <td className="num-strong">{row.solved} solved</td>
                      <td>
                        <span className="acc-pill">
                          <Target size={11} /> {row.accuracy}%
                        </span>
                      </td>
                      <td>
                        <span className="elo-chip">
                          <TrendingUp size={11} /> {row.peakElo || '—'}
                        </span>
                      </td>
                      <td>
                        <Flame size={12} className="inline-flame" />{' '}
                        {row.bestStreak}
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
