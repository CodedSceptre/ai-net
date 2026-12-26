-- FTS5 virtual table for full-text agent search.
-- Indexes agent name (id), description (endpoint used as a human-readable label),
-- and capability slugs. The content table is 'agents' so the FTS index stays in
-- sync via triggers below.
CREATE VIRTUAL TABLE IF NOT EXISTS agents_fts USING fts5(
  agent_id      UNINDEXED,
  name,
  capabilities,
  content='agents',
  content_rowid='rowid'
);

-- Populate from existing rows.
INSERT INTO agents_fts (rowid, agent_id, name, capabilities)
SELECT rowid, id, id, capabilities FROM agents;

-- Keep the FTS index in sync with the base table.
CREATE TRIGGER IF NOT EXISTS agents_ai AFTER INSERT ON agents BEGIN
  INSERT INTO agents_fts (rowid, agent_id, name, capabilities)
  VALUES (new.rowid, new.id, new.id, new.capabilities);
END;

CREATE TRIGGER IF NOT EXISTS agents_ad AFTER DELETE ON agents BEGIN
  INSERT INTO agents_fts (agents_fts, rowid, agent_id, name, capabilities)
  VALUES ('delete', old.rowid, old.id, old.id, old.capabilities);
END;

CREATE TRIGGER IF NOT EXISTS agents_au AFTER UPDATE ON agents BEGIN
  INSERT INTO agents_fts (agents_fts, rowid, agent_id, name, capabilities)
  VALUES ('delete', old.rowid, old.id, old.id, old.capabilities);
  INSERT INTO agents_fts (rowid, agent_id, name, capabilities)
  VALUES (new.rowid, new.id, new.id, new.capabilities);
END;
