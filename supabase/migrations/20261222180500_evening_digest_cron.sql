-- Second daily digest run so alerts go out every 12 hours.
-- Vercel Cron (vercel.json) calls /api/cron/daily at 13:00 UTC (8 AM Toronto);
-- this pg_cron job calls it at 01:00 UTC (8 PM Toronto).
-- Requires Vault secret `job_dashboard_cron_secret`, equal to the Vercel CRON_SECRET env var.
-- Duplicate sends are prevented by the route's Gmail alert-history check.
select cron.unschedule('job-dashboard-evening-digest')
where exists (select 1 from cron.job where jobname = 'job-dashboard-evening-digest');

select cron.schedule('job-dashboard-evening-digest', '0 1 * * *', $cmd$
  select net.http_get(
    url := 'https://jobagent-banik.vercel.app/api/cron/daily',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'job_dashboard_cron_secret')),
    timeout_milliseconds := 300000
  ) as request_id;
$cmd$);
