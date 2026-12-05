const USER_COLUMNS = 'id, username, password_hash';

/**
 * Data access for sign-in accounts (the `users` table). Usernames compare
 * case-insensitively; both databases also keep them unique regardless of case.
 *
 * @param {import('../config/database.js').SqlClient} db
 */
export function createUsersRepository(db) {
  async function findByUsername(username) {
    return db.get(`SELECT ${USER_COLUMNS} FROM users WHERE LOWER(username) = LOWER(?)`, [username]);
  }

  async function findById(id) {
    return db.get(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, [id]);
  }

  async function create({ username, passwordHash }) {
    return db.get(`INSERT INTO users (username, password_hash) VALUES (?, ?) RETURNING ${USER_COLUMNS}`, [
      username,
      passwordHash,
    ]);
  }

  async function updatePasswordHash(id, passwordHash, updatedAt) {
    await db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [passwordHash, updatedAt, id]);
  }

  async function count() {
    const row = await db.get('SELECT COUNT(*) AS count FROM users');
    return Number(row.count);
  }

  return { findByUsername, findById, create, updatePasswordHash, count };
}
