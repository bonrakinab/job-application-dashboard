import { customerServiceQuery, isOntarioCustomerServiceJob } from './customer-service-jobs';
import type { AnswerBankEntry, ApplicationPack, ApplicationRecord, ApplicationStatus, CandidateProfile, CandidateProfileId, CompanyIntelligence, CompanyWatch, DashboardStats, Job, JobValidityVerification, JobWithMatch, MatchScore, SearchProfile, WebhookIntegration } from './types';
import { demoJobs, demoProfile } from './demo';
import { jsonEnv } from './utils';
import { deleteRows, insertIgnoreRows, insertRows, patchRows, supabaseConfigured, supabaseRequest, upsertRows } from './supabase-rest';
import { dispatchAutomationEvent } from './automations';
import { curateCandidateProfile, normalizePartTimeCandidateProfile } from './profile-curation';
import { DEFAULT_PROFILE_ID, PART_TIME_PROFILE_ID, profileIdForJob } from './part-time-jobs';
import { isYcJob } from './startup-fit';

function normalizeCandidateProfile(profile: CandidateProfile, profileId: CandidateProfileId) {
  return profileId === PART_TIME_PROFILE_ID
    ? normalizePartTimeCandidateProfile({ ...profile, profilePurpose: 'part-time' })
    : curateCandidateProfile({ ...profile, profilePurpose: 'career' });
}

function jobToRow(job: Job) {
  return {
    id: job.id,
    external_id: job.externalId,
    source: job.source,
    source_key: job.sourceKey,
    url: job.url,
    apply_url: job.applyUrl,
    title: job.title,
    company: job.company,
    location: job.location,
    description: job.description,
    posted_at: job.postedAt,
    last_seen_at: new Date().toISOString(),
    salary_min: job.salaryMin,
    salary_max: job.salaryMax,
    currency: job.currency,
    salary_text: job.salaryText,
    employment_type: job.employmentType,
    remote: job.remote,
    workplace_type: job.workplaceType,
    department: job.department,
    validity_status: job.validityStatus,
    health_score: job.healthScore,
    last_verified_at: job.lastVerifiedAt,
    apply_url_status: job.applyUrlStatus,
    verification_signals: job.verificationSignals,
    closure_reason: job.closureReason,
    verification_method: job.verificationMethod,
    application_profile_id: job.applicationProfileId ?? profileIdForJob(job),
    raw: job.raw,
  };
}

function rowsByShape(rows: Record<string, unknown>[]) {
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const row of rows) {
    const compact = Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined));
    const shape = Object.keys(compact).sort().join('|');
    groups.set(shape, [...(groups.get(shape) ?? []), compact]);
  }
  return [...groups.values()];
}

function rowToJob(row: any): JobWithMatch {
  const matchRow = Array.isArray(row.job_matches) ? row.job_matches[0] : row.job_matches;
  const appRow = Array.isArray(row.applications) ? row.applications[0] : row.applications;
  const match: MatchScore | undefined = matchRow ? {
    jobId: row.id,
    overall: matchRow.overall,
    skills: matchRow.skills,
    experience: matchRow.experience,
    education: matchRow.education,
    domain: matchRow.domain,
    location: matchRow.location,
    recommendation: matchRow.recommendation,
    blockers: matchRow.blockers ?? [],
    strengths: matchRow.strengths ?? [],
    gaps: matchRow.gaps ?? [],
    mustHave: matchRow.must_have ?? [],
    preferred: matchRow.preferred ?? [],
    matchedSkills: matchRow.matched_skills ?? [],
    missingSkills: matchRow.missing_skills ?? [],
    explanation: matchRow.explanation ?? '',
    analyzedAt: matchRow.analyzed_at,
    model: matchRow.model,
    profileId: matchRow.profile_id ?? undefined,
    startupFit: matchRow.startup_fit == null ? undefined : Number(matchRow.startup_fit),
  } : undefined;
  const application: ApplicationRecord | undefined = appRow ? {
    id: String(appRow.id), jobId: row.id, status: appRow.status, appliedAt: appRow.applied_at, responseAt: appRow.response_at, notes: appRow.notes, createdAt: appRow.created_at, updatedAt: appRow.updated_at,
  } : undefined;
  const raw = row.raw;
  const yc = raw && typeof raw === 'object' && raw.yc && typeof raw.yc === 'object' ? raw.yc : undefined;
  return {
    id: row.id,
    externalId: row.external_id,
    source: row.source,
    sourceKey: row.source_key,
    url: row.url,
    applyUrl: row.apply_url,
    title: row.title,
    company: row.company,
    location: row.location,
    description: row.description,
    postedAt: row.posted_at,
    discoveredAt: row.discovered_at,
    lastSeenAt: row.last_seen_at,
    salaryMin: row.salary_min == null ? undefined : Number(row.salary_min),
    salaryMax: row.salary_max == null ? undefined : Number(row.salary_max),
    currency: row.currency,
    salaryText: row.salary_text,
    employmentType: row.employment_type,
    remote: row.remote,
    workplaceType: row.workplace_type,
    department: row.department,
    validityStatus: row.validity_status ?? 'unknown',
    healthScore: row.health_score == null ? 50 : Number(row.health_score),
    lastVerifiedAt: row.last_verified_at,
    applyUrlStatus: row.apply_url_status == null ? undefined : Number(row.apply_url_status),
    verificationSignals: row.verification_signals ?? [],
    closureReason: row.closure_reason,
    verificationMethod: row.verification_method,
    applicationProfileId: row.application_profile_id ?? undefined,
    yc,
    raw,
    match,
    application,
  };
}

export function isLiveMode() { return supabaseConfigured; }

export async function getCandidateProfileOptional(profileId: CandidateProfileId = DEFAULT_PROFILE_ID): Promise<CandidateProfile | null> {
  if (!supabaseConfigured) {
    const configured = profileId === PART_TIME_PROFILE_ID
      ? jsonEnv<CandidateProfile>('PART_TIME_CANDIDATE_PROFILE_JSON')
      : jsonEnv<CandidateProfile>('CANDIDATE_PROFILE_JSON') ?? demoProfile;
    return configured ? normalizeCandidateProfile(configured, profileId) : null;
  }
  const rows = await supabaseRequest<Array<{ profile: CandidateProfile }>>(
    `candidate_profiles?id=eq.${encodeURIComponent(profileId)}&select=profile&limit=1`,
  );
  return rows[0]?.profile ? normalizeCandidateProfile(rows[0].profile, profileId) : null;
}

export async function getCandidateProfile(profileId: CandidateProfileId = DEFAULT_PROFILE_ID): Promise<CandidateProfile> {
  const profile = await getCandidateProfileOptional(profileId);
  if (profile) return profile;
  throw new Error(profileId === PART_TIME_PROFILE_ID
    ? 'Upload the separate part-time résumé before analyzing this job or generating documents.'
    : 'Candidate profile is not configured.');
}

export async function saveCandidateProfile(profile: CandidateProfile, profileId: CandidateProfileId = DEFAULT_PROFILE_ID) {
  if (!supabaseConfigured) throw new Error('Supabase is required to persist the candidate profile.');
  await upsertRows('candidate_profiles', [{ id: profileId, profile: normalizeCandidateProfile(profile, profileId), updated_at: new Date().toISOString() }], 'id');
}

export function jobMatchNeedsRefresh(match: MatchScore | undefined, profileId?: CandidateProfileId) {
  return !match || match.model?.startsWith('stale:') === true || Boolean(profileId && (match.profileId ?? DEFAULT_PROFILE_ID) !== profileId);
}

export async function markJobMatchesStale(reason = 'profile-updated', profileId: CandidateProfileId = DEFAULT_PROFILE_ID) {
  if (!supabaseConfigured) return;
  await supabaseRequest(`job_matches?profile_id=eq.${encodeURIComponent(profileId)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ model: `stale:${reason}` }),
  });
}

export async function saveDiscoveredJobs(jobs: Job[]) {
  if (!supabaseConfigured || !jobs.length) return jobs;
  await Promise.all(rowsByShape(jobs.map(jobToRow)).map((rows) => upsertRows('jobs', rows, 'id')));
  await insertIgnoreRows('applications', jobs.map((j) => ({ job_id: j.id, status: 'discovered', updated_at: new Date().toISOString() })), 'job_id');
  const ycCompanies = [...new Map(jobs.filter(isYcJob).map((job) => [job.company, {
    company: job.company,
    sector: job.yc?.industryTags?.join(' · ') || 'YC startup',
    careers_url: job.yc?.companyUrl || job.url,
    priority: 2,
    enabled: true,
    source: 'yc',
    source_metadata: job.yc ?? {},
    updated_at: new Date().toISOString(),
  }])).values()];
  if (ycCompanies.length) await upsertRows('company_watchlist', ycCompanies, 'company');
  return jobs;
}

export async function saveMatch(jobId: string, match: MatchScore, profileId: CandidateProfileId = DEFAULT_PROFILE_ID) {
  if (!supabaseConfigured) return;
  await upsertRows('job_matches', [{
    job_id: jobId,
    overall: match.overall,
    skills: match.skills,
    experience: match.experience,
    education: match.education,
    domain: match.domain,
    location: match.location,
    recommendation: match.recommendation,
    blockers: match.blockers,
    strengths: match.strengths,
    gaps: match.gaps,
    must_have: match.mustHave,
    preferred: match.preferred,
    matched_skills: match.matchedSkills,
    missing_skills: match.missingSkills,
    explanation: match.explanation,
    model: match.model,
    profile_id: profileId,
    startup_fit: match.startupFit,
    analyzed_at: new Date().toISOString(),
  }], 'job_id');
  void dispatchAutomationEvent('job.match.updated', {
    jobId,
    overall: match.overall,
    recommendation: match.recommendation,
    matchedSkills: match.matchedSkills,
    blockers: match.blockers,
    profileId,
  });
}

export async function saveJobValidity(jobId: string, verification: JobValidityVerification) {
  if (!supabaseConfigured) return;
  await patchRows(`jobs?id=eq.${encodeURIComponent(jobId)}`, {
    validity_status: verification.validityStatus,
    health_score: verification.healthScore,
    last_verified_at: verification.lastVerifiedAt,
    apply_url_status: verification.applyUrlStatus ?? null,
    verification_signals: verification.verificationSignals,
    closure_reason: verification.closureReason ?? null,
    verification_method: verification.verificationMethod ?? null,
  });
}

export async function listJobs(limit = 100): Promise<JobWithMatch[]> {
  if (!supabaseConfigured) return demoJobs;
  const requested = Math.max(1, Math.min(limit, 3000));
  const pageSize = 500;
  const rows: any[] = [];
  for (let offset = 0; offset < requested; offset += pageSize) {
    const size = Math.min(pageSize, requested - offset);
    const path = `jobs?select=*,job_matches(*),applications(*)&order=discovered_at.desc&limit=${size}&offset=${offset}`;
    const page = await supabaseRequest<any[]>(path);
    rows.push(...page);
    if (page.length < size) break;
  }
  return [...new Map(rows.map((row) => [row.id, row])).values()].map(rowToJob);
}

// Alert candidates: scored, non-skip, not-closed jobs posted or discovered inside the window.
// listJobs() only returns the newest discoveries (a few hours at current volume), most of which
// are not yet scored, so the digest previously saw almost no eligible matches.
export async function listAlertCandidateJobs(windowHours: number, limit = 300): Promise<JobWithMatch[]> {
  if (!supabaseConfigured) return demoJobs;
  const since = new Date(Date.now() - windowHours * 3_600_000).toISOString();
  const recency = encodeURIComponent(`(posted_at.gte."${since}",discovered_at.gte."${since}")`);
  const recommendations = encodeURIComponent('(exceptional,strong,reasonable)');
  const size = Math.max(1, Math.min(limit, 1000));
  const path = `jobs?select=*,job_matches!inner(*),applications(*)&job_matches.recommendation=in.${recommendations}&or=${recency}&order=discovered_at.desc&limit=${size}`;
  const rows = await supabaseRequest<any[]>(path);
  return rows.map(rowToJob).filter((job) => !['closed', 'likely_closed'].includes(job.validityStatus ?? 'unknown'));
}

export async function getJob(id: string): Promise<JobWithMatch | null> {
  if (!supabaseConfigured) return demoJobs.find((j) => j.id === id) ?? null;
  const rows = await supabaseRequest<any[]>(`jobs?id=eq.${encodeURIComponent(id)}&select=*,job_matches(*),applications(*)&limit=1`);
  return rows[0] ? rowToJob(rows[0]) : null;
}

export async function listUnanalyzedJobs(limit = 40, profileId: CandidateProfileId = DEFAULT_PROFILE_ID): Promise<JobWithMatch[]> {
  const jobs = await listJobs(300);
  return jobs
    .filter((job) => profileIdForJob(job) === profileId && jobMatchNeedsRefresh(job.match, profileId))
    .slice(0, limit);
}

export async function updateApplicationStatus(jobId: string, status: ApplicationStatus, notes?: string) {
  if (!supabaseConfigured) return;
  const now = new Date().toISOString();
  const values: Record<string, unknown> = { status, updated_at: now };
  if (notes !== undefined) values.notes = notes;
  if (status === 'applied') values.applied_at = now;
  if (['interview','rejected','offer'].includes(status)) values.response_at = now;
  await patchRows(`applications?job_id=eq.${encodeURIComponent(jobId)}`, values);
  void dispatchAutomationEvent('application.status.changed', { jobId, status, notes: notes ?? null, changedAt: now });
}

export async function saveApplicationPack(jobId: string, pack: ApplicationPack, model?: string, profileId: CandidateProfileId = DEFAULT_PROFILE_ID) {
  if (!supabaseConfigured) return;
  await upsertRows('documents', [
    { job_id: jobId, kind: 'application_pack', profile_id: profileId, content_json: pack, content_text: pack.coverLetter, model, created_at: new Date().toISOString() },
  ], 'job_id,kind');
}

export async function startApplicationPackRun(jobId: string, profileId: CandidateProfileId = DEFAULT_PROFILE_ID) {
  if (!supabaseConfigured) return undefined;
  const rows = await insertRows<{ id: string }>('application_pack_runs', [{
    job_id: jobId,
    profile_id: profileId,
    status: 'running',
    current_step: 'started',
    updated_at: new Date().toISOString(),
  }]);
  return rows[0]?.id;
}

export async function recordApplicationPackStep(
  runId: string | undefined,
  step: string,
  details: Record<string, unknown> = {},
  status: 'completed' | 'skipped' | 'failed' = 'completed',
) {
  if (!supabaseConfigured || !runId) return;
  const now = new Date().toISOString();
  await upsertRows('application_pack_run_steps', [{
    run_id: runId,
    step,
    status,
    details,
    completed_at: now,
  }], 'run_id,step');
  await patchRows(`application_pack_runs?id=eq.${encodeURIComponent(runId)}`, {
    current_step: step,
    updated_at: now,
  });
}

export async function finishApplicationPackRun(
  runId: string | undefined,
  status: 'completed' | 'blocked' | 'failed',
  error?: string,
) {
  if (!supabaseConfigured || !runId) return;
  const now = new Date().toISOString();
  await patchRows(`application_pack_runs?id=eq.${encodeURIComponent(runId)}`, {
    status,
    current_step: status,
    error: error?.slice(0, 1600) ?? null,
    completed_at: now,
    updated_at: now,
  });
}

export async function getApplicationPack(jobId: string, profileId?: CandidateProfileId): Promise<ApplicationPack | null> {
  if (!supabaseConfigured) return null;
  const profileFilter = profileId ? `&profile_id=eq.${encodeURIComponent(profileId)}` : '';
  const rows = await supabaseRequest<Array<{ content_json: ApplicationPack }>>(`documents?job_id=eq.${encodeURIComponent(jobId)}&kind=eq.application_pack${profileFilter}&select=content_json&limit=1`);
  return rows[0]?.content_json ?? null;
}

export async function getDashboardStats(jobs?: JobWithMatch[]): Promise<DashboardStats> {
  const list = jobs ?? await listJobs();
  return {
    discovered: list.length,
    recommended: list.filter((j) => j.match && !['closed','likely_closed'].includes(j.validityStatus ?? 'unknown') && ['exceptional','strong'].includes(j.match.recommendation)).length,
    applied: list.filter((j) => ['applied','interview','rejected','offer'].includes(j.application?.status ?? '')).length,
    interviews: list.filter((j) => j.application?.status === 'interview').length,
    offers: list.filter((j) => j.application?.status === 'offer').length,
  };
}

export async function logActivity(event: string, jobId?: string, payload?: unknown) {
  if (!supabaseConfigured) return;
  await upsertRows('activity_log', [{ event, job_id: jobId, payload }]);
}

export async function saveCompanyIntelligence(company: string, intelligence: CompanyIntelligence) {
  if (!supabaseConfigured) return;
  await upsertRows('companies', [{ name: company, intelligence, updated_at: new Date().toISOString() }], 'name');
}

export async function getCompanyIntelligence(company: string): Promise<CompanyIntelligence | null> {
  if (!supabaseConfigured) return null;
  const rows = await supabaseRequest<Array<{ intelligence: CompanyIntelligence | null }>>(`companies?name=eq.${encodeURIComponent(company)}&select=intelligence&limit=1`);
  return rows[0]?.intelligence ?? null;
}

export async function listCompanyWatchlist(): Promise<CompanyWatch[]> {
  if (!supabaseConfigured) return [];
  const rows = await supabaseRequest<Array<{ company: string; sector: string; careers_url: string | null; priority: number; enabled: boolean; source?: 'curated' | 'yc'; source_metadata?: Record<string, unknown> }>>('company_watchlist?enabled=eq.true&select=company,sector,careers_url,priority,enabled,source,source_metadata&order=priority.asc,company.asc');
  return rows.map((row) => ({
    company: row.company,
    sector: row.sector,
    careersUrl: row.careers_url ?? undefined,
    priority: Math.max(1, Math.min(3, row.priority)) as 1 | 2 | 3,
    enabled: row.enabled,
    source: row.source ?? 'curated',
    sourceMetadata: row.source_metadata ?? {},
  }));
}

export async function saveJobSource(kind: 'greenhouse' | 'lever' | 'ashby', sourceKey: string, company: string) {
  if (!supabaseConfigured) throw new Error('Supabase is required to persist job sources.');
  await upsertRows('job_sources', [{ kind, source_key: sourceKey.trim(), company: company.trim(), enabled: true }], 'kind,source_key');
}

export async function disableJobSource(kind: 'greenhouse' | 'lever' | 'ashby', sourceKey: string, company: string) {
  if (!supabaseConfigured) throw new Error('Supabase is required to persist job sources.');
  await upsertRows('job_sources', [{ kind, source_key: sourceKey.trim(), company: company.trim() || sourceKey.trim(), enabled: false }], 'kind,source_key');
}

export async function listAnswerBank(): Promise<AnswerBankEntry[]> {
  if (!supabaseConfigured) return [];
  try {
    const rows = await supabaseRequest<Array<{ id: number; question: string; answer: string; tags: string[] | null; created_at: string; updated_at: string }>>('answer_bank?select=id,question,answer,tags,created_at,updated_at&order=updated_at.desc');
    return rows.map((row) => ({ id: String(row.id), question: row.question, answer: row.answer, tags: row.tags ?? [], createdAt: row.created_at, updatedAt: row.updated_at }));
  } catch {
    return [];
  }
}

export async function saveAnswerBankEntry(entry: AnswerBankEntry) {
  if (!supabaseConfigured) throw new Error('Supabase is required to persist answer-bank entries.');
  const values = { question: entry.question.trim(), answer: entry.answer.trim(), tags: entry.tags.map((tag) => tag.trim()).filter(Boolean), updated_at: new Date().toISOString() };
  if (!values.question) throw new Error('Question is required.');
  if (entry.id) {
    const rows = await patchRows<any>(`answer_bank?id=eq.${encodeURIComponent(entry.id)}`, values);
    return rows[0];
  }
  const rows = await insertRows<any>('answer_bank', [{ ...values, created_at: new Date().toISOString() }]);
  return rows[0];
}

export async function deleteAnswerBankEntry(id: string) {
  if (!supabaseConfigured) return;
  await deleteRows(`answer_bank?id=eq.${encodeURIComponent(id)}`);
}

export async function listSearchProfiles(): Promise<SearchProfile[]> {
  if (!supabaseConfigured) return [];
  try {
    const rows = await supabaseRequest<Array<{ id: string; name: string; description: string; target_titles: string[] | null; include_keywords: string[] | null; min_match: number; enabled: boolean }>>('search_profiles?select=id,name,description,target_titles,include_keywords,min_match,enabled&order=name.asc');
    return rows.map((row) => ({ id: row.id, name: row.name, description: row.description, targetTitles: row.target_titles ?? [], includeKeywords: row.include_keywords ?? [], minMatch: Number(row.min_match), enabled: row.enabled }));
  } catch {
    return [];
  }
}

export async function saveSearchProfile(profile: SearchProfile) {
  if (!supabaseConfigured) throw new Error('Supabase is required to persist search profiles.');
  await upsertRows('search_profiles', [{
    id: profile.id,
    name: profile.name.trim(),
    description: profile.description.trim(),
    target_titles: profile.targetTitles.map((value) => value.trim()).filter(Boolean),
    include_keywords: profile.includeKeywords.map((value) => value.trim()).filter(Boolean),
    min_match: Math.max(0, Math.min(100, profile.minMatch)),
    enabled: profile.enabled,
    updated_at: new Date().toISOString(),
  }], 'id');
}

export async function deleteSearchProfile(id: string) {
  if (!supabaseConfigured) return;
  await deleteRows(`search_profiles?id=eq.${encodeURIComponent(id)}`);
}

export async function listWebhookIntegrations(): Promise<WebhookIntegration[]> {
  if (!supabaseConfigured) return [];
  try {
    const rows = await supabaseRequest<Array<{ id: number; name: string; kind: 'n8n' | 'webhook'; webhook_url: string; secret: string | null; events: string[] | null; enabled: boolean }>>('webhook_integrations?select=id,name,kind,webhook_url,secret,events,enabled&order=created_at.asc');
    return rows.map((row) => ({ id: String(row.id), name: row.name, kind: row.kind, webhookUrl: row.webhook_url, secretConfigured: Boolean(row.secret), events: row.events ?? [], enabled: row.enabled }));
  } catch {
    return [];
  }
}

export async function saveWebhookIntegration(integration: WebhookIntegration & { secret?: string }) {
  if (!supabaseConfigured) throw new Error('Supabase is required to persist webhook integrations.');
  const values: Record<string, unknown> = {
    name: integration.name.trim(),
    kind: integration.kind,
    webhook_url: integration.webhookUrl.trim(),
    events: integration.events,
    enabled: integration.enabled,
    updated_at: new Date().toISOString(),
  };
  if (integration.secret !== undefined) values.secret = integration.secret.trim() || null;
  if (integration.id) {
    await patchRows(`webhook_integrations?id=eq.${encodeURIComponent(integration.id)}`, values);
    return;
  }
  await insertRows('webhook_integrations', [{ ...values, created_at: new Date().toISOString() }]);
}

export async function deleteWebhookIntegration(id: string) {
  if (!supabaseConfigured) return;
  await deleteRows(`webhook_integrations?id=eq.${encodeURIComponent(id)}`);
}

export async function listCustomerServiceJobs(): Promise<JobWithMatch[]> {
  if (!supabaseConfigured) throw new Error('Connect the job database to load customer service openings.');
  const jobs: JobWithMatch[] = [];
  for (let offset = 0; ; offset += 500) {
    const rows = await supabaseRequest<any[]>(customerServiceQuery(offset));
    jobs.push(...rows.map(rowToJob).filter(isOntarioCustomerServiceJob));
    if (rows.length < 500) break;
  }
  return [...new Map(jobs.map(job => [job.id, job])).values()];
}
