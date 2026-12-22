'use client';
import { Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

const links = [
  { href: '/recommended?claude=1', label: 'Verified by Claude' },
  { href: '/recommended', label: 'Best matches' },
  { href: '/fresh-openings', label: 'Recent' },
  { href: '/jobs', label: 'All jobs' },
  { href: '/part-time-jobs', label: 'Part-time' },
  { href: '/customer-service', label: 'Customer service' },
];
const extra = [
  { href: '/target-jobs', label: 'Fortune 500' },
  { href: '/jobs/new', label: '+ Add a job' },
];

function JobsNavInner() {
  const pathname = usePathname();
  const params = useSearchParams();
  const current = (href: string) => {
    const [path, query] = href.split('?');
    if (path !== pathname) return false;
    return query ? params?.get('claude') === '1' : params?.get('claude') !== '1';
  };
  return <nav className="subnav" aria-label="Job views">
    {links.map((link) => <a href={link.href} key={link.href} aria-current={current(link.href) ? 'page' : undefined}>{link.label}</a>)}
    <span className="subnav-extra">{extra.map((link) => <a href={link.href} key={link.href} aria-current={current(link.href) ? 'page' : undefined}>{link.label}</a>)}</span>
  </nav>;
}

// useSearchParams needs a Suspense boundary; the fallback is the same nav without the active marker.
export function JobsNav() {
  return <Suspense fallback={<nav className="subnav" aria-label="Job views">{[...links, ...extra].map((link) => <a href={link.href} key={link.href}>{link.label}</a>)}</nav>}><JobsNavInner /></Suspense>;
}
