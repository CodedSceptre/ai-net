-- Index supporting the stuck-task cleanup sweep (issue #1047), which scans for
-- tasks whose status is 'running' and whose updatedAt predates a cutoff.
CREATE INDEX IF NOT EXISTS idx_tasks_status_updated_at ON tasks (status, "updatedAt");
