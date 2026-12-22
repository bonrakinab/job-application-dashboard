-- Claude scheduled task "Ontario Professional Job Alerts" is the primary, authoritative scorer.
-- 1) Jobs it ingests are stamped model = 'claude-job-alert-v1'.
--    (The id hash keeps its historical 'chatgpt-web-search:' prefix so existing rows still dedupe.)
-- 2) A trigger keeps a Claude verdict from being overwritten by rule-based workers, stale-marking,
--    or in-app re-analysis. Only another Claude ingest can replace it.

CREATE OR REPLACE FUNCTION private.ingest_chatgpt_job_alerts(payload jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  item jsonb;
  v_job_id text;
  generated_id text;
  existing_job_id text;
  source_key text;
  canonical_url text;
  listing_url text;
  score integer;
  recommendation text;
  was_present boolean;
  inserted_count integer := 0;
  processed_count integer := 0;
begin
  if payload is null or jsonb_typeof(payload) <> 'array' then
    raise exception 'payload must be a JSON array';
  end if;

  for item in select value from jsonb_array_elements(payload)
  loop
    listing_url := nullif(trim(item ->> 'url'), '');
    canonical_url := coalesce(nullif(trim(item ->> 'apply_url'), ''), listing_url);
    if canonical_url is null
      or coalesce(nullif(trim(item ->> 'title'), ''), '') = ''
      or coalesce(nullif(trim(item ->> 'company'), ''), '') = '' then
      continue;
    end if;

    source_key := coalesce(
      nullif(trim(item ->> 'source_key'), ''),
      nullif(substring(canonical_url from '^https?://([^/]+)'), ''),
      'public-web'
    );
    generated_id := substring(
      encode(
        extensions.digest('chatgpt-web-search:' || source_key || ':' || canonical_url, 'sha256'),
        'hex'
      )
      from 1 for 32
    );

    existing_job_id := null;
    select j.id
      into existing_job_id
      from public.jobs j
     where (j.application_profile_id is null or j.application_profile_id = 'default')
       and (
         lower(trim(coalesce(j.apply_url, ''))) = lower(canonical_url)
         or lower(trim(coalesce(j.url, ''))) = lower(canonical_url)
         or (listing_url is not null and lower(trim(coalesce(j.url, ''))) = lower(listing_url))
       )
     order by j.discovered_at asc
     limit 1;

    v_job_id := coalesce(existing_job_id, generated_id);
    was_present := existing_job_id is not null
      or exists(select 1 from public.jobs where id = generated_id);

    score := case
      when coalesce(item ->> 'overall', '') ~ '^\d{1,3}$'
        then greatest(0, least(100, (item ->> 'overall')::integer))
      else 65
    end;
    recommendation := case
      when item ->> 'recommendation' in ('exceptional', 'strong', 'reasonable', 'stretch', 'skip')
        then item ->> 'recommendation'
      when score >= 90 then 'exceptional'
      when score >= 80 then 'strong'
      when score >= 70 then 'reasonable'
      when score >= 60 then 'stretch'
      else 'skip'
    end;

    insert into public.jobs (
      id, external_id, source, source_key, url, apply_url, title, company,
      location, description, posted_at, last_seen_at, employment_type,
      remote, workplace_type, validity_status, health_score,
      verification_signals, application_profile_id, raw
    ) values (
      v_job_id,
      coalesce(nullif(trim(item ->> 'external_id'), ''), canonical_url),
      'chatgpt-web-search',
      source_key,
      coalesce(listing_url, canonical_url),
      canonical_url,
      trim(item ->> 'title'),
      trim(item ->> 'company'),
      nullif(trim(item ->> 'location'), ''),
      coalesce(nullif(trim(item ->> 'description'), ''), 'Public job posting discovered by the Ontario job alert.'),
      case
        when coalesce(item ->> 'posted_at', '') ~ '^\d{4}-\d{2}-\d{2}(T| )'
          then (item ->> 'posted_at')::timestamptz
        else null
      end,
      now(),
      nullif(trim(item ->> 'employment_type'), ''),
      case
        when lower(coalesce(item ->> 'remote', '')) in ('true', 'false')
          then (item ->> 'remote')::boolean
        else null
      end,
      nullif(trim(item ->> 'workplace_type'), ''),
      'likely_active',
      75,
      jsonb_build_array('Public application link found by scheduled web search.'),
      'default',
      jsonb_build_object(
        'ingestion', 'claude-ontario-job-alert',
        'profile_id', 'default',
        'ingested_at', now(),
        'listing', item
      )
    )
    on conflict (id) do update set
      apply_url = excluded.apply_url,
      title = excluded.title,
      company = excluded.company,
      location = excluded.location,
      description = excluded.description,
      posted_at = coalesce(excluded.posted_at, public.jobs.posted_at),
      last_seen_at = excluded.last_seen_at,
      employment_type = excluded.employment_type,
      remote = excluded.remote,
      workplace_type = excluded.workplace_type,
      application_profile_id = coalesce(public.jobs.application_profile_id, 'default'),
      raw = excluded.raw;

    insert into public.job_matches (
      job_id, overall, skills, experience, education, domain, location,
      recommendation, blockers, strengths, gaps, must_have, preferred,
      matched_skills, missing_skills, explanation, model, profile_id, analyzed_at
    ) values (
      v_job_id, score, score, score, score, score,
      case when lower(coalesce(item ->> 'location', '')) like '%ontario%'
        or lower(coalesce(item ->> 'location', '')) like '%remote%'
        or lower(coalesce(item ->> 'location', '')) like '%canada%'
        then 100 else 80 end,
      recommendation,
      coalesce(item -> 'blockers', '[]'::jsonb),
      coalesce(item -> 'strengths', '[]'::jsonb),
      coalesce(item -> 'gaps', '[]'::jsonb),
      coalesce(item -> 'must_have', '[]'::jsonb),
      coalesce(item -> 'preferred', '[]'::jsonb),
      coalesce(item -> 'matched_skills', '[]'::jsonb),
      coalesce(item -> 'missing_skills', '[]'::jsonb),
      coalesce(nullif(trim(item ->> 'fit_note'), ''), 'Profile fit assessed by the Claude Ontario job alert.'),
      'claude-job-alert-v1',
      'default',
      now()
    )
    on conflict (job_id) do update set
      overall = excluded.overall,
      skills = excluded.skills,
      experience = excluded.experience,
      education = excluded.education,
      domain = excluded.domain,
      location = excluded.location,
      recommendation = excluded.recommendation,
      blockers = excluded.blockers,
      strengths = excluded.strengths,
      gaps = excluded.gaps,
      must_have = excluded.must_have,
      preferred = excluded.preferred,
      matched_skills = excluded.matched_skills,
      missing_skills = excluded.missing_skills,
      explanation = excluded.explanation,
      model = excluded.model,
      profile_id = excluded.profile_id,
      analyzed_at = excluded.analyzed_at;

    insert into public.applications (job_id, status, updated_at)
    values (v_job_id, 'discovered', now())
    on conflict (job_id) do nothing;

    processed_count := processed_count + 1;
    if not was_present then
      inserted_count := inserted_count + 1;
    end if;
  end loop;

  insert into public.activity_log (event, payload)
  values (
    'chatgpt.job_alert.ingested',
    jsonb_build_object(
      'processed', processed_count,
      'inserted', inserted_count,
      'refreshed', processed_count - inserted_count,
      'source', 'chatgpt-web-search'
    )
  );

  return inserted_count;
end;
$function$;

create or replace function private.keep_claude_job_verdict()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if old.model like 'claude-%' and coalesce(new.model, '') not like 'claude-%' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists keep_claude_job_verdict on public.job_matches;
create trigger keep_claude_job_verdict
  before update on public.job_matches
  for each row execute function private.keep_claude_job_verdict();
