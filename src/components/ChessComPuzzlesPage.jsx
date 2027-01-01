import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crown,
  ExternalLink,
  Eye,
  Flame,
  Keyboard,
  Lightbulb,
  Loader2,
  LogIn,
  LogOut,
  Palette,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
  User,
  UserPlus,
  Volume2,
  VolumeX
} from 'lucide-react';
import ChessBoard from './ChessBoard';
import PuzzleFilterBar from './PuzzleFilterBar';
import { getThemeMeta, puzzleMatchesTheme } from '../data/themes';
import { applyRatingDelta, getRatingTier } from '../utils/elo';
import {
  calibrateChessComPuzzleRating,
  fetchChessComDailyPuzzle,
  fetchChessComPuzzleBatch
} from '../utils/api';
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

const CHESSCOM_FILTERS_KEY = 'tacticsboard_chesscom_filters_v1';
const QUEUE_TARGET_SIZE = 5;
const QUEUE_REFILL_THRESHOLD = 3;

function createDefaultFilters() {
  return {
    themeEnabled: false,
    theme: 'fork',
    ratingEnabled: false,
    minRating: 900,
    maxRating: 1800
  };
}

function loadSavedFilters() {
  try {
    const raw = localStorage.getItem(CHESSCOM_FILTERS_KEY);
    if (!raw) return createDefaultFilters();
    const parsed = JSON.parse(raw);
    const defaults = createDefaultFilters();
    return {
      themeEnabled: Boolean(parsed.themeEnabled && parsed.theme),
      theme: typeof parsed.theme === 'string' && parsed.theme ? parsed.theme : defaults.theme,
      ratingEnabled: Boolean(parsed.ratingEnabled),
      minRating: Number.isFinite(Number(parsed.minRating)) ? Number(parsed.minRating) : defaults.minRating,
      maxRating: Number.isFinite(Number(parsed.maxRating)) ? Number(parsed.maxRating) : defaults.maxRating
    };
  } catch {
    return createDefaultFilters();
  }
}

export default function ChessComPuzzlesPage({
  userProfile,
  userRating,
  streak,
  boardTheme,
  setBoardTheme,
  soundEnabled,
  setSoundEnabled,
  autoNext,
  setAutoNext,
  onRecordAttempt,
  onBackToHome,
  onLogout,
  onOpenAuth
}) {
  const [filters, setFilters] = useState(() => loadSavedFilters());
  const [loadingPuzzle, setLoadingPuzzle] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);

  const [currentPuzzle, setCurrentPuzzle] = useState(null);
  const [fen, setFen] = useState(
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  );
  const [stepIndex, setStepIndex] = useState(0);
  const [moveHistorySan, setMoveHistorySan] = useState([]);
  const [fenHistory, setFenHistory] = useState([
    { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', lastMove: null }
  ]);
  const [viewPly, setViewPly] = useState(null);
  const [lastMove, setLastMove] = useState(null);
  const [orientation, setOrientation] = useState('w');

  // 'playing' | 'thinking' | 'solved' | 'revealed'
  const [status, setStatus] = useState('playing');
  const [feedback, setFeedback] = useState({
    type: 'neutral',
    text: 'Loading Chess.com tactical puzzle...'
  });
  const [lastDelta, setLastDelta] = useState(null);
  const [hintLevel, setHintLevel] = useState(0);
  const [wrongSquare, setWrongSquare] = useState(null);
  const [showHintText, setShowHintText] = useState(false);
  const [sessionLog, setSessionLog] = useState([]);
  const [reviewEntry, setReviewEntry] = useState(null);

  const queueRef = useRef([]);
  const seenRef = useRef(new Set());
  const prefetchingRef = useRef(false);
  const timersRef = useRef([]);
  const filtersRef = useRef(filters);
  const autoNextRef = useRef(autoNext);
  const activeSnapshotRef = useRef(null);
  const sessionStripRef = useRef(null);

  useEffect(() => {
    filtersRef.current = filters;
    try {
      localStorage.setItem(CHESSCOM_FILTERS_KEY, JSON.stringify(filters));
    } catch {
      // Ignore storage errors
    }
  }, [filters]);

  useEffect(() => {
    autoNextRef.current = autoNext;
  }, [autoNext]);

  useEffect(() => {
    if (sessionStripRef.current) {
      sessionStripRef.current.scrollLeft = sessionStripRef.current.scrollWidth;
    }
  }, [sessionLog.length]);

  useEffect(() => {
    loadNextChessComPuzzle({ playChime: false });
    return () => {
      timersRef.current.forEach((id) => clearTimeout(id));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  function puzzleMatchesFilters(puzzle, activeFilters = filtersRef.current) {
    if (seenRef.current.has(puzzle.id)) return false;
    if (activeFilters?.ratingEnabled) {
      const minR = Number(activeFilters.minRating);
      const maxR = Number(activeFilters.maxRating);
      if (puzzle.rating < minR || puzzle.rating > maxR) return false;
    }
    if (activeFilters?.themeEnabled && activeFilters.theme) {
      return puzzleMatchesTheme(puzzle, activeFilters.theme);
    }
    return true;
  }

  async function prefetchInBackground(extraExclude = [], filtersOverride = null) {
    const activeFilters = filtersOverride || filtersRef.current;
    if (prefetchingRef.current) return;
    const matchingCount = queueRef.current.filter((p) =>
      puzzleMatchesFilters(p, activeFilters)
    ).length;
    if (matchingCount >= QUEUE_REFILL_THRESHOLD) return;

    prefetchingRef.current = true;
    try {
      const excludeIds = Array.from(
        new Set([
          ...seenRef.current,
          ...queueRef.current.map((p) => p.id),
          ...extraExclude
        ])
      );
      const batch = await fetchChessComPuzzleBatch(
        QUEUE_TARGET_SIZE,
        excludeIds,
        userRating,
        activeFilters
      );
      const existing = new Set(queueRef.current.map((p) => p.id));
      for (const p of batch) {
        if (!existing.has(p.id) && !seenRef.current.has(p.id)) {
          queueRef.current.push(p);
          existing.add(p.id);
        }
      }
    } catch {
      // Silent background prefetch failure
    } finally {
      prefetchingRef.current = false;
    }
  }

  function popFromQueue(activeFilters = filtersRef.current) {
    const idx = queueRef.current.findIndex((p) =>
      puzzleMatchesFilters(p, activeFilters)
    );
    if (idx === -1) return null;
    const [picked] = queueRef.current.splice(idx, 1);
    return picked;
  }

  function loadPuzzle(puzzle, { playChime = false, isReview = false } = {}) {
    clearTimers();
    const initialChess = new Chess(puzzle.fen);
    setCurrentPuzzle(puzzle);
    if (!isReview) {
      setReviewEntry(null);
      activeSnapshotRef.current = null;
      seenRef.current.add(puzzle.id);
    }
    setFen(puzzle.fen);
    setStepIndex(0);
    setMoveHistorySan([]);
    setFenHistory([{ fen: puzzle.fen, lastMove: puzzle.lastMove || null }]);
    setViewPly(null);
    setLastMove(puzzle.lastMove || null);
    setOrientation(initialChess.turn());
    setStatus('playing');
    setHintLevel(0);
    setShowHintText(false);
    setWrongSquare(null);
    setLastDelta(null);
    setFeedback({
      type: 'neutral',
      text: `${initialChess.turn() === 'w' ? 'White' : 'Black'} to move — find the best tactic.`
    });
    if (playChime) {
      playNextPuzzleSound(soundEnabled);
    }
  }

  async function loadNextChessComPuzzle({
    playChime = true,
    filtersOverride = null
  } = {}) {
    const activeFilters = filtersOverride || filtersRef.current;

    const queued = popFromQueue(activeFilters);
    if (queued) {
      loadPuzzle(queued, { playChime });
      prefetchInBackground([queued.id], activeFilters);
      return;
    }

    setLoadingPuzzle(true);
    try {
      const excludeIds = Array.from(
        new Set([
          ...seenRef.current,
          ...(currentPuzzle ? [currentPuzzle.id] : [])
        ])
      );
      const batch = await fetchChessComPuzzleBatch(
        QUEUE_TARGET_SIZE,
        excludeIds,
        userRating,
        activeFilters
      );
      if (batch.length === 0) {
        const hasFilter =
          (activeFilters?.themeEnabled && activeFilters?.theme) ||
          activeFilters?.ratingEnabled;
        setFeedback({
          type: 'error',
          text: hasFilter
            ? 'No unseen Chess.com puzzles matched your filter yet. Try clicking Next again or widening the range.'
            : 'Could not fetch a Chess.com puzzle right now. Try again in a moment.'
        });
        return;
      }

      const [first, ...rest] = batch;
      const existing = new Set(queueRef.current.map((p) => p.id));
      for (const p of rest) {
        if (!existing.has(p.id) && !seenRef.current.has(p.id)) {
          queueRef.current.push(p);
          existing.add(p.id);
        }
      }
      loadPuzzle(first, { playChime });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Could not load a Chess.com puzzle right now.'
      });
    } finally {
      setLoadingPuzzle(false);
    }
  }

  async function handleDailyChessComPuzzle() {
    setLoadingPuzzle(true);
    try {
      const daily = await fetchChessComDailyPuzzle();
      loadPuzzle({ ...daily, title: `Daily: ${daily.title}` }, { playChime: true });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not reach Chess.com Daily Puzzle API right now.'
      });
    } finally {
      setLoadingPuzzle(false);
    }
  }

  function handleApplyFilters(nextFilters) {
    setFilters(nextFilters);
    filtersRef.current = nextFilters;
    queueRef.current = [];
    setReviewEntry(null);
    activeSnapshotRef.current = null;
    loadNextChessComPuzzle({ playChime: true, filtersOverride: nextFilters });
  }

  function handleResetFilters() {
    const cleared = createDefaultFilters();
    setFilters(cleared);
    filtersRef.current = cleared;
    queueRef.current = [];
    setReviewEntry(null);
    activeSnapshotRef.current = null;
    loadNextChessComPuzzle({ playChime: true, filtersOverride: cleared });
  }

  function handlePlayerMove({ from, to, promotion }) {
    if (!currentPuzzle || status !== 'playing' || loadingPuzzle) return;

    const expectedUci = currentPuzzle.solution[stepIndex];
    const submittedUci = `${from}${to}${promotion || ''}`;

    const testGame = new Chess(fen);
    const moveObj = testGame.move({ from, to, promotion });
    if (!moveObj) return;

    playPieceSound(moveObj);

    const isExactMatch = submittedUci === expectedUci;
    const isAlternativeMate = testGame.isCheckmate();

    if (isExactMatch || isAlternativeMate) {
      const nextFen = testGame.fen();
      setFen(nextFen);
      setLastMove({ from, to });
      setMoveHistorySan((prev) => [...prev, moveObj.san]);
      setFenHistory((prev) => [...prev, { fen: nextFen, lastMove: { from, to } }]);
      setViewPly(null);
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
            text: 'Review solved! (Unrated — click Resume or Next Puzzle.)'
          });
        } else {
          const delta = onRecordAttempt(currentPuzzle, true);
          setLastDelta(delta);
          calibrateChessComPuzzleRating({
            puzzleId: currentPuzzle.id,
            solved: true,
            playerRating: userRating
          }).catch(() => {});

          const nextRating = applyRatingDelta(userRating, delta);
          setSessionLog((prev) => {
            if (prev.some((item) => item.puzzle.id === currentPuzzle.id)) return prev;
            return [
              ...prev,
              {
                key: `${currentPuzzle.id}-${Date.now()}`,
                puzzle: currentPuzzle,
                solved: true,
                delta
              }
            ];
          });

          if (autoNextRef.current) {
            setFeedback({
              type: 'success',
              text: `Puzzle solved! +${delta} rating (${nextRating}) — loading next...`
            });
            const autoTimer = setTimeout(() => {
              loadNextChessComPuzzle({ playChime: true });
            }, 550);
            timersRef.current.push(autoTimer);
          } else {
            setFeedback({
              type: 'success',
              text: `Puzzle solved! Rating increased by +${delta}.`
            });
          }
        }
      } else {
        setStepIndex(nextStep);
        setStatus('thinking');
        setFeedback({
          type: 'progress',
          text: 'Good move! Keep calculating...'
        });

        const replyUci = currentPuzzle.solution[nextStep];
        const timerId = setTimeout(() => {
          const afterReply = new Chess(testGame.fen());
          const replyMove = afterReply.move({
            from: replyUci.slice(0, 2),
            to: replyUci.slice(2, 4),
            promotion: replyUci[4] || undefined
          });
          if (replyMove) {
            playPieceSound(replyMove);
            const replyFen = afterReply.fen();
            const replyLast = { from: replyMove.from, to: replyMove.to };
            setFen(replyFen);
            setLastMove(replyLast);
            setMoveHistorySan((prev) => [...prev, replyMove.san]);
            setFenHistory((prev) => [...prev, { fen: replyFen, lastMove: replyLast }]);
            setViewPly(null);
            setStepIndex(nextStep + 1);
            setStatus('playing');
            setFeedback({
              type: 'neutral',
              text: 'Your turn — finish the combination!'
            });
          }
        }, 420);
        timersRef.current.push(timerId);
      }
    } else {
      setWrongSquare(to);
      if (reviewEntry) {
        setFeedback({
          type: 'error',
          text: `${moveObj.san} is not the best move (review mode — unrated). Try again!`
        });
      } else {
        const delta = onRecordAttempt(currentPuzzle, false);
        setLastDelta(delta);
        calibrateChessComPuzzleRating({
          puzzleId: currentPuzzle.id,
          solved: false,
          playerRating: userRating
        }).catch(() => {});
        setFeedback({
          type: 'error',
          text: `${moveObj.san} is not the best move (${delta} rating). Try again!`
        });
      }

      const clearWrong = setTimeout(() => setWrongSquare(null), 650);
      timersRef.current.push(clearWrong);
    }
  }

  function handleInspectSessionPuzzle(entry) {
    if (!reviewEntry && currentPuzzle) {
      activeSnapshotRef.current = {
        puzzle: currentPuzzle,
        fen,
        stepIndex,
        moveHistorySan,
        fenHistory,
        lastMove,
        orientation,
        status,
        feedback,
        lastDelta,
        hintLevel,
        showHintText
      };
    }
    setReviewEntry(entry);
    loadPuzzle(entry.puzzle, { playChime: false, isReview: true });
    setFeedback({
      type: 'neutral',
      text: `Reviewing ${entry.puzzle.title} (Est. Elo ${entry.puzzle.rating}) — unrated.`
    });
  }

  function handleResumeFromReview() {
    clearTimers();
    const snap = activeSnapshotRef.current;
    setReviewEntry(null);
    activeSnapshotRef.current = null;
    if (snap) {
      setCurrentPuzzle(snap.puzzle);
      setFen(snap.fen);
      setStepIndex(snap.stepIndex);
      setMoveHistorySan(snap.moveHistorySan);
      setFenHistory(snap.fenHistory || [{ fen: snap.fen, lastMove: snap.lastMove }]);
      setViewPly(null);
      setLastMove(snap.lastMove);
      setOrientation(snap.orientation);
      setStatus(snap.status);
      setFeedback(snap.feedback);
      setLastDelta(snap.lastDelta);
      setHintLevel(snap.hintLevel);
      setShowHintText(snap.showHintText);
      setWrongSquare(null);
    } else {
      loadNextChessComPuzzle({ playChime: true });
    }
  }

  function handleNextPuzzle() {
    setReviewEntry(null);
    activeSnapshotRef.current = null;
    loadNextChessComPuzzle({ playChime: true });
  }

  function handleRetryPuzzle() {
    if (currentPuzzle) {
      loadPuzzle(currentPuzzle, { playChime: false, isReview: Boolean(reviewEntry) });
    }
  }

  function handleHint() {
    if (status !== 'playing') return;
    setShowHintText(true);
    setHintLevel((prev) => Math.min(2, prev + 1));
  }

  function handleRevealSolution() {
    if (!currentPuzzle || status === 'solved' || status === 'revealed') return;
    clearTimers();
    if (!reviewEntry) {
      setSessionLog((prev) => {
        if (prev.some((item) => item.puzzle.id === currentPuzzle.id)) return prev;
        return [
          ...prev,
          {
            key: `${currentPuzzle.id}-${Date.now()}`,
            puzzle: currentPuzzle,
            solved: false,
            delta: null
          }
        ];
      });
    }
    setStatus('revealed');
    setHintLevel(0);
    setFeedback({
      type: 'revealed',
      text: 'Playing out the solution line (no rating gain).'
    });

    const replayGame = new Chess(fen);
    const remainingMoves = currentPuzzle.solution.slice(stepIndex);

    remainingMoves.forEach((uci, idx) => {
      const timerId = setTimeout(() => {
        const mv = replayGame.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci[4] || undefined
        });
        if (mv) {
          playPieceSound(mv);
          const stepFen = replayGame.fen();
          const stepLast = { from: mv.from, to: mv.to };
          setFen(stepFen);
          setLastMove(stepLast);
          setMoveHistorySan((prev) => [...prev, mv.san]);
          setFenHistory((prev) => [...prev, { fen: stepFen, lastMove: stepLast }]);
          setViewPly(null);
        }
      }, (idx + 1) * 520);
      timersRef.current.push(timerId);
    });
  }

  const activePlyIndex =
    viewPly === null ? fenHistory.length - 1 : Math.min(viewPly, fenHistory.length - 1);
  const isViewingHistory = viewPly !== null && activePlyIndex < fenHistory.length - 1;
  const displayedFen = fenHistory[activePlyIndex]?.fen || fen;
  const displayedLastMove = isViewingHistory
    ? fenHistory[activePlyIndex]?.lastMove || null
    : lastMove;

  const chess = useMemo(() => new Chess(displayedFen), [displayedFen]);
  const playerColor = useMemo(
    () => (currentPuzzle ? new Chess(currentPuzzle.fen).turn() : 'w'),
    [currentPuzzle]
  );
  const tier = getRatingTier(userRating);

  const hintSquares = useMemo(() => {
    if (!currentPuzzle || hintLevel === 0 || status !== 'playing' || isViewingHistory) {
      return [];
    }
    const expectedUci = currentPuzzle.solution[stepIndex];
    if (!expectedUci) return [];
    const from = expectedUci.slice(0, 2);
    const to = expectedUci.slice(2, 4);
    return hintLevel === 1 ? [from] : [from, to];
  }, [hintLevel, status, currentPuzzle, stepIndex, isViewingHistory]);

  // Keyboard shortcuts
  useEffect(() => {
    function onKeyDown(e) {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === 'arrowleft') {
        if (fenHistory.length > 1) {
          e.preventDefault();
          setViewPly((prev) => {
            const cur = prev === null ? fenHistory.length - 1 : prev;
            return Math.max(0, cur - 1);
          });
        }
      } else if (key === 'arrowright') {
        if (viewPly !== null) {
          e.preventDefault();
          setViewPly((prev) => {
            if (prev === null) return null;
            const next = prev + 1;
            return next >= fenHistory.length - 1 ? null : next;
          });
        }
      } else if (key === 'f') {
        e.preventDefault();
        setOrientation((o) => (o === 'w' ? 'b' : 'w'));
      } else if (key === 'h' && status === 'playing') {
        e.preventDefault();
        handleHint();
      } else if (key === 's' && status === 'playing') {
        e.preventDefault();
        handleRevealSolution();
      } else if (key === 'r') {
        e.preventDefault();
        handleRetryPuzzle();
      } else if (
        key === 'n' ||
        (key === 'enter' && (status === 'solved' || status === 'revealed'))
      ) {
        if (!loadingPuzzle) {
          e.preventDefault();
          handleNextPuzzle();
        }
      } else if (key === '?') {
        e.preventDefault();
        setShowShortcuts((v) => !v);
      } else if (key === 'escape') {
        setShowShortcuts(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, loadingPuzzle, fenHistory.length, viewPly, currentPuzzle]);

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

          <div className="profile-pill profile-pill-compact chesscom-pill">
            <Crown size={13} />
            <span>Chess.com</span>
            <span className="profile-elo-sep">·</span>
            <span className="profile-elo-val">{userRating}</span>
          </div>

          <PuzzleFilterBar
            filters={filters}
            onApplyFilters={handleApplyFilters}
            onResetFilters={handleResetFilters}
          />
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

          <div className="shortcuts-wrap">
            <button
              type="button"
              className={`btn-ghost btn-compact ${showShortcuts ? 'filter-active' : ''}`}
              onClick={() => setShowShortcuts((v) => !v)}
              title="Keyboard shortcuts & board arrows (?)"
            >
              <Keyboard size={15} />
            </button>
            {showShortcuts && (
              <div className="shortcuts-popover" role="dialog" aria-label="Shortcuts">
                <div className="shortcuts-title">Shortcuts & Board Tools</div>
                <div className="shortcut-row"><span>Next Puzzle</span><kbd>N</kbd></div>
                <div className="shortcut-row"><span>Hint</span><kbd>H</kbd></div>
                <div className="shortcut-row"><span>Solution</span><kbd>S</kbd></div>
                <div className="shortcut-row"><span>Retry</span><kbd>R</kbd></div>
                <div className="shortcut-row"><span>Flip Board</span><kbd>F</kbd></div>
                <div className="shortcut-row"><span>Step Moves</span><kbd>← / →</kbd></div>
                <div className="shortcut-tip">
                  Right-click a square to highlight · Right-drag to draw calculation arrows.
                </div>
              </div>
            )}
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
            title="Flip board (F)"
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
                onClick={() => onOpenAuth('login')}
              >
                <LogIn size={14} />
                <span>Login</span>
              </button>
              <button
                type="button"
                className="btn-auth-register btn-compact"
                onClick={() => onOpenAuth('register')}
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
              <span className="pill-source pill-chesscom">
                <Crown size={11} /> Chess.com API
              </span>
              {currentPuzzle && (
                <>
                  <span className="pill-muted">#{currentPuzzle.id}</span>
                  <span
                    className="pill-rating"
                    title="Auto-estimated & dynamically calibrated puzzle Elo"
                  >
                    Elo {currentPuzzle.rating}
                  </span>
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
                !isViewingHistory
              }
              lastMove={displayedLastMove}
              hintSquares={hintSquares}
              wrongSquare={isViewingHistory ? null : wrongSquare}
              boardTheme={boardTheme}
              onMove={handlePlayerMove}
            />
            {loadingPuzzle && (
              <div className="board-loading-overlay">
                <Loader2 size={26} className="spin-icon" />
                <span>
                  Analyzing Chess.com puzzle
                  {filters.themeEnabled && filters.theme
                    ? ` (${getThemeMeta(filters.theme)?.label || filters.theme})`
                    : ''}
                  {filters.ratingEnabled
                    ? ` (${filters.minRating}–${filters.maxRating} Elo)`
                    : ''}
                  ...
                </span>
              </div>
            )}
          </div>

          <div className={`feedback-banner compact-feedback feedback-${feedback.type}`}>
            <div className="feedback-left">
              {feedback.type === 'success' && <CheckCircle2 size={16} />}
              {feedback.type === 'error' && <ShieldAlert size={16} />}
              {feedback.type === 'revealed' && <Eye size={16} />}
              {(feedback.type === 'neutral' || feedback.type === 'progress') && (
                <Award size={16} />
              )}
              <span>{feedback.text}</span>
            </div>

            {lastDelta !== null && !reviewEntry && (
              <span className={`delta-chip ${lastDelta > 0 ? 'up' : 'down'}`}>
                {lastDelta > 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                {lastDelta > 0 ? `+${lastDelta}` : lastDelta}
              </span>
            )}
          </div>

          <div className="session-strip" aria-label="Chess.com session puzzles">
            <span className="session-strip-label">
              Session{sessionLog.length > 0 ? ` (${sessionLog.length})` : ''}
            </span>
            <div className="session-strip-row" ref={sessionStripRef}>
              {sessionLog.length === 0 ? (
                <span className="session-strip-empty">
                  Solved Chess.com puzzles in this session will appear here
                </span>
              ) : (
                sessionLog.map((entry) => {
                  const isInspecting = reviewEntry?.key === entry.key;
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      className={`session-pill ${
                        entry.solved ? 'session-pill-ok' : 'session-pill-miss'
                      } ${isInspecting ? 'active' : ''}`}
                      onClick={() => handleInspectSessionPuzzle(entry)}
                      title={`${entry.puzzle.title} · Elo ${entry.puzzle.rating} — Click to review`}
                    >
                      <span className="session-pill-mark">
                        {entry.solved ? '✓' : '✗'}
                      </span>
                      <span>{entry.puzzle.rating}</span>
                    </button>
                  );
                })
              )}
            </div>
            {reviewEntry && (
              <button
                type="button"
                className="session-resume-btn"
                onClick={handleResumeFromReview}
              >
                Resume
              </button>
            )}
          </div>
        </section>

        <aside className="puzzle-side-panel">
          <div className="card compact-card">
            <div className="compact-rating-row">
              <div>
                <span className="card-label">
                  {userProfile ? `${userProfile.username.toUpperCase()}’S RATING` : 'GUEST RATING'}
                </span>
                <div className="compact-rating-num">
                  <span>{userRating}</span>
                  <span
                    className="tier-badge"
                    style={{ color: tier.color, borderColor: `${tier.color}44` }}
                  >
                    {tier.label}
                  </span>
                </div>
              </div>
              <div className="compact-streak-pill">
                <Flame size={15} />
                <span>{streak}</span>
              </div>
            </div>

            <div className="target-band-note">
              {filters.themeEnabled || filters.ratingEnabled ? (
                <>
                  Active filter:{' '}
                  <strong>
                    {filters.themeEnabled && filters.theme
                      ? getThemeMeta(filters.theme)?.label || filters.theme
                      : 'All Themes'}
                  </strong>{' '}
                  ·{' '}
                  <strong>
                    {filters.ratingEnabled
                      ? `${filters.minRating}–${filters.maxRating} Elo`
                      : 'Any Elo'}
                  </strong>
                </>
              ) : (
                <>
                  Powered by <strong>Chess.com PubAPI</strong> · Auto-tagged themes &amp; Elo
                </>
              )}
            </div>
          </div>

          <div className="card compact-card puzzle-info-flex">
            <div className="puzzle-card-head">
              <span className="card-label">CHESS.COM PUZZLE</span>
              <button
                type="button"
                className="daily-btn daily-btn-chesscom"
                onClick={handleDailyChessComPuzzle}
                disabled={loadingPuzzle}
              >
                <Sparkles size={11} />
                <span>Daily</span>
              </button>
            </div>

            <div className="puzzle-title-row">
              <h2 className="puzzle-title compact-title">
                {currentPuzzle &&
                (status === 'solved' || status === 'revealed' || reviewEntry)
                  ? currentPuzzle.title
                  : 'Unrevealed Chess.com Tactic'}
              </h2>
              {currentPuzzle &&
                (status === 'solved' || status === 'revealed' || reviewEntry) &&
                currentPuzzle.sourceUrl && (
                  <a
                    href={currentPuzzle.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="lichess-link"
                  >
                    <span>Chess.com</span>
                    <ExternalLink size={12} />
                  </a>
                )}
            </div>

            {currentPuzzle &&
              (status === 'solved' || status === 'revealed' || reviewEntry) && (
                <div className="theme-tags compact-tags">
                  {(currentPuzzle.themes || []).slice(0, 5).map((theme) => (
                    <span key={theme} className="theme-tag">
                      {theme}
                    </span>
                  ))}
                </div>
              )}

            {showHintText && currentPuzzle && status === 'playing' && (
              <div className="hint-box compact-hint">
                <Lightbulb size={14} />
                <span>{currentPuzzle.hint}</span>
              </div>
            )}

            <div className="moves-section compact-moves">
              <div className="moves-head-row">
                <span className="card-label">MOVES</span>
                {fenHistory.length > 1 && (
                  <div className="moves-stepper">
                    <button
                      type="button"
                      className="step-btn"
                      disabled={activePlyIndex <= 0}
                      onClick={() => setViewPly(Math.max(0, activePlyIndex - 1))}
                      title="Previous move (←)"
                    >
                      <ChevronLeft size={13} />
                    </button>
                    <button
                      type="button"
                      className="step-btn"
                      disabled={!isViewingHistory}
                      onClick={() =>
                        setViewPly(
                          activePlyIndex + 1 >= fenHistory.length - 1
                            ? null
                            : activePlyIndex + 1
                        )
                      }
                      title="Next move (→)"
                    >
                      <ChevronRight size={13} />
                    </button>
                    {isViewingHistory && (
                      <button
                        type="button"
                        className="step-live-btn"
                        onClick={() => setViewPly(null)}
                      >
                        Live
                      </button>
                    )}
                  </div>
                )}
              </div>
              {moveHistorySan.length === 0 ? (
                <p className="moves-empty">
                  Make your move · Right-drag on board to draw arrows.
                </p>
              ) : (
                <div className="moves-list">
                  {moveHistorySan.map((san, idx) => {
                    const plyIdx = idx + 1;
                    const isCurrentPly = activePlyIndex === plyIdx;
                    return (
                      <button
                        key={`${san}-${idx}`}
                        type="button"
                        className={`move-pill move-pill-btn ${isCurrentPly ? 'active' : ''}`}
                        onClick={() =>
                          setViewPly(plyIdx >= fenHistory.length - 1 ? null : plyIdx)
                        }
                      >
                        {idx + 1}. {san}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <label
              className={`auto-next-toggle ${autoNext ? 'checked' : ''}`}
              title="Automatically load the next puzzle right after solving"
            >
              <input
                type="checkbox"
                checked={autoNext}
                onChange={(e) => setAutoNext(e.target.checked)}
              />
              <span className="auto-next-box" aria-hidden="true">
                {autoNext ? '✓' : ''}
              </span>
              <span className="auto-next-label">Auto-next when solved</span>
            </label>

            <div className="action-buttons compact-actions">
              {status === 'playing' && (
                <>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleHint}
                    disabled={loadingPuzzle || !currentPuzzle}
                  >
                    <Lightbulb size={15} />
                    <span>{hintLevel === 0 ? 'Hint' : 'Square'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleRevealSolution}
                    disabled={loadingPuzzle || !currentPuzzle}
                  >
                    <Eye size={15} />
                    <span>Solution</span>
                  </button>
                  <button
                    type="button"
                    className="btn-ghost-full"
                    onClick={handleNextPuzzle}
                    disabled={loadingPuzzle}
                  >
                    Skip to Next Puzzle
                  </button>
                </>
              )}

              {(status === 'solved' || status === 'revealed') && (
                <>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={handleNextPuzzle}
                    disabled={loadingPuzzle}
                  >
                    <span>Next Puzzle</span>
                    <ArrowRight size={16} />
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleRetryPuzzle}
                    disabled={loadingPuzzle}
                  >
                    <RotateCcw size={15} />
                    <span>Retry</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
