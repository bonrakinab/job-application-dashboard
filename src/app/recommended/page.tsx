import { PortalSearchPanel } from '@/components/PortalSearchPanel';
import { RecommendedJobsClient } from '@/components/RecommendedJobsClient';
import { JobsNav } from '@/components/JobsNav';
import { isMainCareerJob } from '@/lib/part-time-jobs';
import { rankRecommendedJobs } from '@/lib/recommendations';
import { filterJobsForSearchProfile, profileForSearch } from '@/lib/search-profiles';
import { getCandidateProfile, listJobsWithClaudeVerified, listSearchProfiles } from '@/lib/store';
import { isClaudeVerdict } from '@/lib/match-source';

export const dynamic = 'force-dynamic';

export default async function RecommendedJobsPage({ searchParams }: { searchParams: Promise<{ profile?: string; claude?: string }> }) {
  const params = await searchParams;
  const claudeOnly = params.claude === '1';
  const [allJobs, profile, searchProfiles] = await Promise.all([listJobsWithClaudeVerified(700), getCandidateProfile(), listSearchProfiles()]);
  const jobs = allJobs.filter(isMainCareerJob);
  const selectedProfile = params.profile ? searchProfiles.find((item) => item.id === params.profile && item.enabled) : undefined;
  const effectiveProfile = profileForSearch(profile, selectedProfile);
  const searchJobs = filterJobsForSearchProfile(jobs, selectedProfile);
  const recommendations = rankRecommendedJobs(searchJobs, effectiveProfile)
    .filter((item) => !selectedProfile || item.match.overall >= selectedProfile.minMatch)
    .filter((item) => !claudeOnly || isClaudeVerdict(item.match));

  return <>
    <div className="topbar simple-topbar">
      <div>
        <h1 className="title">{claudeOnly ? 'Verified by Claude' : 'Best matches'}</h1>
        <div className="sub">{claudeOnly ? 'Jobs your Claude alert task checked on the employer’s own page and scored against your profile.' : 'Claude-verified jobs first, then other matches ranked by a rough rule-based score.'}</div>
      </div>
    </div>

    <JobsNav />

    {selectedProfile ? <div className="active-search-banner"><div><b>{selectedProfile.name}</b><span>{selectedProfile.description}</span></div><a href="/recommended">Clear filter</a></div> : null}

    {claudeOnly && !recommendations.length ? <div className="card small muted">No Claude-verified jobs yet. Your Claude task runs at 6:15 AM and 6:15 PM and adds the jobs it verifies here.</div> : null}

    <RecommendedJobsClient items={recommendations} searchProfiles={searchProfiles} selectedProfileId={selectedProfile?.id} />

    <details className="advanced-panel">
      <summary>More ways to search</summary>
      <div className="advanced-panel-body">
        <p className="small muted">Open searches on external job sites when you need more results.</p>
        <PortalSearchPanel />
      </div>
    </details>
  </>;
}
