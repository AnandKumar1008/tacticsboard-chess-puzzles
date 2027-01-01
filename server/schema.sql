-- TacticsBoard PostgreSQL Schema (Neon)

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username VARCHAR(64) UNIQUE NOT NULL,
  email VARCHAR(255) UNIQUE,
  password_hash TEXT,
  current_rating INTEGER NOT NULL DEFAULT 1200,
  best_rating INTEGER NOT NULL DEFAULT 1200,
  puzzles_solved INTEGER NOT NULL DEFAULT 0,
  wrong_submissions INTEGER NOT NULL DEFAULT 0,
  current_streak INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure auth columns exist on databases created before auth was added
ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
  ON users (LOWER(email))
  WHERE email IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower
  ON users (LOWER(username));

CREATE TABLE IF NOT EXISTS puzzle_attempts (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  puzzle_id VARCHAR(32) NOT NULL,
  puzzle_rating INTEGER NOT NULL,
  solved BOOLEAN NOT NULL,
  rating_before INTEGER NOT NULL,
  rating_after INTEGER NOT NULL,
  rating_delta INTEGER NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_puzzle_attempts_user_time
  ON puzzle_attempts (user_id, attempted_at DESC);

CREATE INDEX IF NOT EXISTS idx_puzzle_attempts_user_puzzle
  ON puzzle_attempts (user_id, puzzle_id);

-- Persistent cache of fetched Lichess puzzles for instant rating-band queries
CREATE TABLE IF NOT EXISTS cached_puzzles (
  id VARCHAR(32) PRIMARY KEY,
  lichess_id VARCHAR(32),
  title VARCHAR(128) NOT NULL,
  rating INTEGER NOT NULL,
  fen TEXT NOT NULL,
  last_move_from VARCHAR(4),
  last_move_to VARCHAR(4),
  solution JSONB NOT NULL,
  themes JSONB NOT NULL,
  hint TEXT NOT NULL,
  source VARCHAR(32) NOT NULL DEFAULT 'Lichess',
  source_url TEXT,
  cached_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cached_puzzles_rating
  ON cached_puzzles (rating);

-- Timed Tactics run history for per-format statistics (3:00, 5:00, 10:00)
CREATE TABLE IF NOT EXISTS timed_runs (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  duration_seconds INTEGER NOT NULL,
  solved INTEGER NOT NULL DEFAULT 0,
  mistakes INTEGER NOT NULL DEFAULT 0,
  accuracy INTEGER NOT NULL DEFAULT 100,
  best_streak INTEGER NOT NULL DEFAULT 0,
  peak_elo INTEGER NOT NULL DEFAULT 0,
  played_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_timed_runs_user_mode
  ON timed_runs (user_id, duration_seconds, played_at DESC);

CREATE INDEX IF NOT EXISTS idx_timed_runs_mode_score
  ON timed_runs (duration_seconds, solved DESC, peak_elo DESC);
