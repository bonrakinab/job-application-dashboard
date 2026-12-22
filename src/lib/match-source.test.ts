import test from 'node:test';
import assert from 'node:assert/strict';
import { isClaudeVerdict, matchSource, matchSourceLabel } from './match-source';
import { jobMatchNeedsRefresh } from './store';

test('labels Claude verdicts, rough rule-based scores and older AI scores', () => {
  assert.equal(matchSource({ model: 'claude-job-alert-v1' }), 'claude');
  assert.equal(matchSource({ model: 'deterministic-edge-v3' }), 'rough');
  assert.equal(matchSource({ model: 'stale:profile-saved' }), 'rough');
  assert.equal(matchSource({ model: 'chatgpt-web-search-v2' }), 'legacy');
  assert.equal(matchSource({ model: 'gemini-3.8-flash' }), 'legacy');
  assert.equal(matchSourceLabel({ model: 'gemini-3.8-flash' }), 'Rough score');
  assert.equal(matchSourceLabel({ model: 'claude-job-alert-v1' }), 'Claude verdict');
  assert.equal(matchSource(undefined), undefined);
});

test('a Claude verdict never needs re-scoring, even for another profile', () => {
  const claude = { model: 'claude-job-alert-v1', profileId: 'default' } as any;
  assert.equal(isClaudeVerdict(claude), true);
  assert.equal(jobMatchNeedsRefresh(claude, 'default'), false);
  assert.equal(jobMatchNeedsRefresh(claude, 'part-time'), false);
  assert.equal(jobMatchNeedsRefresh({ model: 'stale:profile-saved', profileId: 'default' } as any, 'default'), true);
});

test('Every Claude-emailed job ranks first and stays visible, even a stretch with blockers', async () => {
  const { rankRecommendedJobs } = await import('./recommendations');
  const profile = { name: 'A', targetTitles: ['Software Engineer'], preferredLocations: ['Ontario'], skills: ['Python'] } as any;
  const base = { source: 'test', sourceKey: 't', url: 'https://x', location: 'Toronto, ON', description: 'Python role', validityStatus: 'active' };
  const m = (overall: number, model: string, recommendation: string) => ({ overall, skills: overall, experience: overall, education: overall, domain: overall, location: overall, recommendation, blockers: [], strengths: [], gaps: [], mustHave: [], preferred: [], matchedSkills: [], missingSkills: [], explanation: 'x', model });
  const jobs = [
    { ...base, id: 'rough', externalId: 'r', title: 'Software Engineer', company: 'A', match: m(90, 'deterministic-edge-v3', 'exceptional') },
    { ...base, id: 'claude', externalId: 'c', title: 'Medical Records Clerk', company: 'B', match: m(72, 'claude-job-alert-v1', 'reasonable') },
    { ...base, id: 'claude-skip', externalId: 's', title: 'Ward Clerk', company: 'C', match: m(40, 'claude-job-alert-v1', 'skip') },
  ] as any;
  const ranked = rankRecommendedJobs(jobs, profile).map((item) => item.job.id);
  assert.deepEqual(ranked, ['claude', 'claude-skip', 'rough']);
});
