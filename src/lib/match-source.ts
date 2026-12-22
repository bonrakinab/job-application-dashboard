import type { MatchScore } from './types';

// Where a job's score came from.
// - claude: the Claude scheduled task "Ontario Professional Job Alerts". Authoritative and locked
//   (a database trigger stops anything else overwriting it).
// - rough: rule-based keyword/location/seniority score from the discovery workers or the app. Free, no AI.
// - legacy: an older AI score (ChatGPT-era alerts or Gemini). Kept for history, shown as rough.
export type MatchSource = 'claude' | 'rough' | 'legacy';

export function matchSource(match?: Pick<MatchScore, 'model'> | null): MatchSource | undefined {
  if (!match) return undefined;
  const model = (match.model ?? '').toLowerCase();
  if (model.startsWith('claude-')) return 'claude';
  if (!model || model.startsWith('deterministic') || model.startsWith('stale:')) return 'rough';
  return 'legacy';
}

export function isClaudeVerdict(match?: Pick<MatchScore, 'model'> | null) {
  return matchSource(match) === 'claude';
}

export function matchSourceLabel(match?: Pick<MatchScore, 'model'> | null) {
  const source = matchSource(match);
  if (source === 'claude') return 'Claude verdict';
  if (source === 'rough' || source === 'legacy') return 'Rough score';
  return 'Not scored';
}

export function matchSourceHint(match?: Pick<MatchScore, 'model'> | null) {
  const source = matchSource(match);
  if (source === 'claude') return 'Scored by your Claude job-alert task, which read the posting and your profile.';
  if (source === 'legacy') return 'Older AI score kept for reference. Treat it as rough.';
  if (source === 'rough') return 'Rule-based estimate from title, skills keywords, location and seniority. Not an AI judgement.';
  return '';
}
