import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { config } from "./config";

export type DB = Database.Database;

/**
 * Migrações incrementais. Cada item é aplicado uma única vez (controle via PRAGMA user_version).
 * Nunca altere uma migração já publicada: adicione uma nova ao final.
 */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_login_at TEXT
  );

  CREATE TABLE media (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('image','video')),
    original_name TEXT NOT NULL,
    file_name TEXT NOT NULL UNIQUE,
    thumb_file_name TEXT,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    width INTEGER,
    height INTEGER,
    duration_sec REAL,
    checksum TEXT NOT NULL,
    alt_text TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '',
    created_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL
  );
  CREATE INDEX idx_media_checksum ON media(checksum);

  CREATE TABLE posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL CHECK (type IN ('image','carousel','reel')),
    title TEXT NOT NULL DEFAULT '',
    caption TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK (status IN ('draft','pending_approval','scheduled','publishing','published','failed','rejected')),
    scheduled_at TEXT,
    share_to_feed INTEGER NOT NULL DEFAULT 1,
    approved_by INTEGER REFERENCES users(id),
    approved_at TEXT,
    rejection_reason TEXT,
    created_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    published_at TEXT,
    ig_media_id TEXT UNIQUE,
    ig_permalink TEXT,
    ig_container_id TEXT,
    content_hash TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    next_retry_at TEXT,
    last_error TEXT,
    locked_at TEXT
  );
  CREATE INDEX idx_posts_status_sched ON posts(status, scheduled_at);
  CREATE INDEX idx_posts_hash ON posts(content_hash);

  CREATE TABLE post_media (
    post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    media_id TEXT NOT NULL REFERENCES media(id) ON DELETE RESTRICT,
    position INTEGER NOT NULL,
    PRIMARY KEY (post_id, position)
  );
  CREATE INDEX idx_post_media_media ON post_media(media_id);

  CREATE TABLE publish_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    attempt_number INTEGER NOT NULL,
    trigger TEXT NOT NULL,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    outcome TEXT NOT NULL CHECK (outcome IN ('running','success','error','skipped','deferred')),
    step TEXT,
    error_code TEXT,
    error_message TEXT,
    details TEXT
  );
  CREATE INDEX idx_attempts_post ON publish_attempts(post_id);

  CREATE TABLE caption_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    hashtags TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE time_slots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),
    time TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    UNIQUE (weekday, time)
  );

  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE event_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    level TEXT NOT NULL CHECK (level IN ('info','warn','error')),
    source TEXT NOT NULL,
    message TEXT NOT NULL,
    post_id INTEGER,
    context TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX idx_event_log_created ON event_log(created_at);
  `,
  // Horários padrão de publicação (podem ser alterados em Configurações).
  `
  INSERT INTO time_slots (weekday, time, enabled) VALUES
    (1,'09:00',1),(1,'18:00',1),(2,'09:00',1),(2,'18:00',1),(3,'09:00',1),(3,'18:00',1),
    (4,'09:00',1),(4,'18:00',1),(5,'09:00',1),(5,'18:00',1),(6,'10:00',1);
  `,
];

function migrate(db: DB) {
  const current = db.pragma("user_version", { simple: true }) as number;
  for (let i = current; i < MIGRATIONS.length; i++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[i]);
      db.pragma(`user_version = ${i + 1}`);
    })();
  }
}

export function openDatabase(file: string): DB {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(/*turbopackIgnore: true*/ file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");
  db.pragma("foreign_keys = ON");
  db.pragma("synchronous = NORMAL");
  migrate(db);
  return db;
}

// Uma conexão por processo (Next.js reaproveita módulos entre requisições; em dev
// o hot-reload recria módulos, por isso guardamos no globalThis).
const g = globalThis as unknown as { __igaDb?: DB; __igaDbPath?: string };

export function getDb(): DB {
  const file = config.databasePath;
  if (!g.__igaDb || g.__igaDbPath !== file) {
    g.__igaDb?.close();
    g.__igaDb = openDatabase(file);
    g.__igaDbPath = file;
  }
  return g.__igaDb;
}

/** Usado em testes para trocar o banco. */
export function setDbForTesting(db: DB | undefined) {
  g.__igaDb = db;
  g.__igaDbPath = db ? config.databasePath : undefined;
}

export function nowIso(): string {
  return new Date().toISOString();
}
