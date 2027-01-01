import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config();

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveDatabaseUrl() {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  const configPath = path.join(__dirname, 'db.config.json');
  if (fs.existsSync(configPath)) {
    const cfg = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    if (cfg.databaseUrl) return cfg.databaseUrl;
  }
  throw new Error(
    'Database connection string not found. Set DATABASE_URL in .env or server/db.config.json.'
  );
}

export const pool = new Pool({
  connectionString: resolveDatabaseUrl(),
  ssl: { rejectUnauthorized: false }
});

export async function initDatabase() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf-8');
  await pool.query(sql);
}

export async function findUserByEmail(email) {
  const res = await pool.query(
    `SELECT * FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
    [email.trim()]
  );
  return res.rows[0] || null;
}

export async function findUserByUsername(username) {
  const res = await pool.query(
    `SELECT * FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1`,
    [username.trim()]
  );
  return res.rows[0] || null;
}

export async function createUser({ username, email, passwordHash }) {
  const res = await pool.query(
    `INSERT INTO users (username, email, password_hash)
     VALUES ($1, $2, $3)
     RETURNING id, username, email, current_rating, best_rating, puzzles_solved,
               wrong_submissions, current_streak, best_streak, created_at`,
    [username.trim(), email.trim().toLowerCase(), passwordHash]
  );
  return res.rows[0];
}

export async function getSeenPuzzleIds(userId) {
  const res = await pool.query(
    `SELECT DISTINCT puzzle_id FROM puzzle_attempts WHERE user_id = $1`,
    [userId]
  );
  return res.rows.map((r) => r.puzzle_id);
}

export async function saveCachedPuzzle(puzzle) {
  await pool.query(
    `INSERT INTO cached_puzzles
       (id, lichess_id, title, rating, fen, last_move_from, last_move_to, solution, themes, hint, source, source_url)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11, $12)
     ON CONFLICT (id) DO NOTHING`,
    [
      puzzle.id,
      puzzle.lichessId || null,
      puzzle.title,
      puzzle.rating,
      puzzle.fen,
      puzzle.lastMove?.from || null,
      puzzle.lastMove?.to || null,
      JSON.stringify(puzzle.solution),
      JSON.stringify(puzzle.themes || []),
      puzzle.hint || '',
      puzzle.source || 'Lichess',
      puzzle.sourceUrl || null
    ]
  );
}

function mapCachedRow(row) {
  return {
    id: row.id,
    lichessId: row.lichess_id,
    title: row.title,
    rating: row.rating,
    fen: row.fen,
    lastMove:
      row.last_move_from && row.last_move_to
        ? { from: row.last_move_from, to: row.last_move_to }
        : null,
    solution: row.solution,
    themes: row.themes,
    hint: row.hint,
    source: row.source,
    sourceUrl: row.source_url
  };
}

export async function findCachedPuzzlesInRange(
  minRating,
  maxRating,
  excludeIds = [],
  limit = 5
) {
  const res = await pool.query(
    `SELECT *
     FROM cached_puzzles
     WHERE rating >= $1
       AND rating <= $2
       AND NOT (id = ANY($3::text[]))
     ORDER BY RANDOM()
     LIMIT $4`,
    [minRating, maxRating, excludeIds, limit]
  );
  return res.rows.map(mapCachedRow);
}

export async function findCachedPuzzlesSortedAsc(
  minRating,
  maxRating,
  excludeIds = [],
  limit = 20
) {
  const res = await pool.query(
    `SELECT *
     FROM cached_puzzles
     WHERE rating >= $1
       AND rating <= $2
       AND NOT (id = ANY($3::text[]))
     ORDER BY rating ASC, RANDOM()
     LIMIT $4`,
    [minRating, maxRating, excludeIds, limit]
  );
  return res.rows.map(mapCachedRow);
}

export async function findCachedPuzzleInRange(minRating, maxRating, excludeIds = []) {
  const list = await findCachedPuzzlesInRange(minRating, maxRating, excludeIds, 1);
  return list[0] || null;
}

export async function countCachedPuzzlesInRange(minRating, maxRating, excludeIds = []) {
  const res = await pool.query(
    `SELECT COUNT(*)::int AS cnt
     FROM cached_puzzles
     WHERE rating >= $1
       AND rating <= $2
       AND NOT (id = ANY($3::text[]))`,
    [minRating, maxRating, excludeIds]
  );
  return res.rows[0]?.cnt ?? 0;
}

/**
 * Fetches full authenticated user profile + weekly/monthly analytics + puzzle ID history.
 * Never auto-creates users — profiles are created strictly during registration.
 */
export async function getUserDashboardById(userId) {
  const userRes = await pool.query(
    `SELECT id, username, email, current_rating, best_rating, puzzles_solved,
            wrong_submissions, current_streak, best_streak, created_at, updated_at
     FROM users
     WHERE id = $1`,
    [userId]
  );

  if (userRes.rows.length === 0) {
    return null;
  }

  const user = userRes.rows[0];

  const metricsRes = await pool.query(
    `SELECT
       COUNT(*) FILTER (WHERE solved = TRUE AND attempted_at >= NOW() - INTERVAL '7 days')::int AS weekly_puzzles_solved,
       COUNT(*) FILTER (WHERE solved = TRUE AND attempted_at >= NOW() - INTERVAL '30 days')::int AS monthly_puzzles_solved,
       COALESCE(SUM(rating_delta) FILTER (WHERE attempted_at >= NOW() - INTERVAL '7 days'), 0)::int AS weekly_improvement
     FROM puzzle_attempts
     WHERE user_id = $1`,
    [user.id]
  );

  const historyRes = await pool.query(
    `SELECT id, puzzle_id, puzzle_rating, solved, rating_before, rating_after, rating_delta, attempted_at
     FROM puzzle_attempts
     WHERE user_id = $1
     ORDER BY attempted_at DESC, id DESC
     LIMIT 30`,
    [user.id]
  );

  const solvedIdsRes = await pool.query(
    `SELECT DISTINCT puzzle_id
     FROM puzzle_attempts
     WHERE user_id = $1 AND solved = TRUE`,
    [user.id]
  );

  const trajectoryRes = await pool.query(
    `SELECT rating_before, rating_after
     FROM (
       SELECT id, rating_before, rating_after, attempted_at
       FROM puzzle_attempts
       WHERE user_id = $1
       ORDER BY attempted_at DESC, id DESC
       LIMIT 20
     ) sub
     ORDER BY attempted_at ASC, id ASC`,
    [user.id]
  );

  const metrics = metricsRes.rows[0];
  const ratingHistory =
    trajectoryRes.rows.length > 0
      ? [
          trajectoryRes.rows[0].rating_before,
          ...trajectoryRes.rows.map((r) => r.rating_after)
        ]
      : [user.current_rating];

  return {
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      currentRating: user.current_rating,
      bestRating: user.best_rating,
      puzzlesSolved: user.puzzles_solved,
      wrongSubmissions: user.wrong_submissions,
      streak: user.current_streak,
      bestStreak: user.best_streak
    },
    analytics: {
      weeklyImprovement: metrics.weekly_improvement,
      weeklyPuzzlesSolved: metrics.weekly_puzzles_solved,
      monthlyPuzzlesSolved: metrics.monthly_puzzles_solved
    },
    solvedIds: solvedIdsRes.rows.map((r) => r.puzzle_id),
    puzzleHistory: historyRes.rows.map((r) => ({
      id: r.id,
      puzzleId: r.puzzle_id,
      puzzleRating: r.puzzle_rating,
      solved: r.solved,
      ratingBefore: r.rating_before,
      ratingAfter: r.rating_after,
      ratingDelta: r.rating_delta,
      attemptedAt: r.attempted_at
    })),
    ratingHistory
  };
}
