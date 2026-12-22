import test from 'node:test';
import assert from 'node:assert/strict';
import { groundExtractedProfile, groundJobAnalysis } from './ai-grounding';
import type { CandidateProfile, Job, MatchScore } from './types';

const profile: CandidateProfile = {
  name: 'Arnob Banik', targetTitles: ['ERP Analyst'], preferredLocations: ['Ontario'],
  skills: ['Python', 'SQL', 'Oracle Fusion ERP', 'BI Publisher', 'JIRA'],
  experience: [{ organization: 'Banglalink', title: 'Enterprise Solutions Specialist Engineer', bullets: ['Configured Oracle Fusion ERP Financials tax rules and BI Publisher reports with SQL.'] }],
  degrees: [{ institution: 'University of Windsor', degree: 'MSc', field: 'Computer Science' }],
};
const job: Job = {
  externalId: 'x', source: 'test', sourceKey: 'test', url: '', title: 'ERP Analyst', company: 'Acme', location: 'Toronto, ON',
  description: 'We need an ERP Analyst with Oracle Fusion ERP and SQL experience. Experience with SAP S/4HANA is preferred. Power BI is an asset. Hybrid in Toronto.',
};
const base: MatchScore = {
  jobId: 'x', overall: 82, skills: 80, experience: 80, education: 90, domain: 80, location: 100, recommendation: 'strong',
  blockers: [], strengths: [], gaps: [], mustHave: [], preferred: [], matchedSkills: [], missingSkills: [], explanation: 'Good fit.',
};

test('drops matched skills the candidate does not have and requirements the job never mentions', () => {
  const out = groundJobAnalysis({
    ...base,
    matchedSkills: ['Oracle Fusion ERP', 'SQL', 'Kubernetes'],
    missingSkills: ['SAP S/4HANA', 'Python', 'Salesforce'],
    mustHave: ['Oracle Fusion ERP experience', 'Active security clearance'],
    preferred: ['SAP S/4HANA experience'],
    strengths: ['Oracle Fusion ERP tax rule configuration with SQL', 'Led Kubernetes migrations at Google'],
  }, job, profile);
  assert.deepEqual(out.matchedSkills, ['Oracle Fusion ERP', 'SQL']);
  assert.deepEqual(out.missingSkills, ['SAP S/4HANA']);
  assert.deepEqual(out.mustHave, ['Oracle Fusion ERP experience']);
  assert.deepEqual(out.preferred, ['SAP S/4HANA experience']);
  assert.equal(out.strengths.length, 1);
  assert.match(out.explanation, /removed/);
});

test('an invented blocker cannot force a good job to skip, but a real one still does', () => {
  const invented = groundJobAnalysis({ ...base, overall: 49, recommendation: 'skip', blockers: ['Canadian citizenship required'] }, job, profile);
  assert.equal(invented.blockers.length, 0);
  assert.notEqual(invented.recommendation, 'skip');
  const realJob = { ...job, description: `${job.description} Canadian citizenship is required for this role.` };
  const real = groundJobAnalysis({ ...base, blockers: ['Canadian citizenship required'] }, realJob, profile);
  assert.equal(real.recommendation, 'skip');
  assert.ok(real.overall <= 49);
});

test('rule-based blockers are always kept', () => {
  const out = groundJobAnalysis({ ...base, blockers: ['Role requires 8+ years of senior experience'] }, job, profile, ['Role requires 8+ years of senior experience']);
  assert.equal(out.blockers.length, 1);
  assert.equal(out.recommendation, 'skip');
});

test('removes skills, bullets and degrees an AI extraction invented from an uploaded résumé', () => {
  const resumeText = 'Arnob Banik\nBanglalink — Enterprise Solutions Specialist Engineer\nConfigured Oracle Fusion ERP Financials tax rules and BI Publisher reports with SQL.\nSkills: Python, SQL, JIRA\nMSc Computer Science, University of Windsor';
  const { profile: out, removed } = groundExtractedProfile({
    ...profile,
    skills: ['Python', 'SQL', 'JIRA', 'Kubernetes', 'AWS'],
    experience: [
      { organization: 'Banglalink', title: 'Enterprise Solutions Specialist Engineer', bullets: ['Configured Oracle Fusion ERP Financials tax rules and BI Publisher reports with SQL.', 'Led a team of 12 engineers migrating to AWS.'] },
      { organization: 'Google', title: 'Senior Engineer', bullets: ['Built search.'] },
    ],
    degrees: [{ institution: 'University of Windsor', degree: 'MSc', field: 'Computer Science' }, { institution: 'MIT', degree: 'PhD', field: 'Physics' }],
  }, resumeText);
  assert.deepEqual(out.skills, ['Python', 'SQL', 'JIRA']);
  assert.equal(out.experience?.length, 1);
  assert.equal(out.experience?.[0].bullets.length, 1);
  assert.equal(out.degrees?.length, 1);
  assert.equal(removed, 5);
});
