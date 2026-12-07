ALTER TABLE community_suggestions ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0;

CREATE TABLE community_suggestion_replies (
 id TEXT PRIMARY KEY,
 suggestion TEXT NOT NULL REFERENCES community_suggestions(id),
 account TEXT REFERENCES accounts(id),
 parent TEXT REFERENCES community_suggestion_replies(id),
 thread_root TEXT NOT NULL,
 body TEXT NOT NULL,
 created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 official INTEGER NOT NULL DEFAULT 0,
 deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX suggestion_replies_thread ON community_suggestion_replies(suggestion,thread_root,created,id);
CREATE INDEX suggestion_replies_parent ON community_suggestion_replies(suggestion,parent,created,id);

INSERT INTO community_suggestion_replies(id,suggestion,account,thread_root,body,created,official)
 SELECT id,id,reply_account,id,reply,COALESCE(replied_at,created),1
 FROM community_suggestions WHERE reply <> '';
