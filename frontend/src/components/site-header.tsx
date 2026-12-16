'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef, useState } from 'react';
import { Icon } from './icon';
import { useAuth } from './auth-context';
import { DashboardLink } from './dashboard-link';
import { NotificationBell } from './notification-bell';
import type { Theme } from '@/lib/theme';
import { ThemeMenu } from './theme-menu';

const navigation = [
  { href: '/', label: 'Trang chủ' },
  { href: '/#tin-tuc', label: 'Tin tức' },
  { href: '/#hoat-dong', label: 'Hoạt động' },
  { href: '/#lien-he', label: 'Liên hệ' },
];

export function SiteHeader({ initialTheme }: { initialTheme: Theme }) {
  const pathname = usePathname();
  const { user, status } = useAuth();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const links = navigation.map(({ href, label }) => pathname === '/' && href.includes('#') ? (
    <a key={href} href={href} onClick={() => dialog.current?.close()}>{label}</a>
  ) : (
    <Link key={href} href={href} aria-current={href === pathname ? 'page' : undefined} onClick={() => dialog.current?.close()}>{label}</Link>
  ));
  const actions = <>
    {!user && status === 'ready' && <Link href="/proposals" className="button button-outline" aria-current={pathname === '/proposals' ? 'page' : undefined} onClick={() => dialog.current?.close()}>Đề xuất hoạt động</Link>}
    {user ? <div className="signed-in-actions"><NotificationBell key={user.id} onNavigate={() => dialog.current?.close()} /><DashboardLink name={user.name} onNavigate={() => dialog.current?.close()} /></div> : status === 'ready' && <Link href="/login" className="button button-primary" aria-current={pathname === '/login' ? 'page' : undefined} onClick={() => dialog.current?.close()}>Đăng nhập</Link>}
  </>;

  return <>
    <header className="site-header">
      <div className="container header-inner">
        <Link className="brand" href="/" aria-label="CM UTE — Trang chủ"><strong>CM <span>UTE</span></strong></Link>
        <div className="header-actions">{actions}</div>
        <ThemeMenu initialTheme={initialTheme} />
        <button className="icon-button menu-trigger" type="button" aria-label="Mở menu" aria-expanded={open} aria-controls="mobile-navigation" onClick={() => { dialog.current?.showModal(); setOpen(true); }}><Icon name="menu" /></button>
      </div>
      <dialog id="mobile-navigation" ref={dialog} className={user ? 'mobile-drawer account-menu' : 'mobile-drawer'} onClose={() => setOpen(false)} aria-label="Điều hướng" onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)')).filter((control) => control.getClientRects().length > 0);
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }}>
        <div className="drawer-heading">
          {user ? <Link href="/" aria-current={pathname === '/' ? 'page' : undefined} onClick={() => dialog.current?.close()}>Trang chủ</Link> : <strong>Điều hướng</strong>}
          <button className="icon-button" type="button" aria-label="Đóng menu" onClick={() => dialog.current?.close()}><Icon name="close" /></button>
        </div>
        {user ? <nav aria-label="Điều hướng di động">
          <DashboardLink name={user.name} onNavigate={() => dialog.current?.close()} />
          <NotificationBell key={user.id} onNavigate={() => dialog.current?.close()} />
        </nav> : <>
          <nav aria-label="Điều hướng di động">{links}</nav>
          <div className="drawer-actions">{actions}</div>
        </>}
      </dialog>
    </header>
  </>;
}
