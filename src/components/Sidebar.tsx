'use client';

import { usePathname } from 'next/navigation';

const primaryLinks = [
  { href: '/', label: 'Home', match: (p: string) => p === '/' },
  { href: '/recommended', label: 'Jobs', match: (p: string) => ['/recommended', '/jobs', '/fresh-openings', '/customer-service', '/part-time-jobs', '/target-jobs'].some((base) => p === base || p.startsWith(`${base}/`)) },
  { href: '/applications', label: 'Applications', match: (p: string) => p.startsWith('/applications') },
  { href: '/recruiters', label: 'Recruiters', match: (p: string) => p.startsWith('/recruiters') },
  { href: '/ats-analyzer', label: 'ATS analyzer', match: (p: string) => p.startsWith('/ats-analyzer') },
  { href: '/settings', label: 'Profile & settings', match: (p: string) => p.startsWith('/settings') },
];

function NavigationLinks({ className }: { className: string }) {
  const pathname = usePathname() || '/';
  return <nav className={className} aria-label="Primary navigation">
    {primaryLinks.map((link) => {
      const active = link.match(pathname);
      return <a href={link.href} key={link.href} className={active ? 'active' : undefined} aria-current={active ? 'page' : undefined}>{link.label}</a>;
    })}
  </nav>;
}

export function Sidebar() {
  return <>
    <aside className="sidebar">
      <a className="brand" href="/" aria-label="Job dashboard">JOB <span>DASHBOARD</span></a>
      <NavigationLinks className="nav" />
      <div className="side-foot"><a href="/workspace">More tools →</a><br />Alerts come from your Claude task at 6:15 AM / PM.</div>
    </aside>

    <header className="mobile-header">
      <a className="brand mobile-brand" href="/" aria-label="Job dashboard">JOB <span>DASHBOARD</span></a>
      <details className="mobile-menu">
        <summary aria-label="Open navigation menu">
          <span>Menu</span>
          <span className="mobile-menu-icon" aria-hidden="true">☰</span>
        </summary>
        <div className="mobile-menu-panel">
          <NavigationLinks className="mobile-nav" />
          <a className="mobile-menu-note" href="/workspace">More tools →</a>
        </div>
      </details>
    </header>
  </>;
}
