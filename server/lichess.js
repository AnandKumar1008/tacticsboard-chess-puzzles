import { Chess } from 'chess.js';
import {
  countCachedPuzzlesInRange,
  findCachedPuzzlesInRange,
  saveCachedPuzzle
} from './db.js';

const LICHESS_BASE = 'https://lichess.org/api/puzzle';

const THEME_LABELS = {
  mateIn1: 'Mate in 1',
  mateIn2: 'Mate in 2',
  mateIn3: 'Mate in 3',
  mateIn4: 'Mate in 4',
  mateIn5: 'Mate in 5',
  backRankMate: 'Back Rank Mate',
  smotheredMate: 'Smothered Mate',
  arabianMate: 'Arabian Mate',
  anastasiaMate: 'Anastasia’s Mate',
  bodenMate: 'Boden’s Mate',
  fork: 'Fork',
  pin: 'Pin',
  skewer: 'Skewer',
  discoveredAttack: 'Discovered Attack',
  deflection: 'Deflection',
  attraction: 'Attraction',
  sacrifice: 'Sacrifice',
  promotion: 'Promotion',
  underPromotion: 'Underpromotion',
  endgame: 'Endgame',
  middlegame: 'Middlegame',
  opening: 'Opening',
  short: 'Short Tactic',
  long: 'Deep Calculation',
  crushing: 'Crushing',
  advantage: 'Winning Advantage',
  hangingPiece: 'Hanging Piece',
  trappedPiece: 'Trapped Piece',
  kingsideAttack: 'Kingside Attack',
  queensideAttack: 'Queenside Attack',
  doubleCheck: 'Double Check',
  quietMove: 'Quiet Move',
  zugzwang: 'Zugzwang'
};

function formatTheme(raw) {
  if (THEME_LABELS[raw]) return THEME_LABELS[raw];
  return raw
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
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

  const themes = (puzzle.themes || []).slice(0, 4).map(formatTheme);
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
export function triggerBackgroundWarmup(userRating, excludeIds = [], minStock = 10) {
  const minRating = userRating;
  const maxRating = userRating + 150;
  const primaryDiff = getCandidateDifficulties(userRating + 75)[0];

  if (activeWarmers.has(primaryDiff)) return;
  activeWarmers.add(primaryDiff);

  (async () => {
    try {
      const available = await countCachedPuzzlesInRange(minRating, maxRating, excludeIds);
      if (available >= minStock) return;

      const diffs = getCandidateDifficulties(userRating + 75);
      // Politely fetch up to 8 puzzles serially (Lichess prefers serial requests)
      for (let i = 0; i < 8; i++) {
        const diff = diffs[i < 6 ? 0 : 1];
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
      activeWarmers.delete(primaryDiff);
    }
  })().catch(() => {
    activeWarmers.delete(primaryDiff);
  });
}

/**
 * Returns up to `count` unseen puzzles strictly within [userRating, userRating + 150].
 * Pulls immediately from Neon cached_puzzles, tops up synchronously only if needed,
 * and triggers a non-blocking background warmer to keep the cache full.
 */
export async function fetchBatchRatedPuzzlesInRange({
  userRating = 1200,
  excludeIds = [],
  count = 5
} = {}) {
  const minRating = userRating;
  const maxRating = userRating + 150;
  const excludeSet = new Set(excludeIds);

  // 1. Grab as many matching unseen puzzles as possible from Neon cache right away
  const results = await findCachedPuzzlesInRange(
    minRating,
    maxRating,
    excludeIds,
    count
  );
  results.forEach((p) => excludeSet.add(p.id));

  // 2. If cache already has at least 1 puzzle, return immediately & warm the rest in the background!
  if (results.length > 0) {
    triggerBackgroundWarmup(userRating, Array.from(excludeSet), 10);
    return results;
  }

  // 3. Cold-start for this rating band: fetch from Lichess until we have at least 1-2 matches
  const difficulties = getCandidateDifficulties(userRating + 75);
  const maxAttempts = 8;

  for (let i = 0; i < maxAttempts && results.length < Math.min(count, 2); i++) {
    const diff = difficulties[i < 5 ? 0 : 1];
    try {
      const puzzle = await fetchSingleFromLichess(
        `${LICHESS_BASE}/next?difficulty=${encodeURIComponent(diff)}`
      );
      await saveCachedPuzzle(puzzle).catch(() => {});

      if (
        !excludeSet.has(puzzle.id) &&
        puzzle.rating >= minRating &&
        puzzle.rating <= maxRating
      ) {
        results.push(puzzle);
      }
      excludeSet.add(puzzle.id);
    } catch (err) {
      if (err.message.includes('429')) break;
    }
  }

  // Keep filling the cache in the background for subsequent instant clicks
  triggerBackgroundWarmup(userRating, Array.from(excludeSet), 10);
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

