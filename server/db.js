// Uses Postgres when DATABASE_URL is set, otherwise a local SQLite file.

const path = require('path');
const fs = require('fs');

const COLUMNS = `id, name, contact, message, category, urgency, summary,
  suggested_reply, status, triage_source, error_note, created_at`;

async function createPostgres(url) {
  const { Pool } = require('pg');
  const pool = new Pool({
    connectionString: url,
    ssl: process.env.PGSSL === 'disable' ? false : { rejectUnauthorized: false },
  });

  await pool.query(`
    CREATE TABLE IF NOT EXISTS inquiries (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      contact TEXT NOT NULL,
      message TEXT NOT NULL,
      category TEXT NOT NULL,
      urgency TEXT NOT NULL,
      summary TEXT,
      suggested_reply TEXT,
      status TEXT NOT NULL DEFAULT 'New',
      triage_source TEXT NOT NULL DEFAULT 'llm',
      error_note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);

  return {
    kind: 'postgres',
    async insert(r) {
      const { rows } = await pool.query(
        `INSERT INTO inquiries (name, contact, message, category, urgency, summary,
           suggested_reply, status, triage_source, error_note)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'New',$8,$9) RETURNING ${COLUMNS}`,
        [r.name, r.contact, r.message, r.category, r.urgency, r.summary,
         r.suggested_reply, r.triage_source, r.error_note]
      );
      return rows[0];
    },
    async list(status) {
      const { rows } = status
        ? await pool.query(`SELECT ${COLUMNS} FROM inquiries WHERE status=$1 ORDER BY id DESC`, [status])
        : await pool.query(`SELECT ${COLUMNS} FROM inquiries ORDER BY id DESC`);
      return rows;
    },
    async updateStatus(id, status) {
      const { rows } = await pool.query(
        `UPDATE inquiries SET status=$1 WHERE id=$2 RETURNING ${COLUMNS}`, [status, id]);
      return rows[0] || null;
    },
    async close() { await pool.end(); },
  };
}

async function createSqlite(file) {
  const { DatabaseSync } = require('node:sqlite');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS inquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      contact TEXT NOT NULL,
      message TEXT NOT NULL,
      category TEXT NOT NULL,
      urgency TEXT NOT NULL,
      summary TEXT,
      suggested_reply TEXT,
      status TEXT NOT NULL DEFAULT 'New',
      triage_source TEXT NOT NULL DEFAULT 'llm',
      error_note TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )`);

  return {
    kind: 'sqlite',
    async insert(r) {
      return db.prepare(
        `INSERT INTO inquiries (name, contact, message, category, urgency, summary,
           suggested_reply, status, triage_source, error_note)
         VALUES (?,?,?,?,?,?,?,'New',?,?) RETURNING ${COLUMNS}`
      ).get(r.name, r.contact, r.message, r.category, r.urgency, r.summary,
            r.suggested_reply, r.triage_source, r.error_note);
    },
    async list(status) {
      return status
        ? db.prepare(`SELECT ${COLUMNS} FROM inquiries WHERE status=? ORDER BY id DESC`).all(status)
        : db.prepare(`SELECT ${COLUMNS} FROM inquiries ORDER BY id DESC`).all();
    },
    async updateStatus(id, status) {
      return db.prepare(
        `UPDATE inquiries SET status=? WHERE id=? RETURNING ${COLUMNS}`
      ).get(status, id) || null;
    },
    async close() { db.close(); },
  };
}

async function createDb() {
  if (process.env.DATABASE_URL) return createPostgres(process.env.DATABASE_URL);
  const file = process.env.SQLITE_PATH || path.join(__dirname, '..', 'data', 'triage.db');
  return createSqlite(file);
}

module.exports = { createDb };
