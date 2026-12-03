/**
 * Data access for sign-in accounts (the `users` table). Usernames compare
 * case-insensitively because the column is declared COLLATE NOCASE.
 */
export function createUsersRepository(db) {
  function findByUsername(username) {
    return db.prepare('SELECT id, username, password_hash FROM users WHERE username = ?').get(username) ?? null;
  }

  function findById(id) {
    return db.prepare('SELECT id, username, password_hash FROM users WHERE id = ?').get(id) ?? null;
  }

  function create({ username, passwordHash }) {
    const result = db
      .prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)')
      .run(username, passwordHash);
    return findById(Number(result.lastInsertRowid));
  }

  function updatePasswordHash(id, passwordHash, updatedAt) {
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(passwordHash, updatedAt, id);
  }

  function count() {
    return db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  }

  return { findByUsername, findById, create, updatePasswordHash, count };
}
