import { aiStatus } from '@/lib/ai';

export const dynamic = 'force-dynamic';

function present(...values: Array<string | undefined>) {
  return values.some((value) => Boolean(value));
}

export async function GET() {
  const ai = aiStatus();
  const checks = {
    supabase: present(process.env.SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_URL)
      && present(process.env.SUPABASE_SECRET_KEY, process.env.SUPABASE_SERVICE_ROLE_KEY),
    dashboardAuth: present(process.env.DASHBOARD_PASSWORD) && present(process.env.AUTH_SECRET),
    ai: ai.configured,
    gemini: ai.gemini,
    openrouter: ai.openrouter,
    openai: ai.openai,
  };
  const issues = [
    !checks.supabase ? 'Supabase persistence is not configured.' : null,
    !checks.dashboardAuth ? 'Dashboard authentication is not fully configured.' : null,
    !checks.ai ? `Selected AI provider ${ai.provider} is not configured.` : null,
  ].filter((value): value is string => Boolean(value));

  return Response.json({
    ok: checks.supabase && checks.dashboardAuth && checks.ai,
    degraded: issues.length > 0,
    mode: checks.supabase ? 'persistent' : 'demo',
    aiProvider: ai.provider,
    checks,
    issues,
    alerts: 'Job alert emails are sent by the Claude scheduled task "Ontario Professional Job Alerts", not by this app.',
    note: 'This endpoint reports configuration health without returning secret values.',
  }, {
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}
