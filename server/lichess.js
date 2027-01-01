import { Chess } from 'chess.js';
import {
  countCachedPuzzlesInRange,
  findCachedPuzzlesInRange,
  saveCachedPuzzle
} from './db.js';
import {
  THEME_LABEL_MAP,
  getThemeAliasesLower,
  puzzleMatchesTheme
} from '../src/data/themes.js';

const LICHESS_BASE = 'https://lichess.org/api/puzzle';

const EXTRA_THEME_LABELS = {
  short: 'Short Tactic',
  long: 'Deep Calculation',
  oneMove: 'One-Move Tactic',
  veryLong: 'Very Long Calculation',
  master: 'Master Game',
  masterVsMaster: 'Master vs Master',
  superGM: 'Super GM Game'
};

function formatTheme(raw) {
  if (THEME_LABEL_MAP[raw]) return THEME_LABEL_MAP[raw];
  if (EXTRA_THEME_LABELS[raw]) return EXTRA_THEME_LABELS[raw];
  return raw
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
}

function buildLichessNextUrl(diff, themeKey = null) {
  const params = new URLSearchParams({ difficulty: diff });
  if (themeKey) {
    params.set('angle', themeKey);
  }
  return `${LICHESS_BASE}/next?${params.toString()}`;
}

function getCandidateDifficulties(targetMid) {
  const bands = [
    { name: 'easiest', center: 950 },
    { name: 'easier', center: 1250 },
    { name: 'normal', center: 1500 },
    { name: 'harder', center: 1800 },
    { name: 'hardest', center: 2100 }
  ];
  return bands
    .sort((a, b) => Math.abs(a.center - targetMid) - Math.abs(b.center - targetMid))
    .map((b) => b.name);
}

export function normalizeLichessPuzzle(data) {
  if (!data?.game?.pgn || !data?.puzzle?.solution?.length) {
    throw new Error('Malformed Lichess puzzle payload');
  }

  const { game, puzzle } = data;
  const chess = new Chess();

  const tokens = game.pgn
    .replace(/\{[^}]*\}/g, ' ')
    .split(/\s+/)
    .filter(
      (tok) =>
        tok &&
        !/^\d+\.+$/.test(tok) &&
        !['*', '1-0', '0-1', '1/2-1/2'].includes(tok)
    );

  const targetPlies =
    typeof puzzle.initialPly === 'number'
      ? Math.min(tokens.length, puzzle.initialPly + 1)
      : tokens.length;

  let setupMove = null;
  for (let i = 0; i < targetPlies; i++) {
    const mv = chess.move(tokens[i]);
    if (!mv) {
      throw new Error(`Failed to replay Lichess PGN move "${tokens[i]}" at ply ${i}`);
    }
    setupMove = mv;
  }

  const startFen = chess.fen();

  const validator = new Chess(startFen);
  for (const uci of puzzle.solution) {
    const mv = validator.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4] || undefined
    });
    if (!mv) {
      throw new Error(`Solution move "${uci}" is illegal on parsed FEN`);
    }
  }

  const themes = Array.from(new Set((puzzle.themes || []).map(formatTheme)));
  const primaryTheme = themes[0] || 'Tactical Combination';

  return {
    id: `LC-${puzzle.id}`,
    lichessId: puzzle.id,
    title: primaryTheme,
    rating: puzzle.rating || 1500,
    fen: startFen,
    lastMove: setupMove ? { from: setupMove.from, to: setupMove.to } : null,
    solution: puzzle.solution,
    themes,
    hint: `Look for a ${primaryTheme.toLowerCase()} tactic.`,
    source: 'Lichess',
    sourceUrl: `https://lichess.org/training/${puzzle.id}`
  };
}

async function fetchSingleFromLichess(url) {
  const headers = {
    Accept: 'application/json',
    'User-Agent': 'TacticsBoard-Chess-Trainer/1.0'
  };

  if (process.env.LICHESS_API_TOKEN) {
    headers.Authorization = `Bearer ${process.env.LICHESS_API_TOKEN}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Lichess API returned HTTP ${res.status}`);
    }
    const data = await res.json();
    return normalizeLichessPuzzle(data);
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function fetchDailyLichessPuzzle() {
  const puzzle = await fetchSingleFromLichess(`${LICHESS_BASE}/daily`);
  saveCachedPuzzle(puzzle).catch(() => {});
  return puzzle;
}

// Track active background warmers per difficulty band so we don't spam Lichess
const activeWarmers = new Set();

/**
 * Non-blocking background warmer: ensures Neon cached_puzzles has plenty of puzzles
 * around [userRating, userRating + 150] so future batch requests return in < 10ms.
 */
export function triggerBackgroundWarmup(
  userRatingOrMin,
  excludeIds = [],
  minStock = 10,
  { maxRating = null, themeKey = null } = {}
) {
  const minRating = userRatingOrMin;
  const resolvedMax = maxRating ?? userRatingOrMin + 150;
  const midRating = Math.round((minRating + resolvedMax) / 2);
  const primaryDiff = getCandidateDifficulties(midRating)[0];
  const warmerKey = `${primaryDiff}:${themeKey || 'all'}`;
  const themeAliases = themeKey ? getThemeAliasesLower(themeKey) : [];

  if (activeWarmers.has(warmerKey)) return;
  activeWarmers.add(warmerKey);

  (async () => {
    try {
      const available = await countCachedPuzzlesInRange(
        minRating,
        resolvedMax,
        excludeIds,
        themeAliases,
        'Lichess'
      );
      if (available >= minStock) return;

      const diffs = getCandidateDifficulties(midRating);
      // Politely fetch up to 8 puzzles serially (Lichess prefers serial requests)
      for (let i = 0; i < 8; i++) {
        const diff = diffs[i < 6 ? 0 : 1];
        try {
          const puzzle = await fetchSingleFromLichess(
            buildLichessNextUrl(diff, themeKey)
          );
          await saveCachedPuzzle(puzzle).catch(() => {});
        } catch (err) {
          if (err.message.includes('429')) break;
        }
        await new Promise((r) => setTimeout(r, 120));
      }
    } finally {
      activeWarmers.delete(warmerKey);
    }
  })().catch(() => {
    activeWarmers.delete(warmerKey);
  });
}

/**
 * Returns up to `count` unseen puzzles strictly within [minRating, maxRating]
 * and (when `themeKey` is set) matching that tactical theme.
 */
export async function fetchBatchRatedPuzzlesInRange({
  userRating = 1200,
  minRating = null,
  maxRating = null,
  excludeIds = [],
  count = 5,
  themeKey = null
} = {}) {
  const effectiveMin = minRating ?? userRating;
  const effectiveMax = maxRating ?? userRating + 150;
  const midRating = Math.round((effectiveMin + effectiveMax) / 2);
  const themeAliases = themeKey ? getThemeAliasesLower(themeKey) : [];
  const excludeSet = new Set(excludeIds);

  // 1. Grab as many matching unseen puzzles as possible from Neon cache right away
  const results = await findCachedPuzzlesInRange(
    effectiveMin,
    effectiveMax,
    excludeIds,
    count,
    themeAliases,
    'Lichess'
  );
  results.forEach((p) => excludeSet.add(p.id));

  // 2. If cache already has at least 1 puzzle, return immediately & warm the rest in the background!
  if (results.length > 0) {
    triggerBackgroundWarmup(effectiveMin, Array.from(excludeSet), 10, {
      maxRating: effectiveMax,
      themeKey
    });
    return results;
  }

  // 3. Cold-start for this filter/rating band: fetch from Lichess until we have 1-2 strict matches
  const difficulties = getCandidateDifficulties(midRating);
  const maxAttempts = themeKey ? 12 : 8;

  for (let i = 0; i < maxAttempts && results.length < Math.min(count, 2); i++) {
    const diff = difficulties[i < 6 ? 0 : i < 10 ? 1 : 2] || difficulties[0];
    try {
      const puzzle = await fetchSingleFromLichess(
        buildLichessNextUrl(diff, themeKey)
      );
      await saveCachedPuzzle(puzzle).catch(() => {});

      if (
        !excludeSet.has(puzzle.id) &&
        puzzle.rating >= effectiveMin &&
        puzzle.rating <= effectiveMax &&
        puzzleMatchesTheme(puzzle, themeKey)
      ) {
        results.push(puzzle);
      }
      excludeSet.add(puzzle.id);
    } catch (err) {
      if (err.message.includes('429')) break;
    }
  }

  // Keep filling the cache in the background for subsequent instant clicks
  triggerBackgroundWarmup(effectiveMin, Array.from(excludeSet), 10, {
    maxRating: effectiveMax,
    themeKey
  });
  return results;
}

export async function fetchRatedLichessPuzzleInRange({
  userRating = 1200,
  excludeIds = []
} = {}) {
  const batch = await fetchBatchRatedPuzzlesInRange({
    userRating,
    excludeIds,
    count: 1
  });
  return batch[0] || null;
}

/**
 * Warms Neon cached_puzzles for Timed Tactics steady zone [userRating - 100, userRating + 150].
 */
export function triggerTimedWarmup(userRating, excludeIds = []) {
  const steadyMin = Math.max(400, userRating - 100);
  const steadyMax = userRating + 150;
  const key = `timed-${Math.floor(userRating / 150)}`;
  if (activeWarmers.has(key)) return;
  activeWarmers.add(key);

  (async () => {
    try {
      const availableSteady = await countCachedPuzzlesInRange(
        steadyMin,
        steadyMax,
        excludeIds
      );
      if (availableSteady >= 16) return;

      const diffs = getCandidateDifficulties(userRating + 25);
      for (let i = 0; i < 8; i++) {
        const diff = diffs[i < 5 ? 0 : 1];
        try {
          const puzzle = await fetchSingleFromLichess(
            `${LICHESS_BASE}/next?difficulty=${encodeURIComponent(diff)}`
          );
          await saveCachedPuzzle(puzzle).catch(() => {});
        } catch (err) {
          if (err.message.includes('429')) break;
        }
        await new Promise((r) => setTimeout(r, 120));
      }
    } finally {
      activeWarmers.delete(key);
    }
  })().catch(() => {
    activeWarmers.delete(key);
  });
}

