import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import {
  createUser,
  findCachedPuzzlesInRange,
  findCachedPuzzlesSortedAsc,
  findUserByEmail,
  findUserByUsername,
  getLeaderboard,
  getSeenPuzzleIds,
  getTimedStatsForUser,
  getUserDashboardById,
  initDatabase,
  pool,
  recordTimedRun,
  updateCachedPuzzleRating
} from './db.js';
import {
  hashPassword,
  optionalAuth,
  requireAuth,
  signToken,
  verifyPassword
} from './auth.js';
import {
  fetchBatchRatedPuzzlesInRange,
  fetchDailyLichessPuzzle,
  triggerBackgroundWarmup,
  triggerTimedWarmup
} from './lichess.js';
import {
  fetchBatchChessComPuzzles,
  fetchDailyChessComPuzzle
} from './chesscom.js';
import { PUZZLES } from '../src/data/puzzles.js';
import { THEME_BY_KEY, puzzleMatchesTheme } from '../src/data/themes.js';
import {
  INITIAL_RATING,
  applyRatingDelta,
  calculateRatingDelta
} from '../src/utils/elo.js';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.use(cors());
app.use(express.json());

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseGuestRating(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return INITIAL_RATING;
  return Math.max(400, Math.min(3000, Math.round(n)));
}

function parseFilterOptions(query = {}) {
  const rawTheme = typeof query.theme === 'string' ? query.theme.trim() : '';
  const themeKey = rawTheme && THEME_BY_KEY[rawTheme] ? rawTheme : null;

  const rawMin =
    query.minRating !== undefined && query.minRating !== ''
      ? Number(query.minRating)
      : null;
  const rawMax =
    query.maxRating !== undefined && query.maxRating !== ''
      ? Number(query.maxRating)
      : null;
  const hasCustomRating =
    (rawMin !== null && Number.isFinite(rawMin)) ||
    (rawMax !== null && Number.isFinite(rawMax));

  let customMin = null;
  let customMax = null;
  if (hasCustomRating) {
    customMin =
      rawMin !== null && Number.isFinite(rawMin)
        ? Math.max(400, Math.min(3000, Math.round(rawMin)))
        : 400;
    customMax =
      rawMax !== null && Number.isFinite(rawMax)
        ? Math.max(400, Math.min(3000, Math.round(rawMax)))
        : 3000;
    if (customMin > customMax) {
      [customMin, customMax] = [customMax, customMin];
    }
  }

  return { themeKey, hasCustomRating, customMin, customMax };
}

async function buildBatchForUser(
  userId,
  rawExclude = '',
  requestedCount = 5,
  guestRating = INITIAL_RATING,
  filterQuery = {}
) {
  let userRating = parseGuestRating(guestRating);
  let dbSeenIds = [];
  if (userId) {
    const dashboard = await getUserDashboardById(userId);
    userRating = dashboard?.user?.currentRating ?? INITIAL_RATING;
    dbSeenIds = await getSeenPuzzleIds(userId);
  }

  const { themeKey, hasCustomRating, customMin, customMax } =
    parseFilterOptions(filterQuery);
  const minRating = hasCustomRating ? customMin : userRating;
  const maxRating = hasCustomRating ? customMax : userRating + 150;
  const count = Math.max(1, Math.min(10, Number(requestedCount) || 5));

  const queryExclude =
    typeof rawExclude === 'string'
      ? rawExclude
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
  const excludeIds = Array.from(new Set([...dbSeenIds, ...queryExclude]));
  const excludeSet = new Set(excludeIds);

  // 1. Live Lichess + Neon cached_puzzles strictly matching [minRating, maxRating] + themeKey
  const puzzles = await fetchBatchRatedPuzzlesInRange({
    userRating,
    minRating,
    maxRating,
    excludeIds,
    count,
    themeKey
  });
  puzzles.forEach((p) => excludeSet.add(p.id));

  // 2. Top up with local curated puzzles strictly matching [minRating, maxRating] + themeKey
  if (puzzles.length < count) {
    const localInBand = PUZZLES.filter(
      (p) =>
        !excludeSet.has(p.id) &&
        p.rating >= minRating &&
        p.rating <= maxRating &&
        puzzleMatchesTheme(p, themeKey)
    );
    for (const p of localInBand) {
      if (puzzles.length >= count) break;
      puzzles.push({ ...p, source: 'Curated', lastMove: null });
      excludeSet.add(p.id);
    }
  }

  // 3. Only widen if NO custom rating or theme filter is active
  if (puzzles.length === 0 && !hasCustomRating && !themeKey) {
    const widerCached = await findCachedPuzzlesInRange(
      minRating,
      minRating + 350,
      Array.from(excludeSet),
      count
    );
    widerCached.forEach((p) => {
      puzzles.push(p);
      excludeSet.add(p.id);
    });
  }

  if (puzzles.length === 0 && !hasCustomRating && !themeKey) {
    const localHigher = PUZZLES.filter(
      (p) => !excludeSet.has(p.id) && p.rating >= minRating
    ).sort((a, b) => a.rating - b.rating);
    if (localHigher.length > 0) {
      puzzles.push({ ...localHigher[0], source: 'Curated', lastMove: null });
    }
  }

  return puzzles;
}

// Health check
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// Register a new user profile (username + email + password)
app.post('/api/auth/register', async (req, res) => {
  try {
    const username = (req.body.username || '').trim();
    const email = (req.body.email || '').trim().toLowerCase();
    const password = req.body.password || '';

    if (username.length < 2 || username.length > 32) {
      return res
        .status(400)
        .json({ error: 'Username must be between 2 and 32 characters.' });
    }
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (password.length < 6) {
      return res
        .status(400)
        .json({ error: 'Password must be at least 6 characters.' });
    }

    const existingEmail = await findUserByEmail(email);
    if (existingEmail) {
      return res
        .status(409)
        .json({ error: 'An account with this email already exists.' });
    }

    const existingUsername = await findUserByUsername(username);
    if (existingUsername) {
      return res
        .status(409)
        .json({ error: 'That username is already taken. Try another one.' });
    }

    const passwordHash = hashPassword(password);
    const created = await createUser({ username, email, passwordHash });
    const token = signToken({
      userId: created.id,
      username: created.username,
      email: created.email
    });
    const dashboard = await getUserDashboardById(created.id);

    // Start warming puzzles in Neon immediately so "Solve Puzzle" is instant
    triggerBackgroundWarmup(dashboard.user.currentRating, [], 10);

    res.status(201).json({ token, ...dashboard });
  } catch (err) {
    console.error('POST /api/auth/register error:', err);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

// Login with email + password
app.post('/api/auth/login', async (req, res) => {
  try {
    const email = (req.body.email || '').trim().toLowerCase();
    const password = req.body.password || '';

    if (!EMAIL_RE.test(email) || !password) {
      return res
        .status(400)
        .json({ error: 'Please enter your email address and password.' });
    }

    const user = await findUserByEmail(email);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signToken({
      userId: user.id,
      username: user.username,
      email: user.email
    });
    const dashboard = await getUserDashboardById(user.id);

    // Start warming puzzles in Neon immediately on login
    const seen = await getSeenPuzzleIds(user.id);
    triggerBackgroundWarmup(dashboard.user.currentRating, seen, 10);

    res.json({ token, ...dashboard });
  } catch (err) {
    console.error('POST /api/auth/login error:', err);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

// Fetch a batch of unseen puzzles strictly in [currentRating, currentRating + 150]
app.get('/api/puzzles/batch', optionalAuth, async (req, res) => {
  try {
    const puzzles = await buildBatchForUser(
      req.auth?.userId || null,
      req.query.exclude,
      req.query.count || 5,
      req.query.rating,
      req.query
    );
    res.json({ puzzles });
  } catch (err) {
    console.error('GET /api/puzzles/batch error:', err);
    res.status(500).json({ error: 'Failed to prefetch puzzles' });
  }
});

// Fetch a single unseen puzzle strictly matching rating/theme filters
app.get('/api/puzzles/next', optionalAuth, async (req, res) => {
  try {
    const puzzles = await buildBatchForUser(
      req.auth?.userId || null,
      req.query.exclude,
      1,
      req.query.rating,
      req.query
    );
    if (puzzles.length === 0) {
      return res.status(404).json({
        error: 'No unseen puzzles matched your filter. Try widening the rating range or clearing the filter.'
      });
    }
    res.json(puzzles[0]);
  } catch (err) {
    console.error('GET /api/puzzles/next error:', err);
    res.status(500).json({ error: 'Failed to load next puzzle' });
  }
});

// Fetch today's official Lichess Daily Puzzle
app.get('/api/puzzles/daily', optionalAuth, async (_req, res) => {
  try {
    const puzzle = await fetchDailyLichessPuzzle();
    res.json(puzzle);
  } catch (err) {
    console.error('GET /api/puzzles/daily error:', err.message);
    res.status(502).json({ error: 'Could not reach Lichess Daily Puzzle API.' });
  }
});

// ==================== CHESS.COM PUZZLES API ROUTES ====================
app.get('/api/chesscom/puzzles/batch', optionalAuth, async (req, res) => {
  try {
    let dbSeenIds = [];
    if (req.auth?.userId) {
      dbSeenIds = await getSeenPuzzleIds(req.auth.userId);
    }
    const { themeKey, hasCustomRating, customMin, customMax } =
      parseFilterOptions(req.query);
    const minRating = hasCustomRating ? customMin : 400;
    const maxRating = hasCustomRating ? customMax : 3000;
    const count = Math.max(1, Math.min(10, Number(req.query.count) || 5));

    const queryExclude =
      typeof req.query.exclude === 'string'
        ? req.query.exclude
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    const excludeIds = Array.from(new Set([...dbSeenIds, ...queryExclude]));

    const puzzles = await fetchBatchChessComPuzzles({
      minRating,
      maxRating,
      excludeIds,
      count,
      themeKey,
      hasStrictFilter: Boolean(themeKey || hasCustomRating)
    });
    res.json({ puzzles });
  } catch (err) {
    console.error('GET /api/chesscom/puzzles/batch error:', err);
    res.status(500).json({ error: 'Failed to load Chess.com puzzles' });
  }
});

app.get('/api/chesscom/puzzles/daily', optionalAuth, async (_req, res) => {
  try {
    const puzzle = await fetchDailyChessComPuzzle();
    res.json(puzzle);
  } catch (err) {
    console.error('GET /api/chesscom/puzzles/daily error:', err.message);
    res.status(502).json({ error: 'Could not reach Chess.com Daily Puzzle API.' });
  }
});

app.post('/api/chesscom/puzzles/calibrate', optionalAuth, async (req, res) => {
  try {
    const { puzzleId, solved, playerRating } = req.body || {};
    if (!puzzleId || typeof solved !== 'boolean') {
      return res.status(400).json({ error: 'puzzleId and solved are required' });
    }
    const nextRating = await updateCachedPuzzleRating(
      String(puzzleId),
      solved,
      parseGuestRating(playerRating)
    );
    res.json({ puzzleId, nextRating });
  } catch (err) {
    console.error('POST /api/chesscom/puzzles/calibrate error:', err);
    res.status(500).json({ error: 'Failed to calibrate puzzle rating' });
  }
});

// Prefetch Timed Tactics puzzles:
// - rampPuzzles: basic Elo (~600+) strictly non-decreasing up to userRating
// - steadyPuzzles: strictly within [userRating - 100, userRating + 150]
app.get('/api/puzzles/timed-batch', optionalAuth, async (req, res) => {
  try {
    let userRating = parseGuestRating(req.query.rating);
    if (req.auth?.userId) {
      const dashboard = await getUserDashboardById(req.auth.userId);
      userRating = dashboard?.user?.currentRating ?? INITIAL_RATING;
    }
    const phase = req.query.phase === 'steady' ? 'steady' : 'init';
    const count = Math.max(4, Math.min(20, Number(req.query.count) || 10));

    const queryExclude =
      typeof req.query.exclude === 'string'
        ? req.query.exclude
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    const excludeSet = new Set(queryExclude);

    const steadyMin = Math.max(400, userRating - 100);
    const steadyMax = userRating + 150;

    let rampPuzzles = [];
    if (phase === 'init' && userRating > 700) {
      // Gather basic-to-userRating puzzles from Neon cache + curated set
      const cachedAsc = await findCachedPuzzlesSortedAsc(
        500,
        userRating - 1,
        Array.from(excludeSet),
        24
      );
      const localAsc = PUZZLES.filter(
        (p) => !excludeSet.has(p.id) && p.rating < userRating
      ).map((p) => ({ ...p, source: 'Curated', lastMove: null }));

      const combined = [...cachedAsc, ...localAsc].sort(
        (a, b) => a.rating - b.rating
      );

      // Build a smooth non-decreasing ladder of ~8 puzzles stepping up toward userRating
      const deduped = [];
      const seenRamp = new Set();
      for (const p of combined) {
        if (!seenRamp.has(p.id)) {
          deduped.push(p);
          seenRamp.add(p.id);
        }
      }

      if (deduped.length <= 8) {
        rampPuzzles = deduped;
      } else {
        const targetSteps = 8;
        const stepSize = (deduped.length - 1) / (targetSteps - 1);
        for (let i = 0; i < targetSteps; i++) {
          const idx = Math.round(i * stepSize);
          const pick = deduped[idx];
          if (
            pick &&
            (rampPuzzles.length === 0 ||
              pick.rating >= rampPuzzles[rampPuzzles.length - 1].rating) &&
            !rampPuzzles.some((r) => r.id === pick.id)
          ) {
            rampPuzzles.push(pick);
          }
        }
      }
      rampPuzzles.forEach((p) => excludeSet.add(p.id));
    }

    // Gather steady-zone puzzles strictly in [userRating - 100, userRating + 150]
    let steadyPuzzles = await findCachedPuzzlesInRange(
      steadyMin,
      steadyMax,
      Array.from(excludeSet),
      count
    );
    steadyPuzzles.forEach((p) => excludeSet.add(p.id));

    if (steadyPuzzles.length < count) {
      const localSteady = PUZZLES.filter(
        (p) =>
          !excludeSet.has(p.id) &&
          p.rating >= steadyMin &&
          p.rating <= steadyMax
      )
        .sort(() => Math.random() - 0.5)
        .map((p) => ({ ...p, source: 'Curated', lastMove: null }));

      for (const p of localSteady) {
        if (steadyPuzzles.length >= count) break;
        steadyPuzzles.push(p);
        excludeSet.add(p.id);
      }
    }

    if (steadyPuzzles.length < 3) {
      const liveExtras = await fetchBatchRatedPuzzlesInRange({
        userRating: Math.max(400, userRating - 50),
        excludeIds: Array.from(excludeSet),
        count: 4
      });
      for (const p of liveExtras) {
        if (
          !excludeSet.has(p.id) &&
          p.rating >= steadyMin &&
          p.rating <= steadyMax
        ) {
          steadyPuzzles.push(p);
          excludeSet.add(p.id);
        }
      }
    }

    // Keep warming Neon cache in the background for zero wait time
    triggerTimedWarmup(userRating, Array.from(excludeSet));

    res.json({
      userRating,
      steadyRange: [steadyMin, steadyMax],
      rampPuzzles,
      steadyPuzzles
    });
  } catch (err) {
    console.error('GET /api/puzzles/timed-batch error:', err);
    res.status(500).json({ error: 'Failed to prefetch timed puzzles' });
  }
});

// Fetch logged-in user's profile + weekly/monthly analytics + puzzle ID history
app.get('/api/me/dashboard', requireAuth, async (req, res) => {
  try {
    const dashboard = await getUserDashboardById(req.auth.userId);
    if (!dashboard) {
      return res.status(404).json({ error: 'User profile not found.' });
    }
    const seen = await getSeenPuzzleIds(req.auth.userId);
    triggerBackgroundWarmup(dashboard.user.currentRating, seen, 10);
    res.json(dashboard);
  } catch (err) {
    console.error('GET /api/me/dashboard error:', err);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

// Record a puzzle attempt for the logged-in user
app.post('/api/me/attempts', requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    const { puzzleId, puzzleRating, solved } = req.body;
    if (!puzzleId || typeof puzzleRating !== 'number' || typeof solved !== 'boolean') {
      return res.status(400).json({
        error: 'puzzleId (string), puzzleRating (number), and solved (boolean) are required'
      });
    }

    await client.query('BEGIN');

    const userRes = await client.query(
      `SELECT * FROM users WHERE id = $1 FOR UPDATE`,
      [req.auth.userId]
    );
    if (userRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'User not found.' });
    }

    const user = userRes.rows[0];
    const ratingBefore = user.current_rating;
    const delta = calculateRatingDelta(ratingBefore, puzzleRating, solved);
    const ratingAfter = applyRatingDelta(ratingBefore, delta);
    const bestRating = Math.max(user.best_rating, ratingAfter);
    const puzzlesSolved = solved ? user.puzzles_solved + 1 : user.puzzles_solved;
    const wrongSubmissions = solved ? user.wrong_submissions : user.wrong_submissions + 1;
    const currentStreak = solved ? user.current_streak + 1 : 0;
    const bestStreak = Math.max(user.best_streak, currentStreak);

    await client.query(
      `UPDATE users
       SET current_rating = $1,
           best_rating = $2,
           puzzles_solved = $3,
           wrong_submissions = $4,
           current_streak = $5,
           best_streak = $6,
           updated_at = NOW()
       WHERE id = $7`,
      [ratingAfter, bestRating, puzzlesSolved, wrongSubmissions, currentStreak, bestStreak, user.id]
    );

    await client.query(
      `INSERT INTO puzzle_attempts
         (user_id, puzzle_id, puzzle_rating, solved, rating_before, rating_after, rating_delta)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [user.id, puzzleId, puzzleRating, solved, ratingBefore, ratingAfter, delta]
    );

    await client.query('COMMIT');

    const dashboard = await getUserDashboardById(user.id);
    const seen = await getSeenPuzzleIds(user.id);
    triggerBackgroundWarmup(dashboard.user.currentRating, seen, 10);

    res.json({ delta, ...dashboard });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /api/me/attempts error:', err);
    res.status(500).json({ error: 'Failed to record puzzle attempt' });
  } finally {
    client.release();
  }
});

// Reset the logged-in user's rating & attempt history
app.post('/api/me/reset', requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query('DELETE FROM puzzle_attempts WHERE user_id = $1', [
      req.auth.userId
    ]);
    await client.query(
      `UPDATE users
       SET current_rating = $1,
           best_rating = $1,
           puzzles_solved = 0,
           wrong_submissions = 0,
           current_streak = 0,
           best_streak = 0,
           updated_at = NOW()
       WHERE id = $2`,
      [INITIAL_RATING, req.auth.userId]
    );

    await client.query('COMMIT');

    const dashboard = await getUserDashboardById(req.auth.userId);
    triggerBackgroundWarmup(INITIAL_RATING, [], 10);
    res.json(dashboard);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /api/me/reset error:', err);
    res.status(500).json({ error: 'Failed to reset progress' });
  } finally {
    client.release();
  }
});

// Record a completed Timed Tactics run (3:00, 5:00, or 10:00)
app.post('/api/me/timed-runs', requireAuth, async (req, res) => {
  try {
    const durationSeconds = Number(req.body.durationSeconds);
    if (![180, 300, 600].includes(durationSeconds)) {
      return res.status(400).json({ error: 'durationSeconds must be 180, 300, or 600' });
    }
    const solved = Math.max(0, Math.round(Number(req.body.solved) || 0));
    const mistakes = Math.max(0, Math.round(Number(req.body.mistakes) || 0));
    const accuracy = Math.max(0, Math.min(100, Math.round(Number(req.body.accuracy) || 0)));
    const bestStreak = Math.max(0, Math.round(Number(req.body.bestStreak) || 0));
    const peakElo = Math.max(0, Math.round(Number(req.body.peakElo) || 0));

    const timedStats = await recordTimedRun({
      userId: req.auth.userId,
      durationSeconds,
      solved,
      mistakes,
      accuracy,
      bestStreak,
      peakElo
    });
    res.status(201).json(timedStats);
  } catch (err) {
    console.error('POST /api/me/timed-runs error:', err);
    res.status(500).json({ error: 'Failed to save timed run' });
  }
});

app.get('/api/me/timed-stats', requireAuth, async (req, res) => {
  try {
    const timedStats = await getTimedStatsForUser(req.auth.userId);
    res.json(timedStats);
  } catch (err) {
    console.error('GET /api/me/timed-stats error:', err);
    res.status(500).json({ error: 'Failed to load timed stats' });
  }
});

// Public leaderboard (Rated Elo + Timed Tactics per-format high scores)
app.get('/api/leaderboard', async (_req, res) => {
  try {
    const data = await getLeaderboard();
    res.json(data);
  } catch (err) {
    console.error('GET /api/leaderboard error:', err);
    res.status(500).json({ error: 'Failed to load leaderboard' });
  }
});

// Serve the built React frontend in production (single-service deployment)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

initDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`TacticsBoard API server running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Database initialization failed:', err);
    process.exit(1);
  });
