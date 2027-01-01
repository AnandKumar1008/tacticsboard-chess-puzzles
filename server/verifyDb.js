import {
  createUser,
  findUserByEmail,
  getUserDashboardById,
  initDatabase,
  pool
} from './db.js';
import { hashPassword, signToken, verifyPassword, verifyToken } from './auth.js';

const testUsername = 'SmokeTesterAuth';
const testEmail = 'smoketester_auth@example.com';
const testPassword = 'securePassword123';

async function main() {
  try {
    await initDatabase();

    // Clean up if a prior run left this user
    await pool.query('DELETE FROM users WHERE LOWER(email) = LOWER($1)', [testEmail]);

    // 1. Register user
    const passwordHash = hashPassword(testPassword);
    const created = await createUser({
      username: testUsername,
      email: testEmail,
      passwordHash
    });

    // 2. Login lookup by email & password verification
    const fetched = await findUserByEmail(testEmail);
    const passOk = verifyPassword(testPassword, fetched.password_hash);
    const badPassOk = verifyPassword('wrongpass', fetched.password_hash);

    // 3. JWT sign & verify
    const token = signToken({ userId: created.id, username: created.username, email: created.email });
    const decoded = verifyToken(token);

    // 4. Dashboard read
    const dash = await getUserDashboardById(created.id);

    if (!passOk || badPassOk || decoded?.userId !== created.id || dash.user.username !== testUsername) {
      throw new Error('Auth verification assertions failed');
    }

    console.log(
      'Auth & DB verification passed:',
      JSON.stringify({
        username: dash.user.username,
        email: dash.user.email,
        currentRating: dash.user.currentRating,
        bestRating: dash.user.bestRating,
        passwordVerified: passOk,
        jwtVerified: Boolean(decoded)
      })
    );
  } finally {
    await pool.query('DELETE FROM users WHERE LOWER(email) = LOWER($1)', [testEmail]);
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Auth & DB verification failed:', err);
  process.exit(1);
});
