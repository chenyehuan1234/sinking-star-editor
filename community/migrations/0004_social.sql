CREATE TABLE community_profiles (account TEXT PRIMARY KEY REFERENCES accounts(id), bio TEXT NOT NULL DEFAULT '', banned INTEGER NOT NULL DEFAULT 0);
CREATE TABLE community_devices (token TEXT PRIMARY KEY REFERENCES sessions(token) ON DELETE CASCADE, account TEXT NOT NULL REFERENCES accounts(id), label TEXT NOT NULL, created TEXT NOT NULL, last_seen TEXT NOT NULL);
CREATE INDEX community_devices_account ON community_devices(account, created);
CREATE TABLE community_pairings (code TEXT PRIMARY KEY, proof TEXT UNIQUE NOT NULL, account TEXT NOT NULL REFERENCES accounts(id), label TEXT NOT NULL, expires TEXT NOT NULL, approved INTEGER NOT NULL DEFAULT 0);
CREATE INDEX community_pairings_expiry ON community_pairings(expires);
CREATE TABLE community_tickets (id TEXT PRIMARY KEY, proof TEXT UNIQUE NOT NULL, account TEXT REFERENCES accounts(id), username TEXT NOT NULL, body TEXT NOT NULL, reply TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'pending', created TEXT NOT NULL, expires TEXT NOT NULL);
CREATE INDEX community_tickets_queue ON community_tickets(state, created DESC);
CREATE TABLE community_audit (id INTEGER PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE community_likes (work TEXT NOT NULL REFERENCES works(id), account TEXT NOT NULL REFERENCES accounts(id), created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), PRIMARY KEY(work,account));
CREATE TABLE community_bookmarks (account TEXT NOT NULL REFERENCES accounts(id), work TEXT NOT NULL REFERENCES works(id), PRIMARY KEY(account,work));
CREATE TABLE community_follows (account TEXT NOT NULL REFERENCES accounts(id), author TEXT NOT NULL REFERENCES accounts(id), PRIMARY KEY(account,author));
CREATE INDEX community_follower_author ON community_follows(author, account);
CREATE TABLE community_watches (work TEXT NOT NULL REFERENCES works(id), account TEXT NOT NULL REFERENCES accounts(id), PRIMARY KEY(work,account));
CREATE TABLE community_fetches (work TEXT NOT NULL REFERENCES works(id), day TEXT NOT NULL, visitor TEXT NOT NULL, PRIMARY KEY(work,day,visitor));
CREATE TABLE community_work_moderation (work TEXT PRIMARY KEY REFERENCES works(id));
CREATE TABLE community_features (work TEXT PRIMARY KEY REFERENCES works(id), created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE community_work_notes (release TEXT PRIMARY KEY REFERENCES releases(id), changes TEXT NOT NULL DEFAULT '', hint TEXT NOT NULL DEFAULT '', solution TEXT NOT NULL DEFAULT '');
CREATE TABLE community_drafts (account TEXT NOT NULL REFERENCES accounts(id), id TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, updated TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), PRIMARY KEY(account,id));
CREATE TABLE community_topics (
 id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), category TEXT NOT NULL CHECK(category IN ('help','playtest','making','news')),
 work TEXT REFERENCES works(id), level TEXT, title TEXT NOT NULL, body TEXT NOT NULL, spoiler INTEGER NOT NULL,
 answer TEXT, pinned INTEGER NOT NULL DEFAULT 0, locked INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0,
 created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX community_topics_feed ON community_topics(hidden,pinned DESC,created DESC,id);
CREATE TABLE community_comments (
 id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), work TEXT REFERENCES works(id), topic TEXT REFERENCES community_topics(id),
 parent TEXT REFERENCES community_comments(id), body TEXT NOT NULL, spoiler INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0,
 created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), CHECK((work IS NULL) <> (topic IS NULL))
);
CREATE INDEX community_comments_work ON community_comments(work,hidden,created DESC,id);
CREATE INDEX community_comments_topic ON community_comments(topic,hidden,created DESC,id);
CREATE INDEX community_comments_author ON community_comments(account,topic);
CREATE TABLE community_notices (id INTEGER PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), kind TEXT NOT NULL, subject TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE INDEX community_notices_inbox ON community_notices(account, id DESC);
CREATE INDEX community_notices_unread ON community_notices(account, seen);
CREATE TABLE community_threads (
 id TEXT PRIMARY KEY, a TEXT NOT NULL REFERENCES accounts(id), b TEXT NOT NULL REFERENCES accounts(id), sender TEXT NOT NULL REFERENCES accounts(id),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','accepted','declined')), updated INTEGER NOT NULL DEFAULT 0, UNIQUE(a,b), CHECK(a<b), CHECK(sender=a OR sender=b)
);
CREATE INDEX community_threads_a ON community_threads(a,updated DESC);
CREATE INDEX community_threads_b ON community_threads(b,updated DESC);
CREATE TABLE community_messages (id INTEGER PRIMARY KEY, thread TEXT NOT NULL REFERENCES community_threads(id), sender TEXT NOT NULL REFERENCES accounts(id), request_id TEXT, body TEXT NOT NULL, work TEXT REFERENCES works(id), created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(thread,sender,request_id));
CREATE INDEX community_messages_thread ON community_messages(thread,id DESC);
CREATE TABLE community_reads (thread TEXT NOT NULL REFERENCES community_threads(id), account TEXT NOT NULL REFERENCES accounts(id), cursor INTEGER NOT NULL, PRIMARY KEY(thread,account));
CREATE TABLE community_blocks (account TEXT NOT NULL REFERENCES accounts(id), target TEXT NOT NULL REFERENCES accounts(id), PRIMARY KEY(account,target));
CREATE TABLE community_reports (id TEXT PRIMARY KEY, reporter TEXT NOT NULL REFERENCES accounts(id), kind TEXT NOT NULL, target TEXT NOT NULL, reason TEXT NOT NULL, excerpt TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'open', created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(reporter,kind,target));
CREATE INDEX community_reports_queue ON community_reports(state,created DESC);
CREATE VIRTUAL TABLE community_work_search USING fts5(work UNINDEXED, content, tokenize='trigram');
INSERT INTO community_work_search(rowid,work,content) SELECT w.rowid,w.id,r.search_root||' '||r.search_levels FROM works w JOIN releases r ON r.id=w.latest;
CREATE TRIGGER community_update_index AFTER UPDATE OF latest ON works WHEN NEW.latest IS NOT NULL BEGIN
 DELETE FROM community_work_search WHERE rowid=NEW.rowid;
 INSERT INTO community_work_search(rowid,work,content) SELECT NEW.rowid,NEW.id,search_root||' '||search_levels FROM releases WHERE id=NEW.latest;
 INSERT INTO community_notices(account,kind,subject)
 SELECT account,'work',NEW.id FROM (
   SELECT account FROM community_follows WHERE author=NEW.account
   UNION SELECT account FROM community_watches WHERE work=NEW.id
 ) WHERE account<>NEW.account;
END;
CREATE TRIGGER community_edit_index AFTER UPDATE OF search_root,search_levels ON releases WHEN EXISTS (SELECT 1 FROM works WHERE id=NEW.work AND latest=NEW.id) BEGIN
 DELETE FROM community_work_search WHERE rowid=(SELECT rowid FROM works WHERE id=NEW.work);
 INSERT INTO community_work_search(rowid,work,content) SELECT rowid,NEW.work,NEW.search_root||' '||NEW.search_levels FROM works WHERE id=NEW.work;
END;
CREATE TRIGGER community_message_sent AFTER INSERT ON community_messages BEGIN
 INSERT INTO community_notices(account,kind,subject)
 SELECT CASE WHEN a=NEW.sender THEN b ELSE a END,CASE WHEN state='pending' THEN 'message' ELSE 'chat' END,NEW.thread
 FROM community_threads WHERE id=NEW.thread
 AND NOT EXISTS(SELECT 1 FROM community_notices WHERE account=CASE WHEN a=NEW.sender THEN b ELSE a END AND kind IN ('message','chat') AND subject=NEW.thread AND seen=0);
 UPDATE community_threads SET updated=NEW.id WHERE id=NEW.thread;
END;
CREATE TRIGGER community_session_deleted AFTER DELETE ON sessions BEGIN
 DELETE FROM community_devices WHERE token=OLD.token;
END;
