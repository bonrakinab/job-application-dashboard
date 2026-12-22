import { containsTerm } from './resume-evidence-guards';
import type { CandidateProfile, Job, MatchScore } from './types';

// Post-checks for AI output. The models are asked to stay factual, but nothing they return is
// trusted until it is found in the source text: the candidate's profile / uploaded résumé, or the
// job description. Unsupported items are dropped and counted, never rewritten into something else.

const STOP = new Set('a an the and or for from of on in to with by using through via as into at be is are will must should can our your you we this that their its experience ability skills skill knowledge strong good excellent proven working work years year plus preferred required requirement requirements including such other related'.split(' '));

function words(value: string) {
  return (value.toLowerCase().match(/[a-z0-9]+(?:[+#.][a-z0-9+#]*)*/g) ?? [])
    .map((w) => w.replace(/\.$/, ''))
    .filter((w) => w.length > 1 && !STOP.has(w));
}

/** Share of an item's content words that appear in the source text (0..1). */
export function overlap(item: string, source: string) {
  const itemWords = [...new Set(words(item))];
  if (!itemWords.length) return 0;
  const sourceWords = new Set(words(source));
  return itemWords.filter((w) => sourceWords.has(w)).length / itemWords.length;
}

export function profileText(profile: CandidateProfile) {
  return [
    profile.headline, profile.summary,
    ...profile.skills,
    ...(profile.skillGroups ?? []).flatMap((group) => [group.label, ...group.skills]),
    ...(profile.experience ?? []).flatMap((item) => [item.title, item.organization, ...item.bullets, ...(item.skills ?? [])]),
    ...(profile.projects ?? []).flatMap((item) => [item.name, item.description, ...(item.bullets ?? []), ...(item.skills ?? [])]),
    ...(profile.degrees ?? []).flatMap((item) => [item.degree, item.field, item.institution, ...(item.coursework ?? [])]),
    ...(profile.certifications ?? []), ...(profile.courses ?? []), ...(profile.languages ?? []), ...(profile.workAuthorization ?? []),
  ].filter(Boolean).join('\n');
}

function jobText(job: Job) {
  return [job.title, job.company, job.location, job.employmentType, job.description].filter(Boolean).join('\n');
}

const dedupe = (items: string[]) => [...new Map(items.map((item) => [item.trim().toLowerCase(), item.trim()])).values()].filter(Boolean);

/**
 * Ground an AI job analysis against the profile and the job description.
 * - matched skills must be in the profile; missing skills must be in the job and not in the profile
 * - requirements must come from the job description
 * - AI-added blockers must be grounded in the job description (a wrong blocker hides a good job)
 * - strengths must be mostly about things in the profile
 */
export function groundJobAnalysis(match: MatchScore, job: Job, profile: CandidateProfile, ruleBlockers: string[] = []): MatchScore {
  const pText = profileText(profile);
  const jText = jobText(job);
  let dropped = 0;
  const keep = <T,>(items: T[] | undefined, ok: (item: T) => boolean) => {
    const list = items ?? [];
    const kept = list.filter(ok);
    dropped += list.length - kept.length;
    return kept;
  };

  const inProfile = (term: string) => containsTerm(pText, term) || overlap(term, pText) >= 0.8;
  const inJob = (term: string) => containsTerm(jText, term) || overlap(term, jText) >= 0.6;

  const matchedSkills = keep(match.matchedSkills, (skill) => inProfile(skill));
  const movedToMatched = (match.missingSkills ?? []).filter((skill) => inProfile(skill) && inJob(skill));
  const missingSkills = keep(match.missingSkills, (skill) => inJob(skill) && !inProfile(skill));
  dropped -= movedToMatched.length; // not hallucinated, just misfiled
  const mustHave = keep(match.mustHave, (item) => overlap(item, jText) >= 0.5);
  const preferred = keep(match.preferred, (item) => overlap(item, jText) >= 0.5);
  const strengths = keep(match.strengths, (item) => overlap(item, `${pText}\n${jText}`) >= 0.5 && overlap(item, pText) >= 0.3);
  const gaps = keep(match.gaps, (item) => overlap(item, `${pText}\n${jText}`) >= 0.4);
  const ruleSet = new Set(ruleBlockers.map((b) => b.toLowerCase()));
  const blockers = keep(match.blockers, (item) => ruleSet.has(item.toLowerCase()) || overlap(item, jText) >= 0.4);

  const removedBlockers = (match.blockers?.length ?? 0) - blockers.length;
  let overall = match.overall;
  let recommendation = match.recommendation;
  // If the only blockers were unsupported, undo the forced "skip" cap they caused.
  if (removedBlockers > 0 && !blockers.length && recommendation === 'skip') {
    recommendation = overall >= 80 ? 'strong' : overall >= 65 ? 'reasonable' : overall >= 45 ? 'stretch' : 'skip';
  }
  if (blockers.length) { overall = Math.min(overall, 49); recommendation = 'skip'; }

  const note = dropped > 0 ? ` (${dropped} AI-suggested item${dropped === 1 ? '' : 's'} removed because they weren't found in your profile or the job posting.)` : '';
  return {
    ...match,
    overall,
    recommendation,
    matchedSkills: dedupe([...matchedSkills, ...movedToMatched]),
    missingSkills: dedupe(missingSkills),
    mustHave: dedupe(mustHave),
    preferred: dedupe(preferred),
    strengths,
    gaps,
    blockers,
    explanation: `${match.explanation ?? ''}${note}`.trim(),
  };
}

/**
 * Ground a profile the AI extracted from an uploaded résumé against the résumé's own text.
 * Skills, bullets, projects and degrees the résumé doesn't contain are removed.
 */
export function groundExtractedProfile(profile: CandidateProfile, resumeText: string): { profile: CandidateProfile; removed: number } {
  let removed = 0;
  const keep = <T,>(items: T[] | undefined, ok: (item: T) => boolean) => {
    const list = items ?? [];
    const kept = list.filter(ok);
    removed += list.length - kept.length;
    return kept;
  };
  const term = (value: string) => containsTerm(resumeText, value) || overlap(value, resumeText) >= 0.8;
  const line = (value: string) => overlap(value, resumeText) >= 0.6;

  const experience = keep(profile.experience, (item) => term(item.organization) || term(item.title))
    .map((item) => ({ ...item, bullets: keep(item.bullets, line), skills: keep(item.skills, term) }));
  const projects = keep(profile.projects, (item) => term(item.name) || line(item.description))
    .map((item) => ({ ...item, bullets: keep(item.bullets, line), skills: keep(item.skills, term) }));
  const degrees = keep(profile.degrees, (item) => term(item.institution) || line(`${item.degree} ${item.field ?? ''}`))
    .map((item) => ({ ...item, coursework: keep(item.coursework, term) }));

  const grounded: CandidateProfile = {
    ...profile,
    skills: keep(profile.skills, term),
    skillGroups: profile.skillGroups?.map((group) => ({ ...group, skills: keep(group.skills, term) })).filter((group) => group.skills.length),
    certifications: keep(profile.certifications, line),
    courses: keep(profile.courses, term),
    languages: keep(profile.languages, term),
    experience,
    projects,
    degrees,
  };
  return { profile: grounded, removed };
}
