'use client';

import Link from 'next/link';
import { Suspense, useEffect, useRef } from 'react';
import type { Theme } from '@/lib/theme';
import type { WorkspaceData } from '@/lib/workspace';
import { Icon } from './icon';
import { WorkspaceNavigation } from './workspace-navigation';
import { NotificationBell } from './notification-bell';
import { ThemeMenu } from './theme-menu';
import { DashboardLink } from './dashboard-link';
import { PageContainer } from './workspace-layout';
import { WorkspaceBack } from './workspace-back';
import styles from './workspace.module.css';

export function ApplicationShell({ user, theme, children }: {
  user: WorkspaceData['user']; theme: Theme; children: React.ReactNode;
}) {
  const drawer = useRef<HTMLDialogElement>(null);
  const close = () => drawer.current?.close();
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)');
    const syncDrawer = () => {
      if (desktop.matches) drawer.current?.close();
    };
    desktop.addEventListener('change', syncDrawer);
    return () => desktop.removeEventListener('change', syncDrawer);
  }, []);
  const brand = <Link className={styles.brand} href="/" aria-label="CM UTE — Trang chủ" onClick={close}>
    <strong>CM <span>UTE</span></strong>
  </Link>;
  return <div className={styles.shell}>
    <header className={styles.bar}>
        <button className={styles.mobile} aria-haspopup="dialog" aria-label="Mở menu" onClick={() => drawer.current?.showModal()}><Icon name="menu" /></button>
        {brand}
        <div className="signed-in-actions">
          <NotificationBell key={user.id} onNavigate={close} />
          <DashboardLink name={user.name} />
        </div>
        <ThemeMenu initialTheme={theme} />
    </header>
    <aside id="workspace-navigation" className={styles.rail} aria-label="Thanh bên">
      <Suspense><WorkspaceNavigation user={user} /></Suspense>
    </aside>
    <div className={styles.workspace}>
      <PageContainer>
        <Suspense><WorkspaceBack key={user.id} role={user.role} /></Suspense>
        {children}
      </PageContainer>
    </div>
    <dialog data-workspace-drawer className={styles.drawer} ref={drawer} aria-label="Điều hướng không gian làm việc">
      <div>{brand}<button aria-label="Đóng menu" onClick={close}><Icon name="close" /></button></div>
      <Suspense><WorkspaceNavigation user={user} onNavigate={close} /></Suspense>
    </dialog>
  </div>;
}
