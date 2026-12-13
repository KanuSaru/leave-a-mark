-- The guestbook's one table. Run once:
--   npx wrangler d1 execute guestbook --remote --file=schema.sql
CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  website TEXT,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL,      -- ISO time, UTC
  approved INTEGER NOT NULL DEFAULT 0,
  ip_hash TEXT,                  -- a one-way fingerprint, only for the hourly limit
  thread TEXT NOT NULL DEFAULT '' -- the page it's a comment on, e.g. "notes/my-note"; '' for the guestbook
                                  -- (the worker adds it, and its index, to guestbooks made before it)
);
CREATE INDEX IF NOT EXISTS entries_by_state ON entries (approved, created_at);
CREATE INDEX IF NOT EXISTS entries_by_visitor ON entries (ip_hash, created_at);

-- Wrong admin keys, so one visitor can't keep guessing (the worker also makes this table itself)
CREATE TABLE IF NOT EXISTS login_failures (
  who TEXT NOT NULL,             -- a one-way fingerprint of the visitor
  at TEXT NOT NULL               -- ISO time, UTC; kept for 15 minutes
);
CREATE INDEX IF NOT EXISTS login_failures_by_visitor ON login_failures (who, at);
CREATE INDEX IF NOT EXISTS login_failures_by_time ON login_failures (at);

-- Your replies, one per message (the worker also makes this table itself)
CREATE TABLE IF NOT EXISTS replies (
  entry_id INTEGER PRIMARY KEY,  -- the message it answers
  message TEXT NOT NULL,
  created_at TEXT NOT NULL       -- ISO time, UTC
);
