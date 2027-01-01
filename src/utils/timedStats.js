const GUEST_TIMED_RUNS_KEY = 'tacticsboard_guest_timed_v1';

export const TIMED_MODES = [
  {
    secs: 180,
    slug: '3',
    label: '3:00',
    name: 'Blitz',
    tagline: 'Fast-paced 3-minute tactical sprint',
    accent: '#f59e0b'
  },
  {
    secs: 300,
    slug: '5',
    label: '5:00',
    name: 'Rapid',
    tagline: 'Balanced 5-minute calculation run',
    accent: '#38bdf8'
  },
  {
    secs: 600,
    slug: '10',
    label: '10:00',
    name: 'Marathon',
    tagline: 'Deep 10-minute tactical endurance',
    accent: '#a78bfa'
  }
];

export function emptyFormatStat() {
  return {
    bestScore: 0,
    todayBest: 0,
    avgScore: 0,
    bestStreak: 0,
    peakElo: 0,
    avgAccuracy: 0,
    totalRuns: 0,
    totalSolved: 0
  };
}

export function createEmptyTimedStats() {
  return {
    formats: {
      180: emptyFormatStat(),
      300: emptyFormatStat(),
      600: emptyFormatStat()
    },
    recentRuns: []
  };
}

export function computeTimedStatsFromRuns(runs = []) {
  const todayStr = new Date().toDateString();
  const buckets = { 180: [], 300: [], 600: [] };

  for (const run of runs) {
    if (buckets[run.durationSeconds]) {
      buckets[run.durationSeconds].push(run);
    }
  }

  const formats = {};
  for (const secs of [180, 300, 600]) {
    const list = buckets[secs];
    if (list.length === 0) {
      formats[secs] = emptyFormatStat();
      continue;
    }
    const todayList = list.filter(
      (r) => new Date(r.playedAt).toDateString() === todayStr
    );
    const totalSolved = list.reduce((sum, r) => sum + (r.solved || 0), 0);
    const totalAcc = list.reduce((sum, r) => sum + (r.accuracy || 0), 0);
    formats[secs] = {
      bestScore: Math.max(...list.map((r) => r.solved || 0)),
      todayBest:
        todayList.length > 0
          ? Math.max(...todayList.map((r) => r.solved || 0))
          : 0,
      avgScore: Math.round(totalSolved / list.length),
      bestStreak: Math.max(...list.map((r) => r.bestStreak || 0)),
      peakElo: Math.max(...list.map((r) => r.peakElo || 0)),
      avgAccuracy: Math.round(totalAcc / list.length),
      totalRuns: list.length,
      totalSolved
    };
  }

  return {
    formats,
    recentRuns: [...runs]
      .sort((a, b) => new Date(b.playedAt) - new Date(a.playedAt))
      .slice(0, 20)
  };
}

export function loadGuestTimedRuns() {
  try {
    const raw = localStorage.getItem(GUEST_TIMED_RUNS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGuestTimedRun(run) {
  const existing = loadGuestTimedRuns();
  const next = [
    {
      id: `gt-${Date.now()}-${Math.random()}`,
      ...run,
      playedAt: new Date().toISOString()
    },
    ...existing
  ].slice(0, 100);
  try {
    localStorage.setItem(GUEST_TIMED_RUNS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return computeTimedStatsFromRuns(next);
}

export function clearGuestTimedRuns() {
  localStorage.removeItem(GUEST_TIMED_RUNS_KEY);
  return createEmptyTimedStats();
}

export function getModeMeta(durationSeconds) {
  return (
    TIMED_MODES.find((m) => m.secs === Number(durationSeconds)) || TIMED_MODES[0]
  );
}
