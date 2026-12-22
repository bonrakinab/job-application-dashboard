-- Indexes for the duplicate-URL lookup in private.ingest_chatgpt_job_alerts.
-- Without them every Claude job-alert ingest scanned the whole jobs table (~573k rows) and hit the
-- statement timeout, so the alert task could never sync jobs to the dashboard.
-- Applied in production on 2026-12-22 with CREATE INDEX CONCURRENTLY.
create index if not exists jobs_lower_apply_url_idx on public.jobs (lower(trim(coalesce(apply_url, ''))));
create index if not exists jobs_lower_url_idx on public.jobs (lower(trim(coalesce(url, ''))));
