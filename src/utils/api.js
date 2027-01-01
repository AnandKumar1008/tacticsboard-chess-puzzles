const TOKEN_KEY = 'tacticsboard_jwt_v1';

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearAuthToken() {
  localStorage.removeItem(TOKEN_KEY);
}

async function apiRequest(path, options = {}) {
  const token = getAuthToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function registerUser({ username, email, password }) {
  const data = await apiRequest('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, email, password })
  });
  if (data.token) setAuthToken(data.token);
  return data;
}

export async function loginUser({ email, password }) {
  const data = await apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password })
  });
  if (data.token) setAuthToken(data.token);
  return data;
}

export async function fetchMyDashboard() {
  return apiRequest('/api/me/dashboard');
}

export async function fetchPuzzleBatch(
  count = 5,
  excludeIds = [],
  rating = null,
  filters = null
) {
  const list = Array.isArray(excludeIds) ? excludeIds.filter(Boolean) : [];
  const params = new URLSearchParams({ count: String(count) });
  if (list.length > 0) params.set('exclude', list.join(','));
  if (typeof rating === 'number' && Number.isFinite(rating)) {
    params.set('rating', String(Math.round(rating)));
  }
  if (filters?.themeEnabled && filters?.theme) {
    params.set('theme', filters.theme);
  }
  if (filters?.ratingEnabled) {
    if (Number.isFinite(Number(filters.minRating))) {
      params.set('minRating', String(Math.round(Number(filters.minRating))));
    }
    if (Number.isFinite(Number(filters.maxRating))) {
      params.set('maxRating', String(Math.round(Number(filters.maxRating))));
    }
  }
  const data = await apiRequest(`/api/puzzles/batch?${params.toString()}`);
  return data.puzzles || [];
}

export async function fetchNextRatedPuzzle(
  excludeIds = [],
  rating = null,
  filters = null
) {
  const list = Array.isArray(excludeIds)
    ? excludeIds.filter(Boolean)
    : excludeIds
    ? [excludeIds]
    : [];
  const params = new URLSearchParams();
  if (list.length > 0) params.set('exclude', list.join(','));
  if (typeof rating === 'number' && Number.isFinite(rating)) {
    params.set('rating', String(Math.round(rating)));
  }
  if (filters?.themeEnabled && filters?.theme) {
    params.set('theme', filters.theme);
  }
  if (filters?.ratingEnabled) {
    if (Number.isFinite(Number(filters.minRating))) {
      params.set('minRating', String(Math.round(Number(filters.minRating))));
    }
    if (Number.isFinite(Number(filters.maxRating))) {
      params.set('maxRating', String(Math.round(Number(filters.maxRating))));
    }
  }
  const qs = params.toString() ? `?${params.toString()}` : '';
  return apiRequest(`/api/puzzles/next${qs}`);
}

export async function fetchDailyPuzzle() {
  return apiRequest('/api/puzzles/daily');
}

export async function fetchTimedPuzzleBatch({
  phase = 'init',
  count = 10,
  excludeIds = [],
  rating = null
} = {}) {
  const list = Array.isArray(excludeIds) ? excludeIds.filter(Boolean) : [];
  const params = new URLSearchParams({ phase, count: String(count) });
  if (list.length > 0) params.set('exclude', list.join(','));
  if (typeof rating === 'number' && Number.isFinite(rating)) {
    params.set('rating', String(Math.round(rating)));
  }
  return apiRequest(`/api/puzzles/timed-batch?${params.toString()}`);
}

export async function recordMyAttempt({ puzzleId, puzzleRating, solved }) {
  return apiRequest('/api/me/attempts', {
    method: 'POST',
    body: JSON.stringify({ puzzleId, puzzleRating, solved })
  });
}

export async function resetMyDashboard() {
  return apiRequest('/api/me/reset', { method: 'POST' });
}

export async function recordMyTimedRun({
  durationSeconds,
  solved,
  mistakes,
  accuracy,
  bestStreak,
  peakElo
}) {
  return apiRequest('/api/me/timed-runs', {
    method: 'POST',
    body: JSON.stringify({
      durationSeconds,
      solved,
      mistakes,
      accuracy,
      bestStreak,
      peakElo
    })
  });
}

export async function fetchLeaderboard() {
  return apiRequest('/api/leaderboard');
}

export async function fetchChessComPuzzleBatch(
  count = 5,
  excludeIds = [],
  rating = null,
  filters = null
) {
  const list = Array.isArray(excludeIds) ? excludeIds.filter(Boolean) : [];
  const params = new URLSearchParams({ count: String(count) });
  if (list.length > 0) params.set('exclude', list.join(','));
  if (typeof rating === 'number' && Number.isFinite(rating)) {
    params.set('rating', String(Math.round(rating)));
  }
  if (filters?.themeEnabled && filters?.theme) {
    params.set('theme', filters.theme);
  }
  if (filters?.ratingEnabled) {
    if (Number.isFinite(Number(filters.minRating))) {
      params.set('minRating', String(Math.round(Number(filters.minRating))));
    }
    if (Number.isFinite(Number(filters.maxRating))) {
      params.set('maxRating', String(Math.round(Number(filters.maxRating))));
    }
  }
  const data = await apiRequest(`/api/chesscom/puzzles/batch?${params.toString()}`);
  return data.puzzles || [];
}

export async function fetchChessComDailyPuzzle() {
  return apiRequest('/api/chesscom/puzzles/daily');
}

export async function calibrateChessComPuzzleRating({
  puzzleId,
  solved,
  playerRating
}) {
  return apiRequest('/api/chesscom/puzzles/calibrate', {
    method: 'POST',
    body: JSON.stringify({ puzzleId, solved, playerRating })
  });
}
