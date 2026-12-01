-- B4 出片：在旧 jobs 表上扩展 render_jobs 所需字段（旧表与旧数据保留）。
-- 新出片任务的 jobs 行 provider='RENDER'，状态用 PENDING/RENDERING/REVIEW/FAILED/CANCELED，
-- 刻意避开旧 JobWorker 轮询的 QUEUED/RUNNING。队列本身是 async_tasks(type=RENDER)。
ALTER TABLE jobs ALTER COLUMN project_id DROP NOT NULL;
ALTER TABLE jobs ADD COLUMN creation_id VARCHAR(64);
ALTER TABLE jobs ADD COLUMN storyboard_id VARCHAR(64);
ALTER TABLE jobs ADD COLUMN version_no INTEGER;
ALTER TABLE jobs ADD COLUMN cost_estimate_id VARCHAR(64);
ALTER TABLE jobs ADD COLUMN error_code VARCHAR(60);
ALTER TABLE jobs ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE jobs ADD COLUMN task_id VARCHAR(64);
ALTER TABLE jobs ADD COLUMN asset_id VARCHAR(64);
ALTER TABLE jobs ADD COLUMN product_id VARCHAR(64);
CREATE INDEX idx_jobs_creation ON jobs(creation_id);
