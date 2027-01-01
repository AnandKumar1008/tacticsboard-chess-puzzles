import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Clock,
  Eye,
  Flame,
  Globe,
  Lightbulb,
  Loader2,
  LogIn,
  LogOut,
  Palette,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Timer,
  Trophy,
  User,
  UserPlus,
  Volume2,
  VolumeX,
  Zap
} from 'lucide-react';
import ChessBoard from './ChessBoard';
import { fetchTimedPuzzleBatch } from '../utils/api';
import {
  playCaptureSound,
  playMoveSound,
  playNextPuzzleSound
} from '../utils/sounds';

const BOARD_THEMES = [
  { id: 'green', label: 'Tournament' },
  { id: 'wood', label: 'Walnut' },
  { id: 'slate', label: 'Slate' }
];

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default function TimedTacticsPage({
  userProfile,
  userRating,
  durationSeconds,
  formatStat = null,
  onRunComplete,
  initialRamp = [],
  initialSteady = [],
  boardTheme,
  setBoardTheme,
  soundEnabled,
  setSoundEnabled,
  onBackToHome,
  onLogout,
  onOpenAuth
}) {
  const [timeLeft, setTimeLeft] = useState(durationSeconds);
  const [clockStarted, setClockStarted] = useState(false);
  const [timeDeltaChip, setTimeDeltaChip] = useState(null); // { id, delta: +5 | -2 }
  const [gameOver, setGameOver] = useState(false);

  const [phase, setPhase] = useState(() =>
    initialRamp.length > 0 ? 'ramp' : 'steady'
  );
  const [loadingPuzzle, setLoadingPuzzle] = useState(false);
  const [currentPuzzle, setCurrentPuzzle] = useState(null);

  const [fen, setFen] = useState(
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  );
  const [stepIndex, setStepIndex] = useState(0);
  const [moveHistorySan, setMoveHistorySan] = useState([]);
  const [lastMove, setLastMove] = useState(null);
  const [orientation, setOrientation] = useState('w');

  // 'playing' | 'thinking' | 'solved'
  const [status, setStatus] = useState('playing');
  const [feedback, setFeedback] = useState({
    type: 'neutral',
    text: 'Solve fast! +5s per solve, -2s per miss.'
  });
  const [hintLevel, setHintLevel] = useState(0);
  const [wrongSquare, setWrongSquare] = useState(null);

  const [runStats, setRunStats] = useState({
    solved: 0,
    mistakes: 0,
    streak: 0,
    bestStreak: 0,
    peakElo: 0
  });
  const [sessionLog, setSessionLog] = useState([]);
  const [reviewEntry, setReviewEntry] = useState(null);

  // Pre-fetched queues (refs for 0ms synchronous pops)
  const rampQueueRef = useRef([...initialRamp]);
  const steadyQueueRef = useRef([...initialSteady]);
  const seenRunIdsRef = useRef(new Set());
  const lastRampEloRef = useRef(0);
  const prefetchingSteadyRef = useRef(false);
  const timersRef = useRef([]);
  const sessionStripRef = useRef(null);
  const reportedRunRef = useRef(false);

  const steadyMin = Math.max(400, userRating - 100);
  const steadyMax = userRating + 150;

  function clearTimers() {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  }

  function playPieceSound(moveObj) {
    if (moveObj?.captured) {
      playCaptureSound(soundEnabled);
    } else {
      playMoveSound(soundEnabled);
    }
  }

  function flashTimeDelta(delta) {
    setTimeDeltaChip({ id: Date.now() + Math.random(), delta });
  }

  async function refillSteadyQueueInBackground() {
    if (prefetchingSteadyRef.current) return;
    if (steadyQueueRef.current.length >= 6) return;

    prefetchingSteadyRef.current = true;
    try {
      const excludeIds = Array.from(
        new Set([
          ...seenRunIdsRef.current,
          ...rampQueueRef.current.map((p) => p.id),
          ...steadyQueueRef.current.map((p) => p.id)
        ])
      );
      const data = await fetchTimedPuzzleBatch({
        phase: 'steady',
        count: 10,
        excludeIds,
        rating: userRating
      });
      const existing = new Set(steadyQueueRef.current.map((p) => p.id));
      for (const p of data.steadyPuzzles || []) {
        if (!existing.has(p.id) && !seenRunIdsRef.current.has(p.id)) {
          steadyQueueRef.current.push(p);
          existing.add(p.id);
        }
      }
    } catch {
      // Silent background refill failure
    } finally {
      prefetchingSteadyRef.current = false;
    }
  }

  function activatePuzzle(puzzle, { playChime = false } = {}) {
    clearTimers();
    const initialChess = new Chess(puzzle.fen);
    setCurrentPuzzle(puzzle);
    seenRunIdsRef.current.add(puzzle.id);
    setFen(puzzle.fen);
    setStepIndex(0);
    setMoveHistorySan([]);
    setLastMove(puzzle.lastMove || null);
    setOrientation(initialChess.turn());
    setStatus('playing');
    setHintLevel(0);
    setWrongSquare(null);
    setFeedback({
      type: 'neutral',
      text: `${initialChess.turn() === 'w' ? 'White' : 'Black'} to move`
    });
    if (playChime) {
      playNextPuzzleSound(soundEnabled);
    }
  }

  async function advanceToNextTimedPuzzle({ playChime = true } = {}) {
    // Phase 1: Non-decreasing ramp-up from basic Elo up to userRating
    while (rampQueueRef.current.length > 0) {
      const candidate = rampQueueRef.current.shift();
      if (
        !seenRunIdsRef.current.has(candidate.id) &&
        candidate.rating >= lastRampEloRef.current
      ) {
        lastRampEloRef.current = candidate.rating;
        if (candidate.rating >= userRating) {
          setPhase('steady');
        } else {
          setPhase('ramp');
        }
        activatePuzzle(candidate, { playChime });
        refillSteadyQueueInBackground();
        return;
      }
    }

    // Phase 2: Steady zone strictly within [userRating - 100, userRating + 150]
    setPhase('steady');
    while (steadyQueueRef.current.length > 0) {
      const candidate = steadyQueueRef.current.shift();
      if (
        !seenRunIdsRef.current.has(candidate.id) &&
        candidate.rating >= steadyMin &&
        candidate.rating <= steadyMax
      ) {
        activatePuzzle(candidate, { playChime });
        refillSteadyQueueInBackground();
        return;
      }
    }

    // Cold-start fallback if queue ran dry
    setLoadingPuzzle(true);
    try {
      const data = await fetchTimedPuzzleBatch({
        phase: 'steady',
        count: 10,
        excludeIds: Array.from(seenRunIdsRef.current),
        rating: userRating
      });
      const fresh = (data.steadyPuzzles || []).filter(
        (p) => !seenRunIdsRef.current.has(p.id)
      );
      if (fresh.length > 0) {
        const [first, ...rest] = fresh;
        steadyQueueRef.current.push(...rest);
        activatePuzzle(first, { playChime });
      }
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not load next timed puzzle.'
      });
    } finally {
      setLoadingPuzzle(false);
    }
  }

  // Initialize first puzzle immediately on mount
  useEffect(() => {
    (async () => {
      if (rampQueueRef.current.length === 0 && steadyQueueRef.current.length === 0) {
        setLoadingPuzzle(true);
        try {
          const data = await fetchTimedPuzzleBatch({
            phase: 'init',
            count: 10,
            rating: userRating
          });
          rampQueueRef.current = [...(data.rampPuzzles || [])];
          steadyQueueRef.current = [...(data.steadyPuzzles || [])];
        } catch {
          // Handled below
        } finally {
          setLoadingPuzzle(false);
        }
      }
      await advanceToNextTimedPuzzle({ playChime: true });
    })();

    return () => {
      clearTimers();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Countdown clock (starts on first move, ticks every second while active)
  useEffect(() => {
    if (!clockStarted || gameOver || loadingPuzzle) return;

    const intervalId = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          setGameOver(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(intervalId);
  }, [clockStarted, gameOver, loadingPuzzle]);

  useEffect(() => {
    if (sessionStripRef.current) {
      sessionStripRef.current.scrollLeft = sessionStripRef.current.scrollWidth;
    }
  }, [sessionLog.length]);

  function handleInspectTimedPuzzle(entry) {
    if (!gameOver) {
      if (entry.puzzle.sourceUrl) {
        window.open(entry.puzzle.sourceUrl, '_blank', 'noopener,noreferrer');
      }
      return;
    }
    setReviewEntry(entry);
    activatePuzzle(entry.puzzle, { playChime: false });
    setFeedback({
      type: 'neutral',
      text: `Reviewing #${entry.puzzle.id} (Elo ${entry.puzzle.rating}) — try the moves!`
    });
  }

  function handleRestart(newDuration = durationSeconds) {
    clearTimers();
    seenRunIdsRef.current = new Set();
    lastRampEloRef.current = 0;
    reportedRunRef.current = false;
    setTimeLeft(newDuration);
    setClockStarted(false);
    setTimeDeltaChip(null);
    setGameOver(false);
    setSessionLog([]);
    setReviewEntry(null);
    setRunStats({ solved: 0, mistakes: 0, streak: 0, bestStreak: 0, peakElo: 0 });
    setPhase('ramp');

    (async () => {
      setLoadingPuzzle(true);
      try {
        const data = await fetchTimedPuzzleBatch({
          phase: 'init',
          count: 10,
          rating: userRating
        });
        rampQueueRef.current = [...(data.rampPuzzles || [])];
        steadyQueueRef.current = [...(data.steadyPuzzles || [])];
      } finally {
        setLoadingPuzzle(false);
      }
      await advanceToNextTimedPuzzle({ playChime: true });
    })();
  }

  const chess = useMemo(() => new Chess(fen), [fen]);
  const playerColor = useMemo(
    () => (currentPuzzle ? new Chess(currentPuzzle.fen).turn() : 'w'),
    [currentPuzzle]
  );

  const hintSquares = useMemo(() => {
    if (!currentPuzzle || hintLevel === 0 || status !== 'playing' || gameOver) {
      return [];
    }
    const expectedUci = currentPuzzle.solution[stepIndex];
    if (!expectedUci) return [];
    const from = expectedUci.slice(0, 2);
    const to = expectedUci.slice(2, 4);
    return hintLevel === 1 ? [from] : [from, to];
  }, [hintLevel, status, currentPuzzle, stepIndex, gameOver]);

  function handlePlayerMove({ from, to, promotion }) {
    if (!currentPuzzle || status !== 'playing' || loadingPuzzle || (gameOver && !reviewEntry)) return;

    const expectedUci = currentPuzzle.solution[stepIndex];
    const submittedUci = `${from}${to}${promotion || ''}`;

    const testGame = new Chess(fen);
    const moveObj = testGame.move({ from, to, promotion });
    if (!moveObj) return;

    if (!clockStarted && !reviewEntry) {
      setClockStarted(true);
    }

    playPieceSound(moveObj);

    const isExactMatch = submittedUci === expectedUci;
    const isAlternativeMate = testGame.isCheckmate();

    if (isExactMatch || isAlternativeMate) {
      setFen(testGame.fen());
      setLastMove({ from, to });
      setMoveHistorySan((prev) => [...prev, moveObj.san]);
      setHintLevel(0);
      setWrongSquare(null);

      const nextStep = stepIndex + 1;
      const isPuzzleFinished =
        isAlternativeMate || nextStep >= currentPuzzle.solution.length;

      if (isPuzzleFinished) {
        setStatus('solved');
        if (reviewEntry) {
          setFeedback({
            type: 'success',
            text: 'Review solved! Click another puzzle below or Summary.'
          });
        } else {
          // +5 seconds for every correct solve!
          setTimeLeft((prev) => prev + 5);
          flashTimeDelta(5);
          setSessionLog((prev) => [
            ...prev,
            {
              key: `${currentPuzzle.id}-${Date.now()}`,
              puzzle: currentPuzzle,
              solved: true
            }
          ]);
          setRunStats((prev) => {
            const nextStreak = prev.streak + 1;
            return {
              ...prev,
              solved: prev.solved + 1,
              streak: nextStreak,
              bestStreak: Math.max(prev.bestStreak, nextStreak),
              peakElo: Math.max(prev.peakElo, currentPuzzle.rating)
            };
          });
          setFeedback({
            type: 'success',
            text: 'Solved! +5s added — loading next puzzle...'
          });

          // Auto-advance swiftly so player keeps momentum
          const autoTimer = setTimeout(() => {
            advanceToNextTimedPuzzle({ playChime: true });
          }, 320);
          timersRef.current.push(autoTimer);
        }
      } else {
        setStepIndex(nextStep);
        setStatus('thinking');
        setFeedback({ type: 'progress', text: 'Keep going!' });

        const replyUci = currentPuzzle.solution[nextStep];
        const replyTimer = setTimeout(() => {
          const afterReply = new Chess(testGame.fen());
          const replyMove = afterReply.move({
            from: replyUci.slice(0, 2),
            to: replyUci.slice(2, 4),
            promotion: replyUci[4] || undefined
          });
          if (replyMove) {
            playPieceSound(replyMove);
            setFen(afterReply.fen());
            setLastMove({ from: replyMove.from, to: replyMove.to });
            setMoveHistorySan((prev) => [...prev, replyMove.san]);
            setStepIndex(nextStep + 1);
            setStatus('playing');
            setFeedback({ type: 'neutral', text: 'Finish the tactic!' });
          }
        }, 320);
        timersRef.current.push(replyTimer);
      }
    } else {
      setWrongSquare(to);
      if (reviewEntry) {
        setFeedback({
          type: 'error',
          text: `${moveObj.san} is incorrect (review mode). Try again!`
        });
      } else {
        // -2 seconds for every incorrect submission!
        setTimeLeft((prev) => {
          const next = Math.max(0, prev - 2);
          if (next === 0) setGameOver(true);
          return next;
        });
        flashTimeDelta(-2);
        setRunStats((prev) => ({
          ...prev,
          mistakes: prev.mistakes + 1,
          streak: 0
        }));
        setFeedback({
          type: 'error',
          text: `${moveObj.san} is incorrect (-2s). Try again!`
        });
      }

      const clearWrong = setTimeout(() => setWrongSquare(null), 550);
      timersRef.current.push(clearWrong);
    }
  }

  const totalAttempts = runStats.solved + runStats.mistakes;
  const accuracy =
    totalAttempts > 0 ? Math.round((runStats.solved / totalAttempts) * 100) : 100;

  useEffect(() => {
    if (gameOver && !reportedRunRef.current) {
      reportedRunRef.current = true;
      onRunComplete?.({
        durationSeconds,
        solved: runStats.solved,
        mistakes: runStats.mistakes,
        accuracy,
        bestStreak: runStats.bestStreak,
        peakElo: runStats.peakElo
      });
    }
  }, [gameOver, durationSeconds, runStats, accuracy, onRunComplete]);

  const modeLabel =
    durationSeconds === 180
      ? 'Blitz'
      : durationSeconds === 300
      ? 'Rapid'
      : 'Marathon';
  const bestAfterRun = Math.max(formatStat?.bestScore || 0, runStats.solved);
  const todayAfterRun = Math.max(formatStat?.todayBest || 0, runStats.solved);

  const clockStateClass =
    timeLeft <= 10 ? 'clock-critical' : timeLeft <= 30 ? 'clock-low' : '';

  return (
    <div className="puzzle-viewport">
      <header className="puzzle-topbar">
        <div className="puzzle-topbar-left">
          <button
            type="button"
            className="btn-ghost btn-compact"
            onClick={onBackToHome}
          >
            <ArrowLeft size={15} />
            <span>Dashboard</span>
          </button>

          <div className="profile-pill profile-pill-compact">
            <User size={13} />
            <span>{userProfile ? userProfile.username : 'Guest'}</span>
            <span className="profile-elo-sep">·</span>
            <span className="timed-mode-tag">
              <Timer size={12} /> {Math.round(durationSeconds / 60)}:00 {modeLabel}
            </span>
          </div>
        </div>

        <div className="puzzle-topbar-right">
          <div className="theme-switcher theme-switcher-compact" title="Board theme">
            <Palette size={14} />
            {BOARD_THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`theme-pill ${boardTheme === t.id ? 'active' : ''}`}
                onClick={() => setBoardTheme(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn-ghost btn-compact"
            onClick={() => setSoundEnabled((s) => !s)}
            title={soundEnabled ? 'Mute sounds' : 'Enable sounds'}
          >
            {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>

          <button
            type="button"
            className="btn-ghost btn-compact"
            onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
            title="Flip board"
          >
            <RefreshCw size={15} />
          </button>

          {userProfile ? (
            <button
              type="button"
              className="btn-ghost btn-compact btn-logout"
              onClick={onLogout}
              title="Sign out"
            >
              <LogOut size={15} />
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn-ghost btn-compact"
                onClick={() => onOpenAuth && onOpenAuth('login')}
              >
                <LogIn size={14} />
                <span>Login</span>
              </button>
              <button
                type="button"
                className="btn-auth-register btn-compact"
                onClick={() => onOpenAuth && onOpenAuth('register')}
              >
                <UserPlus size={14} />
                <span>Register</span>
              </button>
            </>
          )}
        </div>
      </header>

      <main className="puzzle-workspace">
        <section className="puzzle-board-stage">
          <div className="board-status-strip compact-strip">
            <div className="turn-badge">
              <span
                className={`turn-dot ${playerColor === 'w' ? 'white' : 'black'}`}
              />
              <span>{playerColor === 'w' ? 'White to move' : 'Black to move'}</span>
            </div>
            <div className="puzzle-meta-pills">
              <span className="pill-source">
                <Globe size={11} /> {currentPuzzle?.source || 'Lichess'}
              </span>
              {currentPuzzle && (
                <>
                  <span className="pill-muted">#{currentPuzzle.id}</span>
                  <span className="pill-rating">Elo {currentPuzzle.rating}</span>
                </>
              )}
            </div>
          </div>

          <div className="board-fit-box">
            <ChessBoard
              chess={chess}
              orientation={orientation}
              interactive={
                Boolean(currentPuzzle) &&
                status === 'playing' &&
                !loadingPuzzle &&
                (!gameOver || Boolean(reviewEntry))
              }
              lastMove={lastMove}
              hintSquares={hintSquares}
              wrongSquare={wrongSquare}
              boardTheme={boardTheme}
              onMove={handlePlayerMove}
            />

            {loadingPuzzle && (
              <div className="board-loading-overlay">
                <Loader2 size={26} className="spin-icon" />
                <span>Preparing timed puzzles...</span>
              </div>
            )}

            {gameOver && !reviewEntry && (
              <div className="timed-over-overlay" role="dialog" aria-label="Time is up">
                <div className="timed-over-card">
                  <div className="timed-over-icon">
                    <Trophy size={30} />
                  </div>
                  <h2>Time’s Up!</h2>
                  <p className="timed-over-sub">
                    {Math.round(durationSeconds / 60)}:00 {modeLabel} Complete · Best:{' '}
                    <strong>{bestAfterRun}</strong> · Today:{' '}
                    <strong>{todayAfterRun}</strong>
                  </p>

                  <div className="timed-summary-grid">
                    <div className="timed-sum-box">
                      <span className="timed-sum-val">{runStats.solved}</span>
                      <span className="timed-sum-lbl">Solved</span>
                    </div>
                    <div className="timed-sum-box">
                      <span className="timed-sum-val">{runStats.mistakes}</span>
                      <span className="timed-sum-lbl">Mistakes</span>
                    </div>
                    <div className="timed-sum-box">
                      <span className="timed-sum-val">{accuracy}%</span>
                      <span className="timed-sum-lbl">Accuracy</span>
                    </div>
                    <div className="timed-sum-box">
                      <span className="timed-sum-val">
                        {runStats.peakElo || '—'}
                      </span>
                      <span className="timed-sum-lbl">Peak Elo</span>
                    </div>
                  </div>

                  <div className="timed-over-actions">
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => handleRestart(durationSeconds)}
                    >
                      <RotateCcw size={15} />
                      <span>Play Again</span>
                    </button>
                    <button
                      type="button"
                      className="btn-secondary btn-span-2"
                      onClick={onBackToHome}
                    >
                      <ArrowLeft size={15} />
                      <span>Back to Dashboard</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className={`feedback-banner compact-feedback feedback-${feedback.type}`}>
            <div className="feedback-left">
              {feedback.type === 'success' && <CheckCircle2 size={16} />}
              {feedback.type === 'error' && <ShieldAlert size={16} />}
              {(feedback.type === 'neutral' || feedback.type === 'progress') && (
                <Award size={16} />
              )}
              <span>{feedback.text}</span>
            </div>

            {timeDeltaChip && (
              <span
                key={timeDeltaChip.id}
                className={`delta-chip ${timeDeltaChip.delta > 0 ? 'up' : 'down'}`}
              >
                {timeDeltaChip.delta > 0
                  ? `+${timeDeltaChip.delta}s`
                  : `${timeDeltaChip.delta}s`}
              </span>
            )}
          </div>

          <div className="session-strip" aria-label="Solved puzzles in this run">
            <span className="session-strip-label">
              Solved{sessionLog.length > 0 ? ` (${sessionLog.length})` : ''}
            </span>
            <div className="session-strip-row" ref={sessionStripRef}>
              {sessionLog.length === 0 ? (
                <span className="session-strip-empty">
                  Solved puzzles in this run will appear here
                </span>
              ) : (
                sessionLog.map((entry) => {
                  const isInspecting = reviewEntry?.key === entry.key;
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      className={`session-pill session-pill-ok ${isInspecting ? 'active' : ''}`}
                      onClick={() => handleInspectTimedPuzzle(entry)}
                      title={
                        gameOver
                          ? `#${entry.puzzle.id} · Elo ${entry.puzzle.rating} — Click to review on board`
                          : `#${entry.puzzle.id} · Elo ${entry.puzzle.rating} — Open on Lichess`
                      }
                    >
                      <span className="session-pill-mark">✓</span>
                      <span>{entry.puzzle.rating}</span>
                    </button>
                  );
                })
              )}
            </div>
            {gameOver && reviewEntry && (
              <button
                type="button"
                className="session-resume-btn"
                onClick={() => setReviewEntry(null)}
              >
                Summary
              </button>
            )}
          </div>
        </section>

        <aside className="puzzle-side-panel">
          <div className={`card compact-card clock-card ${clockStateClass}`}>
            <div className="clock-top-row">
              <span className="card-label clock-lbl">
                <Clock size={12} /> {clockStarted ? 'TIME REMAINING' : 'STARTS ON FIRST MOVE'}
              </span>
              <span className="clock-rules-pill">+5s · -2s</span>
            </div>
            <div className="clock-display-row">
              <span className="clock-digits">{formatClock(timeLeft)}</span>
              {timeDeltaChip && (
                <span
                  key={`clk-${timeDeltaChip.id}`}
                  className={`clock-delta-pop ${
                    timeDeltaChip.delta > 0 ? 'pos' : 'neg'
                  }`}
                >
                  {timeDeltaChip.delta > 0
                    ? `+${timeDeltaChip.delta}s`
                    : `${timeDeltaChip.delta}s`}
                </span>
              )}
            </div>
            <div className="timed-phase-bar">
              <Zap size={12} />
              <span>
                {phase === 'ramp'
                  ? `Ramp-Up → climbing to ${userRating} Elo`
                  : `Target Zone: ${steadyMin} – ${steadyMax} Elo`}
              </span>
            </div>
          </div>

          <div className="card compact-card puzzle-info-flex">
            <div className="timed-live-stats">
              <div className="stat-box">
                <span className="stat-val">{runStats.solved}</span>
                <span className="stat-lbl">Solved</span>
              </div>
              <div className="stat-box">
                <span className="stat-val">{runStats.mistakes}</span>
                <span className="stat-lbl">Misses</span>
              </div>
              <div className="stat-box">
                <span className="stat-val streak-val">
                  <Flame size={14} /> {runStats.streak}
                </span>
                <span className="stat-lbl">Streak</span>
              </div>
            </div>

            <div className="moves-section compact-moves" style={{ marginTop: 12 }}>
              <span className="card-label">MOVES</span>
              {moveHistorySan.length === 0 ? (
                <p className="moves-empty">Find the winning tactic quickly!</p>
              ) : (
                <div className="moves-list">
                  {moveHistorySan.map((san, idx) => (
                    <span key={`${san}-${idx}`} className="move-pill">
                      {idx + 1}. {san}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="action-buttons compact-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setHintLevel((prev) => Math.min(2, prev + 1))}
                disabled={loadingPuzzle || gameOver || status !== 'playing'}
              >
                <Lightbulb size={15} />
                <span>{hintLevel === 0 ? 'Hint' : 'Square'}</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => advanceToNextTimedPuzzle({ playChime: true })}
                disabled={loadingPuzzle || gameOver}
              >
                <Eye size={15} />
                <span>Skip</span>
              </button>
              <button
                type="button"
                className="btn-ghost-full"
                onClick={() => handleRestart(durationSeconds)}
              >
                Restart {Math.round(durationSeconds / 60)}:00 Run
              </button>
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
