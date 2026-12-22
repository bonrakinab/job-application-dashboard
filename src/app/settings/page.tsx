import { ProfileEditor } from '@/components/ProfileEditor';
import { SourceManager } from '@/components/SourceManager';
import { configuredSources } from '@/connectors/registry';
import { aiStatus } from '@/lib/ai';
import { getCandidateProfile, isLiveMode } from '@/lib/store';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const [profile, sources] = await Promise.all([
    getCandidateProfile(),
    configuredSources(),
  ]);
  const ai = aiStatus();
  const configs: Array<[string, boolean, string]> = [
    ['Supabase', isLiveMode(), 'Persistent database'],
    ['AI provider', ai.configured, ai.provider === 'gemini' ? 'Gemini for default scoring and application packs' : 'OpenAI · scoring, research + application packs'],
    ['AI Gateway', ai.gateway, 'Optional fallback routing for default Gemini workflows'],
    ['Gemini key', ai.gemini, 'Direct Gemini fallback when AI Gateway is unavailable'],
    ['OpenRouter key', ai.openrouter, 'Required for user-selected Qwen and NVIDIA Nemotron ATS reviews'],
    ['OpenAI key', ai.openai, 'Optional paid provider when AI_PROVIDER=openai'],
    ['Dashboard auth', Boolean(process.env.DASHBOARD_PASSWORD && process.env.AUTH_SECRET), 'Private access gate'],
    ['ATS sources', sources.length > 0, `${sources.length} configured sources`],
  ];

  return <>
    <div className="topbar"><div><h1 className="title">Profile & settings</h1><div className="sub">Keep your résumé information current. The dashboard uses it for job matching and application documents.</div></div><form action="/api/auth/logout" method="post"><button className="btn ghost" type="submit">Sign out</button></form></div>
    {!isLiveMode() ? <div className="notice">Supabase is not connected, so saving is disabled. You can still use CANDIDATE_PROFILE_JSON as a private Vercel environment variable for first boot.</div> : null}
    <ProfileEditor initial={profile}/>

    <div className="section-head"><h2>Job alerts</h2></div>
    <div className="card"><b>Sent by your Claude scheduled task</b><p className="small muted">“Ontario Professional Job Alerts” runs at 6:15 AM and 6:15 PM (Toronto), verifies each job on the employer’s own page, emails the verified ones, and adds them here marked as Claude-verified. This dashboard doesn’t send email or need a Gmail connection.</p></div>

    <div className="settings-stack" style={{ marginTop: 22 }}>
      <details className="advanced-panel">
        <summary>Job sources</summary>
        <div className="advanced-panel-body"><SourceManager sources={sources} canPersist={isLiveMode()}/></div>
      </details>
      <details className="advanced-panel">
        <summary>Technical status</summary>
        <div className="advanced-panel-body">
          <div className="grid config-grid">{configs.map(([name, on, desc]) => <div className="config" key={name}><b><span className={`status-dot ${on ? 'on' : ''}`}/>{name}</b><span>{on ? 'Ready' : 'Needs attention'} · {desc}</span></div>)}</div>
          {ai.provider === 'gemini' ? <p className="small muted">Gemini is used for the default workflow. In ATS Analyzer, your selected model is respected: Gemini models use Google, while Qwen and NVIDIA Nemotron models use OpenRouter. Company web research still requires the OpenAI connection.</p> : null}
        </div>
      </details>
    </div>
  </>;
}
