CREATE TABLE community_suggestions (
  id TEXT PRIMARY KEY,
  account TEXT NOT NULL REFERENCES accounts(id),
  kind TEXT NOT NULL CHECK(kind IN ('workflow','feature','interface','bug','other')),
  scene TEXT NOT NULL,
  pain TEXT NOT NULL,
  expected TEXT NOT NULL,
  created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  reply TEXT NOT NULL DEFAULT '',
  reply_account TEXT REFERENCES accounts(id),
  replied_at TEXT
);
CREATE INDEX community_suggestions_latest ON community_suggestions(created DESC,id DESC);
