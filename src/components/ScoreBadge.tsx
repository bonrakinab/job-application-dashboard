import type { MatchScore } from '@/lib/types';
import { matchSource, matchSourceHint } from '@/lib/match-source';

// One consistent score display: the number, plus whether it is Claude's verdict or a rough estimate.
export function ScoreBadge({ match, compact = false }: { match?: Pick<MatchScore, 'overall' | 'model'> | null; compact?: boolean }) {
  if (!match) return <span className="score-badge muted">—</span>;
  const source = matchSource(match);
  const claude = source === 'claude';
  return <span className={`score-badge ${claude ? 'is-claude' : 'is-rough'}`} title={matchSourceHint(match)}>
    <b className="score">{claude ? match.overall : `~${match.overall}`}</b>
    {compact ? null : <span className="muted">/100</span>}
    <span className={`score-source ${claude ? 'claude' : 'rough'}`}>{claude ? 'Claude' : 'rough'}</span>
  </span>;
}
