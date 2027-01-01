import { fetchRatedLichessPuzzleInRange } from './lichess.js';
import { pool } from './db.js';

async function main() {
  try {
    const p1 = await fetchRatedLichessPuzzleInRange({ userRating: 1200, excludeIds: [] });
    console.log('Range [1200, 1350] puzzle 1:', p1 ? { id: p1.id, rating: p1.rating, source: p1.source } : null);
    if (p1) {
      const p2 = await fetchRatedLichessPuzzleInRange({ userRating: 1200, excludeIds: [p1.id] });
      console.log('Range [1200, 1350] puzzle 2 (no repeat):', p2 ? { id: p2.id, rating: p2.rating, different: p2.id !== p1.id } : null);
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Range test failed:', err);
  process.exit(1);
});
