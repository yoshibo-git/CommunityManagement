'use client';

import { usePathname } from 'next/navigation';
import { useAuth } from './auth-context';
import { SiteFooter } from './site-footer';
import type { Theme } from '@/lib/theme';
import { ApplicationShell } from './application-shell';

export function WorkspaceFrame({ header, children, theme }: { header: React.ReactNode; children: React.ReactNode; theme: Theme }) {
  const pathname = usePathname();
  const { user } = useAuth();
  if (pathname === '/login') return <main id="noi-dung" tabIndex={-1}>{children}</main>;
  if (pathname === '/system' && user) {
    return <ApplicationShell user={user} theme={theme}>{children}</ApplicationShell>;
  }
  return <div className="site-shell">
    {header}
    <main id="noi-dung" tabIndex={-1}>{children}</main>
    <SiteFooter />
  </div>;
}
