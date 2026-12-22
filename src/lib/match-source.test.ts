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
