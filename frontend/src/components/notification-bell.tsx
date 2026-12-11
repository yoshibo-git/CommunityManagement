'use client';
import Link from 'next/link';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from './auth-context';
import { Icon } from './icon';
import { useToast } from './toast';
import { isOfficerRole, isStudentRole, officerWorkspaceUrl, type WorkspaceData } from '@/lib/workspace';

const readEvent = 'community:notification-read';
const notificationDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });

function notificationHref(item: WorkspaceData['notifications'][number], role: WorkspaceData['user']['role']) {
  const activity = item.activityId ? `/system?view=activities&activity=${item.activityId}` : undefined;
  if (item.reviewId) {
    if (isOfficerRole(role)) return `/system?review=${item.reviewId}`;
    if (role === 'staff') return activity;
  }
  if (item.type === 'NOTI-03' && item.activityId) {
    if (isOfficerRole(role)) return `${officerWorkspaceUrl}&section=tasks&tab=mine&taskActivity=${item.activityId}`;
    if (role === 'staff' || isStudentRole(role)) return `/system?view=tasks&taskActivity=${item.activityId}`;
  }
  if (role === 'staff' || (isStudentRole(role) && ['NOTI-13', 'NOTI-14'].includes(item.type ?? ''))) return activity;
}

export function NotificationBell({ onNavigate }: { onNavigate: () => void }) {
  const { user } = useAuth();
  const userId = user?.id;
  const toast = useToast();
  const [{ items, unread }, setInbox] = useState<{ items: WorkspaceData['notifications']; unread: number }>({ items: [], unread: 0 });
  const marking = useRef(new Set<number>());
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (userId === undefined) return;
    let controller: AbortController;
    function load() {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      void fetch('/api/backend/notifications', { signal, cache: 'no-store' }).then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json() as { items: WorkspaceData['notifications']; unread: number };
        if (!signal.aborted) { setInbox(data); setError(false); setLoading(false); }
      }).catch(() => { if (!signal.aborted) { setError(true); setLoading(false); } });
    }
    function sync(event: Event) {
      const { userId: recipientId, id } = (event as CustomEvent<{ userId: number; id: number }>).detail;
      if (recipientId !== userId) return;
      setInbox((current) => current.items.some((item) => item.id === id && !item.read) ? {
        items: current.items.map((item) => item.id === id ? { ...item, read: true } : item),
        unread: Math.max(0, current.unread - 1),
      } : current);
    }
    load();
    window.addEventListener(readEvent, sync);
    return () => {
      controller.abort();
      window.removeEventListener(readEvent, sync);
    };
  }, [userId]);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) { if (!root.current?.contains(event.target as Node)) setOpen(false); }
    function escape(event: KeyboardEvent) { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus(); } }
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape, true);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape, true); };
  }, [open]);
  if (!user) return null;
  async function markRead(item: WorkspaceData['notifications'][number]) {
    if (item.read || marking.current.has(item.id)) return;
    marking.current.add(item.id);
    try {
      const response = await fetch(`/api/backend/notifications/${item.id}/read`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', keepalive: true,
      });
      if (!response.ok) throw new Error();
      window.dispatchEvent(new CustomEvent(readEvent, { detail: { userId, id: item.id } }));
    } catch {
      toast('error', 'Không thể đánh dấu thông báo đã đọc. Vui lòng thử lại.');
    } finally {
      marking.current.delete(item.id);
    }
  }
  return <div ref={root} className="header-notifications" onBlur={(event) => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <button ref={trigger} type="button" className="icon-button" aria-label={`Thông báo: ${unread} chưa đọc`} aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="bell" />{unread > 0 && <span className="notification-count">{unread}</span>}</button>
    {open && <section className="notification-panel" aria-label="Thông báo">
      <div className="notification-panel-heading">
        <h2>Thông báo</h2>
      </div>
      {loading ? <p role="status">Đang tải thông báo…</p> : error ? <p role="alert">Không thể tải thông báo. Vui lòng tải lại trang.</p> : items.length ? <ul>{items.map((item) => {
        const href = notificationHref(item, user.role);
        const content = <><strong>{item.title}</strong><span className="notification-content">{item.content}</span>
          <time dateTime={item.createdAt}>{notificationDate.format(new Date(item.createdAt))}</time></>;
        return <li key={item.id} data-read={item.read}>{href ? <Link className="notification-link" href={href} prefetch={false} onClick={() => {
          void markRead(item);
          setOpen(false);
          onNavigate();
        }}>{content}</Link> : item.read ? content : <button type="button" className="notification-link notification-read-button"
          onClick={() => void markRead(item)}>{content}</button>}</li>;
      })}</ul> : <p>Chưa có thông báo.</p>}
    </section>}
  </div>;
}
