-- The scraper container's own id for a job, and what the import of its rows produced.
ALTER TABLE outreach.scrape_jobs ADD COLUMN remote_id VARCHAR(40);
ALTER TABLE outreach.scrape_jobs ADD COLUMN urls TEXT[] NOT NULL DEFAULT '{}';
CREATE INDEX scrape_jobs_active_idx ON outreach.scrape_jobs (status) WHERE status IN ('QUEUED', 'RUNNING', 'IMPORTING');
