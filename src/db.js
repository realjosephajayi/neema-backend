// db.js — SQLite database layer using Node's built-in node:sqlite module.
// No native compilation required (unlike better-sqlite3), which makes
// deployment far more reliable across hosts.

const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

const DB_DIR = process.env.DB_DIR || path.join(__dirname, 'data');
const DB_PATH = path.join(DB_DIR, 'neema.db');

// Ensure the data directory exists (important on hosts with a mounted volume)
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const db = new DatabaseSync(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS waitlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT,
    country TEXT,
    interest TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )
`);

const insertStmt = db.prepare(`
  INSERT INTO waitlist (email, full_name, country, interest)
  VALUES (?, ?, ?, ?)
`);

const findByEmailStmt = db.prepare(`
  SELECT id FROM waitlist WHERE email = ?
`);

const countStmt = db.prepare(`
  SELECT COUNT(*) as count FROM waitlist
`);

const allStmt = db.prepare(`
  SELECT id, email, full_name, country, interest, created_at
  FROM waitlist
  ORDER BY created_at DESC
`);

/**
 * Add a new waitlist signup.
 * Returns { ok: true } on success, or { ok: false, reason: 'duplicate' } if
 * the email is already on the list.
 */
function addToWaitlist({ email, fullName, country, interest }) {
  const normalizedEmail = email.trim().toLowerCase();

  const existing = findByEmailStmt.get(normalizedEmail);
  if (existing) {
    return { ok: false, reason: 'duplicate' };
  }

  const info = insertStmt.run(normalizedEmail, fullName || null, country || null, interest || null);
  return { ok: true, id: info.lastInsertRowid };
}

function getWaitlistCount() {
  return countStmt.get().count;
}

function getAllWaitlistEntries() {
  return allStmt.all();
}

module.exports = {
  addToWaitlist,
  getWaitlistCount,
  getAllWaitlistEntries,
  _db: db, // exported for tests only
};
