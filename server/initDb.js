import { initDatabase, pool } from './db.js';

async function main() {
  try {
    await initDatabase();
    const res = await pool.query(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public'
       ORDER BY table_name`
    );
    console.log('Database initialized successfully. Tables:', res.rows.map((r) => r.table_name));
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Failed to initialize database:', err);
  process.exit(1);
});
