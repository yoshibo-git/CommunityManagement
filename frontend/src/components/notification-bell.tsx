'use client';
import Link from 'next/link';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from './auth-context';
import { Icon } from './icon';
import { useToast } from './toast';
import type { WorkspaceData } from '@/lib/workspace';

const readEvent = 'community:notifications-read-all';

export function NotificationBell() {
  const { user } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState<WorkspaceData['notifications']>([]);
  const [unread, setUnread] = useState(0);
  const [marking, setMarking] = useState(false);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!user) return;
    let controller: AbortController;
    function load() {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      void fetch('/api/backend/notifications', { signal, cache: 'no-store' }).then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json() as { items: WorkspaceData['notifications']; unread: number };
        if (!signal.aborted) { setItems(data.items); setUnread(data.unread); setError(false); setLoading(false); }
      }).catch(() => { if (!signal.aborted) { setError(true); setLoading(false); } });
    }
    function sync(event: Event) {
      if ((event as CustomEvent<number>).detail !== user?.id) return;
      setUnread(0);
      setItems((current) => current.map((item) => ({ ...item, read: true })));
      load();
    }
    load();
    window.addEventListener(readEvent, sync);
    return () => {
      controller.abort();
      window.removeEventListener(readEvent, sync);
    };
  }, [user]);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) { if (!root.current?.contains(event.target as Node)) setOpen(false); }
    function escape(event: KeyboardEvent) { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus(); } }
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape, true);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape, true); };
  }, [open]);
  if (!user) return null;
  const userId = user.id;
  async function markAllRead() {
    if (marking || !unread) return;
    setMarking(true);
    try {
      const response = await fetch('/api/backend/notifications/read-all', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      if (!response.ok) throw new Error();
      window.dispatchEvent(new CustomEvent(readEvent, { detail: userId }));
    } catch {
      toast('error', 'Không thể đánh dấu thông báo đã đọc. Vui lòng thử lại.');
    } finally {
      setMarking(false);
    }
  }
  return <div ref={root} className="header-notifications" onBlur={(event) => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <button ref={trigger} type="button" className="icon-button" aria-label={`Thông báo: ${unread} chưa đọc`} aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="bell" />{unread > 0 && <span className="notification-count">{unread}</span>}</button>
    {open && <section className="notification-panel" aria-label="Thông báo">
      <div className="notification-panel-heading">
        <h2>Thông báo</h2>
        <button type="button" className="button button-outline" disabled={loading || error || !unread || marking} onClick={() => void markAllRead()}>
          {marking ? 'Đang đánh dấu…' : 'Đánh dấu tất cả đã đọc'}
        </button>
      </div>
      {loading ? <p role="status">Đang tải thông báo…</p> : error ? <p role="alert">Không thể tải thông báo. Vui lòng tải lại trang.</p> : items.length ? <ul>{items.map((item) => <li key={item.id}><strong>{item.reviewId ? <Link href={user?.role === 'staff' ? `/system?view=activities${item.activityId ? `&activity=${item.activityId}` : ''}` : `/system?review=${item.reviewId}`} onClick={() => setOpen(false)}>{item.title}</Link> : item.title}</strong><p>{item.content}</p><time dateTime={item.createdAt}>{new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(item.createdAt))}</time></li>)}</ul> : <p>Chưa có thông báo.</p>}
    </section>}
  </div>;
}
