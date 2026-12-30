import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readdirSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'

export const DATA = process.env.DATA_DIR ?? './data'
mkdirSync(join(DATA, 'backup'), { recursive: true })
mkdirSync(join(DATA, 'tts'), { recursive: true })

export const db = new DatabaseSync(join(DATA, 'game.db'))
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS children (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, nikud TEXT NOT NULL DEFAULT '', animal TEXT NOT NULL, stage TEXT NOT NULL,
  gender TEXT NOT NULL, limit_min INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, label TEXT NOT NULL, created TEXT NOT NULL, seen TEXT NOT NULL, parent_until INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY, child_id INTEGER NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  type TEXT NOT NULL, game TEXT NOT NULL, key TEXT NOT NULL DEFAULT '', ok INTEGER NOT NULL DEFAULT 0, n INTEGER NOT NULL DEFAULT 0,
  at INTEGER NOT NULL, day TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_child ON events(child_id, type, at);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`)

export const getSetting = (k: string) => (db.prepare('SELECT value FROM settings WHERE key = ?').get(k) as { value: string } | undefined)?.value
export const setSetting = (k: string, v: string) =>
  void db.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, v)

const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: process.env.TIME_ZONE ?? 'Asia/Jerusalem' })
export const dayOf = (ms: number) => fmt.format(ms)

/** עותק אחד ליום, 14 אחרונים נשמרים */
export function backup(now = Date.now()) {
  const dir = join(DATA, 'backup'), file = join(dir, `game-${dayOf(now)}.db`)
  if (existsSync(file)) return
  db.prepare('VACUUM INTO ?').run(file)
  readdirSync(dir).filter((f) => /^game-.*\.db$/.test(f)).sort().slice(0, -14).forEach((f) => rmSync(join(dir, f)))
}
