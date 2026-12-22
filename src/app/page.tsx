import { ScoreBadge } from '@/components/ScoreBadge';
import { applicationLabel } from '@/lib/application-state';
import { isMainCareerJob } from '@/lib/part-time-jobs';
import { isClaudeVerdict } from '@/lib/match-source';
import { rankRecommendedJobs } from '@/lib/recommendations';
import { getCandidateProfile, getDashboardStats, isLiveMode, listJobsWithClaudeVerified } from '@/lib/store';
import type { JobWithMatch } from '@/lib/types';

export const dynamic = 'force-dynamic';

function postedLabel(job: JobWithMatch) {
  if (!job.postedAt) return 'Posting date not verified';
  const date = new Date(job.postedAt);
  return Number.isNaN(date.getTime()) ? 'Posting date not verified' : `Posted ${date.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'America/Toronto' })}`;
}

function JobRow({ job, family }: { job: JobWithMatch; family?: string }) {
  return <a className="compact-job" href={`/jobs/${job.id}`}>
    <div><b>{job.title}</b><span>{job.company} · {job.location || 'Location not listed'}</span><span>{postedLabel(job)} · <b>{applicationLabel(job.application)}</b></span></div>
    <div className="compact-score"><ScoreBadge match={job.match} compact />{family ? <span>{family}</span> : null}</div>
  </a>;
}

export default async function DashboardPage() {
  const [allJobs, profile] = await Promise.all([listJobsWithClaudeVerified(1000), getCandidateProfile()]);
  const jobs = allJobs.filter(isMainCareerJob);
  const stats = await getDashboardStats(jobs);
  const ranked = rankRecommendedJobs(jobs, profile);
  const claude = ranked.filter((item) => isClaudeVerdict(item.match)).slice(0, 8);
  const others = ranked.filter((item) => !isClaudeVerdict(item.match)).slice(0, 5);

  return <>
    <div className="topbar simple-topbar">
      <div>
        <h1 className="title">Your job search</h1>
        <div className="sub">Jobs your Claude alert verified come first. Everything else has a rough score you can check.</div>
      </div>
      <a className="btn primary" href="/recommended">See all matches</a>
    </div>

    {!isLiveMode() ? <div className="notice">Demo mode: Supabase isn’t configured, so nothing is saved.</div> : null}

    <div className="summary-strip">
      <div className="summary-item"><b>{claude.length}</b><span>Verified by Claude</span></div>
      <div className="summary-item"><b>{stats.applied}</b><span>Applications sent</span></div>
      <div className="summary-item"><b>{stats.interviews}</b><span>Interviews</span></div>
    </div>

    <div className="section-head"><h2>Verified by Claude</h2><a className="small muted" href="/recommended?claude=1">See all →</a></div>
    <div className="card compact-list">
      {claude.length
        ? claude.map((item) => <JobRow job={item.job} family={item.family} key={item.job.id} />)
        : <div className="small muted empty-note">Your Claude task “Ontario Professional Job Alerts” runs at 6:15 AM and 6:15 PM. Jobs it verifies will appear here after its next run.</div>}
    </div>

    <div className="section-head"><h2>Other matches <span className="small muted">(rough scores)</span></h2><a className="small muted" href="/recommended">See all →</a></div>
    <div className="card compact-list">
      {others.length
        ? others.map((item) => <JobRow job={item.job} family={item.family} key={item.job.id} />)
        : <div className="small muted empty-note">No other listings clear the eligibility checks right now.</div>}
    </div>
  </>;
}
