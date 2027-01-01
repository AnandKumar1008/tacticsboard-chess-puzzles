/**
 * Standard Elo rating calculation tailored for chess puzzle training.
 * - Correct solve increases user rating based on puzzle difficulty vs. user rating.
 * - Every wrong submission immediately decreases user rating.
 */

export const INITIAL_RATING = 1200;
export const MIN_RATING = 400;
export const MAX_RATING = 3000;

export function expectedScore(userRating, puzzleRating) {
  return 1 / (1 + Math.pow(10, (puzzleRating - userRating) / 400));
}

export function calculateRatingDelta(userRating, puzzleRating, isCorrect, kFactor = 32) {
  const expected = expectedScore(userRating, puzzleRating);
  const actual = isCorrect ? 1 : 0;
  let delta = Math.round(kFactor * (actual - expected));

  // Ensure every correct solve gives at least +4 and every wrong submission subtracts at least -4
  if (isCorrect) {
    delta = Math.max(4, delta);
  } else {
    delta = Math.min(-4, delta);
  }
  return delta;
}

export function applyRatingDelta(currentRating, delta) {
  return Math.max(MIN_RATING, Math.min(MAX_RATING, currentRating + delta));
}

/**
 * Selects the best next puzzle matched to the user's current rating.
 * Prioritizes unsolved puzzles closest to userRating, avoiding the current/recent puzzle.
 */
export function selectPuzzleForRating(puzzles, userRating, solvedIds = [], lastPuzzleId = null) {
  const solvedSet = new Set(solvedIds);
  const unseen = puzzles.filter((p) => !solvedSet.has(p.id) && p.id !== lastPuzzleId);

  const pool =
    unseen.length > 0
      ? unseen
      : puzzles.filter((p) => p.id !== lastPuzzleId);

  if (pool.length === 0) return puzzles[0];

  // Sort by rating proximity to the user
  const sorted = [...pool].sort(
    (a, b) => Math.abs(a.rating - userRating) - Math.abs(b.rating - userRating)
  );

  // Pick randomly among the closest 3 candidates so puzzles feel fresh while staying rating-matched
  const topCandidates = sorted.slice(0, Math.min(3, sorted.length));
  return topCandidates[Math.floor(Math.random() * topCandidates.length)];
}

export function getRatingTier(rating) {
  if (rating < 900) return { label: 'Beginner', color: '#94a3b8' };
  if (rating < 1200) return { label: 'Novice', color: '#38bdf8' };
  if (rating < 1500) return { label: 'Club Player', color: '#34d399' };
  if (rating < 1800) return { label: 'Tactician', color: '#f59e0b' };
  if (rating < 2050) return { label: 'Candidate Master', color: '#f97316' };
  return { label: 'Master', color: '#c084fc' };
}
