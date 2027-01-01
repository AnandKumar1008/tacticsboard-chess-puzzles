import {
  countCachedPuzzlesInRange,
  findCachedPuzzlesInRange,
  saveCachedPuzzle
} from './db.js';
import {
  getThemeAliasesLower,
  puzzleMatchesTheme
} from '../src/data/themes.js';
import { analyzePuzzle, parseChessComPuzzlePgn } from './chesscomAnalyzer.js';

const CHESSCOM_BASE = 'https://api.chess.com/pub/puzzle';
const SOURCE_NAME = 'Chess.com';

const activeChessComWarmers = new Set();

function makeChessComId(data) {
  if (data.publish_time) {
    return `CC-${data.publish_time}`;
  }
  const slug = String(data.url || data.title || Date.now())
    .replace(/[^a-zA-Z0-9]+/g, '')
    .slice(-14);
  return `CC-${slug || Date.now()}`;
}

export function normalizeChessComPuzzle(data) {
  if (!data?.fen || !data?.pgn) {
    throw new Error('Malformed Chess.com puzzle payload');
  }

  const { solutionUci, verboseMoves } = parseChessComPuzzlePgn(data.fen, data.pgn);
  const { themes, estimatedRating } = analyzePuzzle(data.fen, verboseMoves);
  const primaryTheme = themes[0] || 'Tactical Combination';
  const cleanTitle = (data.title || primaryTheme).trim();

  return {
    id: makeChessComId(data),
    lichessId: null,
    title: cleanTitle,
    rating: estimatedRating,
    fen: data.fen,
    lastMove: null,
    solution: solutionUci,
    themes,
    hint: `Look for a ${primaryTheme.toLowerCase()} tactic.`,
    source: SOURCE_NAME,
    sourceUrl: data.url || 'https://www.chess.com/puzzles'
  };
}

async function fetchSingleFromChessCom(url) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent':
          'TacticsBoard-Chess-Trainer/1.0 (https://tacticsboard-chess-puzzles.onrender.com)'
      },
      signal: controller.signal
    });
    if (!res.ok) {
      throw new Error(`Chess.com API returned HTTP ${res.status}`);
    }
    const data = await res.json();
    return normalizeChessComPuzzle(data);
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function fetchDailyChessComPuzzle() {
  const puzzle = await fetchSingleFromChessCom(CHESSCOM_BASE);
  saveCachedPuzzle(puzzle).catch(() => {});
  return puzzle;
}

/**
 * Non-blocking background warmer: populates Neon cached_puzzles with analyzed
 * Chess.com puzzles (themes + estimated Elo) so filtered requests return instantly.
 */
export function triggerChessComWarmup(
  minRating,
  maxRating,
  excludeIds = [],
  minStock = 10,
  themeKey = null
) {
  const warmerKey = `cc:${themeKey || 'all'}:${Math.floor(minRating / 200)}`;
  if (activeChessComWarmers.has(warmerKey)) return;
  activeChessComWarmers.add(warmerKey);

  const themeAliases = themeKey ? getThemeAliasesLower(themeKey) : [];

  (async () => {
    try {
      const available = await countCachedPuzzlesInRange(
        minRating,
        maxRating,
        excludeIds,
        themeAliases,
        SOURCE_NAME
      );
      if (available >= minStock) return;

      // Polite serial requests (Chess.com PubAPI allows unlimited serial access)
      for (let i = 0; i < 8; i++) {
        try {
          const puzzle = await fetchSingleFromChessCom(`${CHESSCOM_BASE}/random`);
          await saveCachedPuzzle(puzzle).catch(() => {});
        } catch (err) {
          if (err.message.includes('429')) break;
        }
        await new Promise((r) => setTimeout(r, 150));
      }
    } finally {
      activeChessComWarmers.delete(warmerKey);
    }
  })().catch(() => {
    activeChessComWarmers.delete(warmerKey);
  });
}

/**
 * Returns up to `count` unseen Chess.com puzzles strictly matching [minRating, maxRating]
 * and optional `themeKey` (using analyzed themes + estimated/crowdsourced Elo).
 */
export async function fetchBatchChessComPuzzles({
  minRating = 400,
  maxRating = 3000,
  excludeIds = [],
  count = 5,
  themeKey = null,
  hasStrictFilter = false
} = {}) {
  const themeAliases = themeKey ? getThemeAliasesLower(themeKey) : [];
  const excludeSet = new Set(excludeIds);

  // 1. Pull matching Chess.com puzzles from Neon cache immediately
  const results = await findCachedPuzzlesInRange(
    minRating,
    maxRating,
    excludeIds,
    count,
    themeAliases,
    SOURCE_NAME
  );
  results.forEach((p) => excludeSet.add(p.id));

  if (results.length > 0) {
    triggerChessComWarmup(minRating, maxRating, Array.from(excludeSet), 10, themeKey);
    return results;
  }

  // 2. Cold start: fetch fresh random puzzles from Chess.com PubAPI, analyze & cache each one
  const maxAttempts = hasStrictFilter ? 14 : 6;
  for (let i = 0; i < maxAttempts && results.length < Math.min(count, 2); i++) {
    try {
      const puzzle = await fetchSingleFromChessCom(`${CHESSCOM_BASE}/random`);
      await saveCachedPuzzle(puzzle).catch(() => {});

      if (
        !excludeSet.has(puzzle.id) &&
        puzzle.rating >= minRating &&
        puzzle.rating <= maxRating &&
        puzzleMatchesTheme(puzzle, themeKey)
      ) {
        results.push(puzzle);
      }
      excludeSet.add(puzzle.id);
    } catch (err) {
      if (err.message.includes('429')) break;
    }
    await new Promise((r) => setTimeout(r, 120));
  }

  triggerChessComWarmup(minRating, maxRating, Array.from(excludeSet), 10, themeKey);
  return results;
}
