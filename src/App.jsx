import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crown,
  Database,
  ExternalLink,
  Eye,
  Flame,
  Globe,
  History,
  Keyboard,
  Lightbulb,
  Loader2,
  LogIn,
  LogOut,
  Palette,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Target,
  Timer,
  TrendingDown,
  TrendingUp,
  Trophy,
  User,
  UserPlus,
  Volume2,
  VolumeX
} from 'lucide-react';
import AuthScreen from './components/AuthScreen';
import ChessBoard from './components/ChessBoard';
import ChessComPuzzlesPage from './components/ChessComPuzzlesPage';
import GameHubPage from './components/GameHubPage';
import LeaderboardPage from './components/LeaderboardPage';
import Navbar from './components/Navbar';
import PuzzleFilterBar from './components/PuzzleFilterBar';
import RatingChart from './components/RatingChart';
import StatsPage from './components/StatsPage';
import TimedTacticsPage from './components/TimedTacticsPage';
import { PUZZLES } from './data/puzzles';
import { getThemeMeta, puzzleMatchesTheme } from './data/themes';
import {
  INITIAL_RATING,
  applyRatingDelta,
  calculateRatingDelta,
  getRatingTier
} from './utils/elo';
import {
  clearAuthToken,
  fetchDailyPuzzle,
  fetchMyDashboard,
  fetchPuzzleBatch,
  fetchTimedPuzzleBatch,
  getAuthToken,
  recordMyAttempt,
  recordMyTimedRun,
  resetMyDashboard
} from './utils/api';
import {
  computeTimedStatsFromRuns,
  createEmptyTimedStats,
  loadGuestTimedRuns,
  saveGuestTimedRun
} from './utils/timedStats';
import {
  playCaptureSound,
  playMoveSound,
  playNextPuzzleSound
} from './utils/sounds';

const THEME_KEY = 'tacticsboard_theme_v1';
const SOUND_KEY = 'tacticsboard_sound_v1';
const AUTO_NEXT_KEY = 'tacticsboard_auto_next_v1';
const GUEST_STORAGE_KEY = 'tacticsboard_guest_v1';
const PUZZLE_FILTERS_KEY = 'tacticsboard_puzzle_filters_v1';
const DAILY_GOAL_KEY = 'tacticsboard_daily_goal_v1';

const QUICK_TRAIN_THEMES = [
  { key: 'fork', label: 'Fork' },
  { key: 'pin', label: 'Pin' },
  { key: 'skewer', label: 'Skewer' },
  { key: 'mateIn1', label: 'Mate in 1' },
  { key: 'mateIn2', label: 'Mate in 2' },
  { key: 'backRankMate', label: 'Back Rank Mate' },
  { key: 'smotheredMate', label: 'Smothered Mate' },
  { key: 'discoveredAttack', label: 'Discovered Attack' },
  { key: 'sacrifice', label: 'Sacrifice' },
  { key: 'endgame', label: 'Endgame' }
];

function createDefaultPuzzleFilters() {
  return {
    themeEnabled: false,
    theme: 'fork',
    ratingEnabled: false,
    minRating: 1000,
    maxRating: 1600
  };
}

function loadPuzzleFilters() {
  try {
    const raw = localStorage.getItem(PUZZLE_FILTERS_KEY);
    if (!raw) return createDefaultPuzzleFilters();
    const parsed = JSON.parse(raw);
    const defaults = createDefaultPuzzleFilters();
    return {
      themeEnabled: Boolean(parsed.themeEnabled && parsed.theme),
      theme: typeof parsed.theme === 'string' && parsed.theme ? parsed.theme : defaults.theme,
      ratingEnabled: Boolean(parsed.ratingEnabled),
      minRating: Number.isFinite(Number(parsed.minRating)) ? Number(parsed.minRating) : defaults.minRating,
      maxRating: Number.isFinite(Number(parsed.maxRating)) ? Number(parsed.maxRating) : defaults.maxRating
    };
  } catch {
    return createDefaultPuzzleFilters();
  }
}
const QUEUE_TARGET_SIZE = 5;
const QUEUE_REFILL_THRESHOLD = 3;

function createDefaultGuestState() {
  return {
    userRating: INITIAL_RATING,
    bestRating: INITIAL_RATING,
    ratingHistory: [INITIAL_RATING],
    puzzleHistory: [],
    stats: { solved: 0, wrongSubmissions: 0, streak: 0, bestStreak: 0 },
    analytics: { weeklyImprovement: 0, weeklyPuzzlesSolved: 0, monthlyPuzzlesSolved: 0 },
    seenIds: []
  };
}

function loadGuestState() {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return createDefaultGuestState();
    const parsed = JSON.parse(raw);
    const defaults = createDefaultGuestState();
    return {
      userRating: typeof parsed.userRating === 'number' ? parsed.userRating : defaults.userRating,
      bestRating: typeof parsed.bestRating === 'number' ? parsed.bestRating : defaults.bestRating,
      ratingHistory: Array.isArray(parsed.ratingHistory) && parsed.ratingHistory.length > 0 ? parsed.ratingHistory : defaults.ratingHistory,
      puzzleHistory: Array.isArray(parsed.puzzleHistory) ? parsed.puzzleHistory : [],
      stats: { ...defaults.stats, ...(parsed.stats || {}) },
      analytics: { ...defaults.analytics, ...(parsed.analytics || {}) },
      seenIds: Array.isArray(parsed.seenIds) ? parsed.seenIds : []
    };
  } catch {
    return createDefaultGuestState();
  }
}

function saveGuestState(state) {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

const BOARD_THEMES = [
  { id: 'green', label: 'Tournament' },
  { id: 'wood', label: 'Walnut' },
  { id: 'slate', label: 'Slate' }
];

function formatRelativeTime(iso) {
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

function normalizePath(pathname) {
  if (!pathname || pathname === '/') return '/';
  const trimmed = pathname.replace(/\/+$/, '') || '/';
  const allowed = new Set([
    '/',
    '/puzzles',
    '/chesscom',
    '/game',
    '/game/3',
    '/game/5',
    '/game/10',
    '/stats',
    '/leaderboard',
    '/login',
    '/register'
  ]);
  return allowed.has(trimmed) ? trimmed : '/';
}

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [userProfile, setUserProfile] = useState(null);
  const [dbStatus, setDbStatus] = useState('connected');

  // Real URL-based navigation via History API
  const [currentPath, setCurrentPath] = useState(() =>
    normalizePath(window.location.pathname)
  );
  const [loadingPuzzle, setLoadingPuzzle] = useState(false);

  const [userRating, setUserRating] = useState(INITIAL_RATING);
  const [bestRating, setBestRating] = useState(INITIAL_RATING);
  const [ratingHistory, setRatingHistory] = useState([INITIAL_RATING]);
  const [puzzleHistory, setPuzzleHistory] = useState([]);
  const [stats, setStats] = useState({
    solved: 0,
    wrongSubmissions: 0,
    streak: 0,
    bestStreak: 0
  });
  const [analytics, setAnalytics] = useState({
    weeklyImprovement: 0,
    weeklyPuzzlesSolved: 0,
    monthlyPuzzlesSolved: 0
  });
  const [timedStats, setTimedStats] = useState(() => createEmptyTimedStats());

  function navigate(path, { replace = false } = {}) {
    const nextPath = normalizePath(path);
    if (nextPath !== window.location.pathname) {
      if (replace) {
        window.history.replaceState({}, '', nextPath);
      } else {
        window.history.pushState({}, '', nextPath);
      }
    }
    setCurrentPath(nextPath);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  useEffect(() => {
    const onPopState = () => {
      setCurrentPath(normalizePath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const [boardTheme, setBoardTheme] = useState(
    () => localStorage.getItem(THEME_KEY) || 'green'
  );
  const [soundEnabled, setSoundEnabled] = useState(
    () => localStorage.getItem(SOUND_KEY) !== 'false'
  );
  const [autoNext, setAutoNext] = useState(
    () => localStorage.getItem(AUTO_NEXT_KEY) === 'true'
  );
  const [puzzleFilters, setPuzzleFilters] = useState(() => loadPuzzleFilters());
  const [dailyGoal, setDailyGoal] = useState(() => {
    const saved = Number(localStorage.getItem(DAILY_GOAL_KEY));
    return [5, 10, 20, 30].includes(saved) ? saved : 10;
  });
  const [showShortcuts, setShowShortcuts] = useState(false);

  const [currentPuzzle, setCurrentPuzzle] = useState(null);

  // Puzzle board state
  const [fen, setFen] = useState(PUZZLES[0].fen);
  const [stepIndex, setStepIndex] = useState(0);
  const [moveHistorySan, setMoveHistorySan] = useState([]);
  const [fenHistory, setFenHistory] = useState([{ fen: PUZZLES[0].fen, lastMove: null }]);
  const [viewPly, setViewPly] = useState(null); // null = live/latest ply
  const [lastMove, setLastMove] = useState(null);
  const [orientation, setOrientation] = useState('w');

  // Status: 'playing' | 'thinking' | 'solved' | 'revealed'
  const [status, setStatus] = useState('playing');
  const [feedback, setFeedback] = useState({
    type: 'neutral',
    text: 'Find the best move.'
  });
  const [lastDelta, setLastDelta] = useState(null);
  const [hintLevel, setHintLevel] = useState(0);
  const [wrongSquare, setWrongSquare] = useState(null);
  const [showHintText, setShowHintText] = useState(false);
  const [sessionLog, setSessionLog] = useState([]);
  const [reviewEntry, setReviewEntry] = useState(null);

  // Instant pre-fetched puzzle queues & seen tracking (zero wait between puzzles)
  const puzzleQueueRef = useRef([]);
  const timedPrefetchRef = useRef({ ramp: [], steady: [], ready: false });
  const sessionSeenRef = useRef(new Set());
  const prefetchingRef = useRef(false);
  const timersRef = useRef([]);
  const autoNextRef = useRef(autoNext);
  const puzzleFiltersRef = useRef(puzzleFilters);
  const activeSnapshotRef = useRef(null);
  const sessionStripRef = useRef(null);

  async function prefetchTimedQueuesInBackground(ratingOverride = null) {
    try {
      const targetRating = ratingOverride ?? userRating;
      const data = await fetchTimedPuzzleBatch({
        phase: 'init',
        count: 12,
        rating: targetRating
      });
      timedPrefetchRef.current = {
        ramp: data.rampPuzzles || [],
        steady: data.steadyPuzzles || [],
        ready: true
      };
    } catch {
      // Silent background prefetch failure
    }
  }

  useEffect(() => {
    localStorage.setItem(THEME_KEY, boardTheme);
  }, [boardTheme]);

  useEffect(() => {
    localStorage.setItem(SOUND_KEY, String(soundEnabled));
  }, [soundEnabled]);

  useEffect(() => {
    autoNextRef.current = autoNext;
    localStorage.setItem(AUTO_NEXT_KEY, String(autoNext));
  }, [autoNext]);

  useEffect(() => {
    puzzleFiltersRef.current = puzzleFilters;
    try {
      localStorage.setItem(PUZZLE_FILTERS_KEY, JSON.stringify(puzzleFilters));
    } catch {
      // Ignore storage errors
    }
  }, [puzzleFilters]);

  useEffect(() => {
    localStorage.setItem(DAILY_GOAL_KEY, String(dailyGoal));
  }, [dailyGoal]);

  useEffect(() => {
    if (sessionStripRef.current) {
      sessionStripRef.current.scrollLeft = sessionStripRef.current.scrollWidth;
    }
  }, [sessionLog.length]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => clearTimeout(id));
    };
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

  function puzzleMatchesActiveFilters(puzzle, rating, filtersObj = puzzleFiltersRef.current) {
    if (sessionSeenRef.current.has(puzzle.id)) return false;
    const minR = filtersObj?.ratingEnabled ? Number(filtersObj.minRating) : rating;
    const maxR = filtersObj?.ratingEnabled ? Number(filtersObj.maxRating) : rating + 150;
    if (puzzle.rating < minR || puzzle.rating > maxR) return false;
    if (filtersObj?.themeEnabled && filtersObj.theme) {
      return puzzleMatchesTheme(puzzle, filtersObj.theme);
    }
    return true;
  }

  function getMatchingQueueCount(rating, filtersObj = puzzleFiltersRef.current) {
    return puzzleQueueRef.current.filter((p) =>
      puzzleMatchesActiveFilters(p, rating, filtersObj)
    ).length;
  }

  async function prefetchQueueInBackground(
    rating,
    extraExclude = [],
    filtersOverride = null
  ) {
    const activeFilters = filtersOverride || puzzleFiltersRef.current;
    if (prefetchingRef.current) return;
    if (getMatchingQueueCount(rating, activeFilters) >= QUEUE_REFILL_THRESHOLD) return;

    prefetchingRef.current = true;
    try {
      const excludeIds = Array.from(
        new Set([
          ...sessionSeenRef.current,
          ...puzzleQueueRef.current.map((p) => p.id),
          ...extraExclude
        ])
      );
      const batch = await fetchPuzzleBatch(
        QUEUE_TARGET_SIZE,
        excludeIds,
        rating,
        activeFilters
      );
      const existing = new Set(puzzleQueueRef.current.map((p) => p.id));
      for (const p of batch) {
        if (!existing.has(p.id) && !sessionSeenRef.current.has(p.id)) {
          puzzleQueueRef.current.push(p);
          existing.add(p.id);
        }
      }
    } catch {
      // Silent background prefetch failure — next click will retry gracefully
    } finally {
      prefetchingRef.current = false;
    }
  }

  function popMatchingPuzzleFromQueue(rating, filtersObj = puzzleFiltersRef.current) {
    const queue = puzzleQueueRef.current;
    const idx = queue.findIndex((p) =>
      puzzleMatchesActiveFilters(p, rating, filtersObj)
    );
    if (idx === -1) return null;
    const [picked] = queue.splice(idx, 1);
    return picked;
  }

  function loadPuzzle(puzzle, { playChime = false, isReview = false } = {}) {
    clearTimers();
    const initialChess = new Chess(puzzle.fen);
    setCurrentPuzzle(puzzle);
    if (!isReview) {
      setReviewEntry(null);
      activeSnapshotRef.current = null;
      sessionSeenRef.current.add(puzzle.id);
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

  async function loadNextLivePuzzle({
    playChime = true,
    ratingOverride = null,
    filtersOverride = null
  } = {}) {
    const targetRating = ratingOverride ?? userRating;
    const activeFilters = filtersOverride || puzzleFiltersRef.current;

    // 1. Instant 0ms pop from pre-fetched queue if available
    const queued = popMatchingPuzzleFromQueue(targetRating, activeFilters);
    if (queued) {
      loadPuzzle(queued, { playChime });
      prefetchQueueInBackground(targetRating, [queued.id], activeFilters);
      return;
    }

    // 2. Only if queue is empty (cold start), fetch a fresh batch now and queue the rest
    setLoadingPuzzle(true);
    try {
      const excludeIds = Array.from(
        new Set([
          ...sessionSeenRef.current,
          ...(currentPuzzle ? [currentPuzzle.id] : [])
        ])
      );
      const batch = await fetchPuzzleBatch(
        QUEUE_TARGET_SIZE,
        excludeIds,
        targetRating,
        activeFilters
      );
      if (batch.length === 0) {
        const hasFilter =
          (activeFilters?.themeEnabled && activeFilters?.theme) ||
          activeFilters?.ratingEnabled;
        setFeedback({
          type: 'error',
          text: hasFilter
            ? 'No unseen puzzles matched your filter. Try widening the rating range or clearing the filter.'
            : 'No new unseen puzzles available right now. Try again in a moment.'
        });
        return;
      }

      const [first, ...rest] = batch;
      const existing = new Set(puzzleQueueRef.current.map((p) => p.id));
      for (const p of rest) {
        if (!existing.has(p.id) && !sessionSeenRef.current.has(p.id)) {
          puzzleQueueRef.current.push(p);
          existing.add(p.id);
        }
      }
      loadPuzzle(first, { playChime });
    } catch (err) {
      if (err.status === 401) {
        handleLogout();
        return;
      }
      setFeedback({
        type: 'error',
        text: err.message || 'Could not load a new puzzle right now.'
      });
    } finally {
      setLoadingPuzzle(false);
    }
  }

  async function handleStartSolving() {
    navigate('/puzzles');
    await loadNextLivePuzzle({ playChime: true });
  }

  async function handleStartDailyPuzzle() {
    navigate('/puzzles');
    setLoadingPuzzle(true);
    try {
      const daily = await fetchDailyPuzzle();
      loadPuzzle({ ...daily, title: `Daily: ${daily.title}` }, { playChime: true });
    } catch (err) {
      if (err.status === 401) {
        handleLogout();
      } else {
        setFeedback({
          type: 'error',
          text: 'Could not fetch Lichess Daily Puzzle right now.'
        });
      }
    } finally {
      setLoadingPuzzle(false);
    }
  }

  function applyDashboardData(data) {
    setUserProfile({
      id: data.user.id,
      username: data.user.username,
      email: data.user.email
    });
    setUserRating(data.user.currentRating);
    setBestRating(data.user.bestRating);
    setStats({
      solved: data.user.puzzlesSolved,
      wrongSubmissions: data.user.wrongSubmissions,
      streak: data.user.streak,
      bestStreak: data.user.bestStreak
    });
    setAnalytics(data.analytics);
    setPuzzleHistory(data.puzzleHistory);
    setRatingHistory(data.ratingHistory);
    if (data.timedStats) {
      setTimedStats(data.timedStats);
    }
  }

  function applyGuestState(guest) {
    setUserProfile(null);
    setDbStatus('guest');
    setUserRating(guest.userRating);
    setBestRating(guest.bestRating);
    setRatingHistory(guest.ratingHistory);
    setPuzzleHistory(guest.puzzleHistory);
    setStats(guest.stats);
    setAnalytics(guest.analytics);
    setTimedStats(computeTimedStatsFromRuns(loadGuestTimedRuns()));
    sessionSeenRef.current = new Set(guest.seenIds || []);
  }

  // Restore session if a valid JWT token exists; otherwise start immediately in Guest Mode
  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      const guest = loadGuestState();
      applyGuestState(guest);
      setAuthChecked(true);
      prefetchQueueInBackground(guest.userRating);
      prefetchTimedQueuesInBackground(guest.userRating);
      return;
    }

    let cancelled = false;
    fetchMyDashboard()
      .then((data) => {
        if (cancelled) return;
        setDbStatus('connected');
        applyDashboardData(data);
        prefetchQueueInBackground(data.user.currentRating);
        prefetchTimedQueuesInBackground(data.user.currentRating);
      })
      .catch(() => {
        if (cancelled) return;
        clearAuthToken();
        const guest = loadGuestState();
        applyGuestState(guest);
        prefetchQueueInBackground(guest.userRating);
        prefetchTimedQueuesInBackground(guest.userRating);
      })
      .finally(() => {
        if (!cancelled) setAuthChecked(true);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-load a puzzle when user navigates directly to /puzzles
  useEffect(() => {
    if (authChecked && currentPath === '/puzzles' && !currentPuzzle && !loadingPuzzle) {
      loadNextLivePuzzle({ playChime: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authChecked, currentPath]);

  function handleAuthenticated(data) {
    setDbStatus('connected');
    applyDashboardData(data);
    puzzleQueueRef.current = [];
    timedPrefetchRef.current = { ramp: [], steady: [], ready: false };
    sessionSeenRef.current = new Set();
    activeSnapshotRef.current = null;
    setSessionLog([]);
    setReviewEntry(null);
    setCurrentPuzzle(null);
    navigate('/', { replace: true });
    // Immediately pre-fetch both rated and timed puzzles while user views the dashboard
    prefetchQueueInBackground(data.user.currentRating);
    prefetchTimedQueuesInBackground(data.user.currentRating);
  }

  function handleLogout() {
    clearTimers();
    clearAuthToken();
    setCurrentPuzzle(null);
    setSessionLog([]);
    setReviewEntry(null);
    activeSnapshotRef.current = null;
    puzzleQueueRef.current = [];
    timedPrefetchRef.current = { ramp: [], steady: [], ready: false };
    const guest = loadGuestState();
    applyGuestState(guest);
    navigate('/', { replace: true });
    prefetchQueueInBackground(guest.userRating);
    prefetchTimedQueuesInBackground(guest.userRating);
  }

  function handleBackToHome() {
    clearTimers();
    navigate('/');
    if (!userProfile) {
      prefetchQueueInBackground(userRating);
      prefetchTimedQueuesInBackground(userRating);
      return;
    }
    fetchMyDashboard()
      .then((data) => {
        setDbStatus('connected');
        applyDashboardData(data);
        prefetchQueueInBackground(data.user.currentRating);
        prefetchTimedQueuesInBackground(data.user.currentRating);
      })
      .catch(() => {});
  }

  function handleStartTimedGame(seconds) {
    clearTimers();
    const minutes = Math.round(seconds / 60);
    navigate(`/game/${minutes}`);
  }

  function handleTimedRunComplete(run) {
    if (!userProfile) {
      const updatedRuns = saveGuestTimedRun(run);
      setTimedStats(computeTimedStatsFromRuns(updatedRuns));
      return;
    }
    recordMyTimedRun(run)
      .then((data) => {
        if (data?.timedStats) {
          setTimedStats(data.timedStats);
        }
      })
      .catch(() => {});
  }

  function handleApplyFilters(nextFilters) {
    setPuzzleFilters(nextFilters);
    puzzleFiltersRef.current = nextFilters;
    puzzleQueueRef.current = [];
    setReviewEntry(null);
    activeSnapshotRef.current = null;
    loadNextLivePuzzle({ playChime: true, filtersOverride: nextFilters });
  }

  function handleResetFilters() {
    const cleared = createDefaultPuzzleFilters();
    setPuzzleFilters(cleared);
    puzzleFiltersRef.current = cleared;
    puzzleQueueRef.current = [];
    setReviewEntry(null);
    activeSnapshotRef.current = null;
    loadNextLivePuzzle({ playChime: true, filtersOverride: cleared });
  }

  function handleQuickTrainTheme(themeKey) {
    const nextFilters = {
      ...puzzleFiltersRef.current,
      themeEnabled: true,
      theme: themeKey
    };
    setPuzzleFilters(nextFilters);
    puzzleFiltersRef.current = nextFilters;
    puzzleQueueRef.current = [];
    setReviewEntry(null);
    activeSnapshotRef.current = null;
    navigate('/puzzles');
    loadNextLivePuzzle({ playChime: true, filtersOverride: nextFilters });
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
    if (!currentPuzzle || hintLevel === 0 || status !== 'playing') return [];
    const expectedUci = currentPuzzle.solution[stepIndex];
    if (!expectedUci) return [];
    const from = expectedUci.slice(0, 2);
    const to = expectedUci.slice(2, 4);
    return hintLevel === 1 ? [from] : [from, to];
  }, [hintLevel, status, currentPuzzle, stepIndex]);

  function syncAttemptToDatabase(solved, puzzleOverride = null) {
    const targetPuzzle = puzzleOverride || currentPuzzle;
    if (!targetPuzzle) return 0;

    const optimisticDelta = calculateRatingDelta(
      userRating,
      targetPuzzle.rating,
      solved
    );
    const optimisticRating = applyRatingDelta(userRating, optimisticDelta);

    const nextBestRating = Math.max(bestRating, optimisticRating);
    const nextRatingHistory = [...ratingHistory, optimisticRating].slice(-60);
    const nextStats = solved
      ? {
          ...stats,
          solved: stats.solved + 1,
          streak: stats.streak + 1,
          bestStreak: Math.max(stats.bestStreak, stats.streak + 1)
        }
      : {
          ...stats,
          wrongSubmissions: stats.wrongSubmissions + 1,
          streak: 0
        };
    const nextAnalytics = {
      weeklyImprovement: analytics.weeklyImprovement + optimisticDelta,
      weeklyPuzzlesSolved: solved
        ? analytics.weeklyPuzzlesSolved + 1
        : analytics.weeklyPuzzlesSolved,
      monthlyPuzzlesSolved: solved
        ? analytics.monthlyPuzzlesSolved + 1
        : analytics.monthlyPuzzlesSolved
    };

    setUserRating(optimisticRating);
    setBestRating(nextBestRating);
    setRatingHistory(nextRatingHistory);
    setLastDelta(optimisticDelta);
    setStats(nextStats);
    setAnalytics(nextAnalytics);

    if (!userProfile) {
      const guestAttempt = {
        id: `guest-${Date.now()}-${Math.random()}`,
        puzzleId: targetPuzzle.id,
        puzzleRating: targetPuzzle.rating,
        solved,
        ratingDelta: optimisticDelta,
        attemptedAt: new Date().toISOString()
      };
      const nextHistory = [guestAttempt, ...puzzleHistory].slice(0, 50);
      setPuzzleHistory(nextHistory);
      saveGuestState({
        userRating: optimisticRating,
        bestRating: nextBestRating,
        ratingHistory: nextRatingHistory,
        puzzleHistory: nextHistory,
        stats: nextStats,
        analytics: nextAnalytics,
        seenIds: Array.from(sessionSeenRef.current).slice(-200)
      });
      if (!puzzleOverride) prefetchQueueInBackground(optimisticRating);
      return optimisticDelta;
    }

    recordMyAttempt({
      puzzleId: targetPuzzle.id,
      puzzleRating: targetPuzzle.rating,
      solved
    })
      .then((data) => {
        setDbStatus('connected');
        applyDashboardData(data);
        setLastDelta(data.delta);
        if (!puzzleOverride) prefetchQueueInBackground(data.user.currentRating);
      })
      .catch((err) => {
        if (err.status === 401) {
          handleLogout();
        } else {
          setDbStatus('offline');
        }
      });

    return optimisticDelta;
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
          const delta = syncAttemptToDatabase(true);
          const nextRating = applyRatingDelta(userRating, delta);
          setSessionLog((prev) => {
            if (prev.some((item) => item.puzzle.id === currentPuzzle.id)) {
              return prev;
            }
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
              text: `Puzzle solved! +${delta} rating — moving to next puzzle...`
            });
            const autoTimer = setTimeout(() => {
              loadNextLivePuzzle({ playChime: true, ratingOverride: nextRating });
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
        const delta = syncAttemptToDatabase(false);
        setFeedback({
          type: 'error',
          text: `${moveObj.san} is not the best move (${delta} rating). Try again!`
        });
      }

      const timerId = setTimeout(() => setWrongSquare(null), 650);
      timersRef.current.push(timerId);
    }
  }

  function handleInspectSessionPuzzle(entry) {
    if (!reviewEntry && currentPuzzle) {
      activeSnapshotRef.current = {
        puzzle: currentPuzzle,
        fen,
        stepIndex,
        moveHistorySan,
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
      text: `Reviewing #${entry.puzzle.id} (Elo ${entry.puzzle.rating}) — unrated.`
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
      setLastMove(snap.lastMove);
      setOrientation(snap.orientation);
      setStatus(snap.status);
      setFeedback(snap.feedback);
      setLastDelta(snap.lastDelta);
      setHintLevel(snap.hintLevel);
      setShowHintText(snap.showHintText);
      setWrongSquare(null);
    } else {
      loadNextLivePuzzle({ playChime: true });
    }
  }

  function handleNextPuzzle() {
    setReviewEntry(null);
    activeSnapshotRef.current = null;
    loadNextLivePuzzle({ playChime: true });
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

  function handleResetProgress() {
    clearTimers();
    if (!userProfile) {
      localStorage.removeItem(GUEST_STORAGE_KEY);
      const freshGuest = createDefaultGuestState();
      applyGuestState(freshGuest);
      puzzleQueueRef.current = [];
      timedPrefetchRef.current = { ramp: [], steady: [], ready: false };
      setSessionLog([]);
      prefetchQueueInBackground(INITIAL_RATING);
      prefetchTimedQueuesInBackground(INITIAL_RATING);
      return;
    }
    resetMyDashboard()
      .then((data) => {
        setDbStatus('connected');
        applyDashboardData(data);
        puzzleQueueRef.current = [];
        sessionSeenRef.current = new Set();
        setSessionLog([]);
        prefetchQueueInBackground(INITIAL_RATING);
      })
      .catch((err) => {
        if (err.status === 401) handleLogout();
      });
  }

  // Keyboard shortcuts on /puzzles (must stay above all early returns)
  useEffect(() => {
    if (currentPath !== '/puzzles') return;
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
  }, [currentPath, status, loadingPuzzle, fenHistory.length, viewPly, currentPuzzle]);

  const todaySolvedCount = useMemo(() => {
    const todayKey = new Date().toDateString();
    return puzzleHistory.filter(
      (item) =>
        item.solved &&
        item.attemptedAt &&
        new Date(item.attemptedAt).toDateString() === todayKey
    ).length;
  }, [puzzleHistory]);

  const dailyGoalPct = Math.min(100, Math.round((todaySolvedCount / dailyGoal) * 100));

  if (!authChecked) {
    return (
      <div className="auth-page">
        <div className="auth-loading">Loading TacticsBoard...</div>
      </div>
    );
  }

  if (currentPath === '/login' || currentPath === '/register') {
    const authMode = currentPath === '/register' ? 'register' : 'login';
    return (
      <AuthScreen
        key={authMode}
        initialMode={authMode}
        onAuthenticated={handleAuthenticated}
        onCancel={() => navigate('/')}
      />
    );
  }

  const totalAttempts = stats.solved + stats.wrongSubmissions;
  const accuracy =
    totalAttempts > 0 ? Math.round((stats.solved / totalAttempts) * 100) : 100;

  // ==================== TIMED TACTICS GAME ROUTES (/game/3, /game/5, /game/10) ====================
  if (
    currentPath === '/game/3' ||
    currentPath === '/game/5' ||
    currentPath === '/game/10'
  ) {
    const durationSeconds =
      currentPath === '/game/3' ? 180 : currentPath === '/game/5' ? 300 : 600;
    return (
      <TimedTacticsPage
        key={durationSeconds}
        userProfile={userProfile}
        userRating={userRating}
        durationSeconds={durationSeconds}
        formatStat={timedStats?.formats?.[durationSeconds] || null}
        onRunComplete={handleTimedRunComplete}
        initialRamp={timedPrefetchRef.current.ramp}
        initialSteady={timedPrefetchRef.current.steady}
        boardTheme={boardTheme}
        setBoardTheme={setBoardTheme}
        soundEnabled={soundEnabled}
        setSoundEnabled={setSoundEnabled}
        onBackToHome={() => navigate('/game')}
        onLogout={handleLogout}
        onOpenAuth={(mode) => navigate(mode === 'register' ? '/register' : '/login')}
      />
    );
  }

  // ==================== TIMED TACTICS HUB (/game) ====================
  if (currentPath === '/game') {
    return (
      <div className="app-shell">
        <Navbar
          currentPath={currentPath}
          onNavigate={navigate}
          userProfile={userProfile}
          dbStatus={dbStatus}
          onLogout={handleLogout}
        />
        <GameHubPage
          userRating={userRating}
          timedStats={timedStats}
          onStartMode={handleStartTimedGame}
        />
      </div>
    );
  }

  // ==================== ANALYTICS & STATS (/stats) ====================
  if (currentPath === '/stats') {
    return (
      <div className="app-shell">
        <Navbar
          currentPath={currentPath}
          onNavigate={navigate}
          userProfile={userProfile}
          dbStatus={dbStatus}
          onLogout={handleLogout}
        />
        <StatsPage
          userProfile={userProfile}
          userRating={userRating}
          bestRating={bestRating}
          ratingHistory={ratingHistory}
          puzzleHistory={puzzleHistory}
          stats={stats}
          analytics={analytics}
          timedStats={timedStats}
          onStartMode={handleStartTimedGame}
          onResetProgress={handleResetProgress}
        />
      </div>
    );
  }

  // ==================== LEADERBOARD (/leaderboard) ====================
  if (currentPath === '/leaderboard') {
    return (
      <div className="app-shell">
        <Navbar
          currentPath={currentPath}
          onNavigate={navigate}
          userProfile={userProfile}
          dbStatus={dbStatus}
          onLogout={handleLogout}
        />
        <LeaderboardPage userProfile={userProfile} onNavigate={navigate} />
      </div>
    );
  }

  // ==================== CHESS.COM PUZZLES PAGE (/chesscom) ====================
  if (currentPath === '/chesscom') {
    return (
      <ChessComPuzzlesPage
        userProfile={userProfile}
        userRating={userRating}
        streak={stats.streak}
        boardTheme={boardTheme}
        setBoardTheme={setBoardTheme}
        soundEnabled={soundEnabled}
        setSoundEnabled={setSoundEnabled}
        autoNext={autoNext}
        setAutoNext={setAutoNext}
        onRecordAttempt={(puzzleObj, solved) =>
          syncAttemptToDatabase(solved, puzzleObj)
        }
        onBackToHome={handleBackToHome}
        onLogout={handleLogout}
        onOpenAuth={(mode) =>
          navigate(mode === 'register' ? '/register' : '/login')
        }
      />
    );
  }

  // ==================== MAIN DASHBOARD PAGE (/) ====================
  if (currentPath === '/') {
    return (
      <div className="app-shell">
        <Navbar
          currentPath={currentPath}
          onNavigate={navigate}
          userProfile={userProfile}
          dbStatus={dbStatus}
          onLogout={handleLogout}
        />

        <section className="hero-cta-card">
          <div className="hero-cta-text">
            <span className="hero-eyebrow">
              {userProfile
                ? `WELCOME BACK, ${userProfile.username.toUpperCase()}`
                : 'GUEST MODE · START SOLVING INSTANTLY'}
            </span>
            <h2>Ready to sharpen your tactics?</h2>
            <p>
              Your next rated puzzles are pre-cached between{' '}
              <strong>{userRating}</strong> and{' '}
              <strong>{userRating + 150} Elo</strong> with zero repeats for
              instant loading.
            </p>
          </div>
          <div className="hero-cta-actions">
            <button
              type="button"
              className="btn-solve-hero"
              onClick={handleStartSolving}
            >
              <Play size={18} />
              <span>Lichess Puzzles</span>
            </button>
            <button
              type="button"
              className="btn-chesscom-hero"
              onClick={() => navigate('/chesscom')}
            >
              <Crown size={17} />
              <span>Chess.com Puzzles</span>
            </button>
            <button
              type="button"
              className="btn-daily-hero"
              onClick={handleStartDailyPuzzle}
            >
              <Sparkles size={16} />
              <span>Lichess Daily</span>
            </button>
          </div>
        </section>

        <section className="daily-goal-card">
          <div className="daily-goal-head">
            <div className="daily-goal-title">
              <Target size={16} className="goal-icon" />
              <div>
                <span className="card-label">DAILY TACTICS GOAL</span>
                <p className="daily-goal-sub">
                  <strong>{todaySolvedCount}</strong> / {dailyGoal} puzzles solved today
                  {todaySolvedCount >= dailyGoal ? ' — Goal completed!' : ''}
                </p>
              </div>
            </div>
            <div className="goal-target-pills" title="Change daily puzzle goal">
              {[5, 10, 20, 30].map((target) => (
                <button
                  key={target}
                  type="button"
                  className={`goal-pill ${dailyGoal === target ? 'active' : ''}`}
                  onClick={() => setDailyGoal(target)}
                >
                  {target}
                </button>
              ))}
            </div>
          </div>
          <div className="daily-goal-bar">
            <div
              className={`daily-goal-fill ${dailyGoalPct >= 100 ? 'complete' : ''}`}
              style={{ width: `${dailyGoalPct}%` }}
            />
          </div>
        </section>

        <section className="quick-themes-card">
          <div className="quick-themes-head">
            <span className="card-label">TRAIN BY THEME</span>
            <button
              type="button"
              className="link-inline"
              onClick={() => navigate('/puzzles')}
            >
              All 45+ Themes & Rating Filters →
            </button>
          </div>
          <div className="quick-themes-row">
            {QUICK_TRAIN_THEMES.map((t) => (
              <button
                key={t.key}
                type="button"
                className={`quick-theme-chip ${
                  puzzleFilters.themeEnabled && puzzleFilters.theme === t.key
                    ? 'active'
                    : ''
                }`}
                onClick={() => handleQuickTrainTheme(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </section>

        <section className="timed-launcher-card">
          <div className="timed-launcher-info">
            <div className="timed-launcher-badge">
              <Timer size={14} />
              <span>TIMED TACTICS GAME</span>
            </div>
            <h3>Race the clock — start basic, climb to your Elo</h3>
            <p>
              Every solve adds <strong>+5s</strong> · every wrong move deducts{' '}
              <strong>-2s</strong>. Puzzles ramp up non-decreasingly to{' '}
              <strong>{userRating}</strong>, then stay in{' '}
              <strong>
                {Math.max(400, userRating - 100)}–{userRating + 150} Elo
              </strong>
              .
            </p>
          </div>
          <div className="timed-mode-buttons">
            {[
              { label: '3:00', sub: 'Blitz', secs: 180 },
              { label: '5:00', sub: 'Rapid', secs: 300 },
              { label: '10:00', sub: 'Marathon', secs: 600 }
            ].map((mode) => (
              <button
                key={mode.secs}
                type="button"
                className="btn-timed-mode"
                onClick={() => handleStartTimedGame(mode.secs)}
              >
                <span className="timed-btn-time">{mode.label}</span>
                <span className="timed-btn-sub">{mode.sub}</span>
              </button>
            ))}
          </div>
        </section>

        <div className="home-grid">
          <div className="card rating-card">
            <div className="rating-header">
              <div>
                <span className="card-label">
                  {userProfile
                    ? `${userProfile.username.toUpperCase()}’S RATING`
                    : 'GUEST RATING'}
                </span>
                <div className="rating-number-row">
                  <span className="rating-value">{userRating}</span>
                  <span
                    className="tier-badge"
                    style={{
                      color: tier.color,
                      borderColor: `${tier.color}44`
                    }}
                  >
                    {tier.label}
                  </span>
                </div>
              </div>
              <div className="best-rating-box">
                <Trophy size={16} className="trophy-icon" />
                <div>
                  <span className="best-lbl">BEST</span>
                  <span className="best-val">{bestRating}</span>
                </div>
              </div>
            </div>

            <RatingChart history={ratingHistory} />

            <div className="stats-grid">
              <div className="stat-box">
                <span className="stat-val">{stats.solved}</span>
                <span className="stat-lbl">Solved</span>
              </div>
              <div className="stat-box">
                <span className="stat-val">{stats.wrongSubmissions}</span>
                <span className="stat-lbl">Misses</span>
              </div>
              <div className="stat-box">
                <span className="stat-val">{accuracy}%</span>
                <span className="stat-lbl">Accuracy</span>
              </div>
              <div className="stat-box">
                <span className="stat-val streak-val">
                  <Flame size={14} /> {stats.streak}
                </span>
                <span className="stat-lbl">Streak</span>
              </div>
            </div>

            <div className="analytics-strip">
              <div className="analytics-item">
                <span className="analytics-lbl">
                  <Calendar size={12} /> 7d Improvement
                </span>
                <span
                  className={`analytics-val ${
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
              </div>
              <div className="analytics-item">
                <span className="analytics-lbl">7d Solved</span>
                <span className="analytics-val">
                  {analytics.weeklyPuzzlesSolved}
                </span>
              </div>
              <div className="analytics-item">
                <span className="analytics-lbl">30d Solved</span>
                <span className="analytics-val">
                  {analytics.monthlyPuzzlesSolved}
                </span>
              </div>
            </div>

            <div className="home-reset-row">
              <button
                type="button"
                className="link-reset"
                onClick={handleResetProgress}
              >
                Reset rating back to {INITIAL_RATING}
              </button>
            </div>
          </div>

          <div className="card history-card">
            <div className="puzzle-card-head">
              <span className="card-label history-title">
                <History size={13} /> PUZZLE ID HISTORY
              </span>
              <span className="history-count">{puzzleHistory.length} recent</span>
            </div>

            {puzzleHistory.length === 0 ? (
              <p className="moves-empty">
                No puzzles attempted yet. Click “Solve Puzzle” above to start!
              </p>
            ) : (
              <div className="history-list home-history-list">
                {puzzleHistory.map((item) => (
                  <div key={item.id} className="history-row">
                    <div className="history-row-left">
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
                        {formatRelativeTime(item.attemptedAt)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== PAGE 2: ZERO-SCROLL PUZZLE PAGE ====================
  return (
    <div className="puzzle-viewport">
      <header className="puzzle-topbar">
        <div className="puzzle-topbar-left">
          <button
            type="button"
            className="btn-ghost btn-compact"
            onClick={handleBackToHome}
          >
            <ArrowLeft size={15} />
            <span>Dashboard</span>
          </button>

          <div className="profile-pill profile-pill-compact">
            <User size={13} />
            <span>{userProfile ? userProfile.username : 'Guest'}</span>
            <span className="profile-elo-sep">·</span>
            <span className="profile-elo-val">{userRating}</span>
          </div>

          <PuzzleFilterBar
            filters={puzzleFilters}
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
              onClick={handleLogout}
              title="Sign out"
            >
              <LogOut size={15} />
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn-ghost btn-compact"
                onClick={() => navigate('/login')}
              >
                <LogIn size={14} />
                <span>Login</span>
              </button>
              <button
                type="button"
                className="btn-auth-register btn-compact"
                onClick={() => navigate('/register')}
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
                !isViewingHistory
              }
              lastMove={displayedLastMove}
              hintSquares={isViewingHistory ? [] : hintSquares}
              wrongSquare={isViewingHistory ? null : wrongSquare}
              boardTheme={boardTheme}
              onMove={handlePlayerMove}
            />
            {loadingPuzzle && (
              <div className="board-loading-overlay">
                <Loader2 size={26} className="spin-icon" />
                <span>
                  Finding unseen puzzle
                  {puzzleFilters.themeEnabled && puzzleFilters.theme
                    ? ` (${getThemeMeta(puzzleFilters.theme)?.label || puzzleFilters.theme})`
                    : ''}{' '}
                  (
                  {puzzleFilters.ratingEnabled
                    ? `${puzzleFilters.minRating}–${puzzleFilters.maxRating}`
                    : `${userRating}–${userRating + 150}`}{' '}
                  Elo)...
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

          <div className="session-strip" aria-label="Session puzzles">
            <span className="session-strip-label">
              Session{sessionLog.length > 0 ? ` (${sessionLog.length})` : ''}
            </span>
            <div className="session-strip-row" ref={sessionStripRef}>
              {sessionLog.length === 0 ? (
                <span className="session-strip-empty">
                  Solved puzzles in this session will appear here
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
                      title={`#${entry.puzzle.id} · Elo ${entry.puzzle.rating} · ${entry.puzzle.title} — Click to review`}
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
                <span className="card-label">YOUR RATING</span>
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
                <span>{stats.streak}</span>
              </div>
            </div>

            <div className="target-band-note">
              {puzzleFilters.themeEnabled || puzzleFilters.ratingEnabled ? (
                <>
                  Active filter:{' '}
                  <strong>
                    {puzzleFilters.themeEnabled && puzzleFilters.theme
                      ? getThemeMeta(puzzleFilters.theme)?.label || puzzleFilters.theme
                      : 'All Themes'}
                  </strong>{' '}
                  ·{' '}
                  <strong>
                    {puzzleFilters.ratingEnabled
                      ? `${puzzleFilters.minRating}–${puzzleFilters.maxRating} Elo`
                      : `${userRating}–${userRating + 150} Elo`}
                  </strong>
                </>
              ) : (
                <>
                  Next puzzle band: <strong>{userRating} – {userRating + 150} Elo</strong>
                </>
              )}
            </div>
          </div>

          <div className="card compact-card puzzle-info-flex">
            <div className="puzzle-card-head">
              <span className="card-label">CURRENT PUZZLE</span>
              <button
                type="button"
                className="daily-btn"
                onClick={handleStartDailyPuzzle}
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
                  : 'Unrevealed Tactic'}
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
                    <span>Lichess</span>
                    <ExternalLink size={12} />
                  </a>
                )}
            </div>

            {currentPuzzle &&
              (status === 'solved' || status === 'revealed' || reviewEntry) && (
              <div className="theme-tags compact-tags">
                {currentPuzzle.themes.map((theme) => (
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
                    className="btn-secondary btn-span-2"
                    onClick={handleRetryPuzzle}
                    disabled={loadingPuzzle}
                  >
                    <RotateCcw size={15} />
                    <span>Replay Puzzle</span>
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
