'use client';

import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { SystemActivity } from '@/lib/workspace';
import { useToast } from './toast';

const types = ['check_in', 'check_out'] as const;
const vietnamTime = (value?: string) => value ? new Date(Date.parse(value) + 7 * 3600000).toISOString().slice(0, 19) : '';
const sessionDate = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short' });
const sessionTime = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', timeStyle: 'short' });

export function AttendanceSessionDetails({ sessions }: { sessions: SystemActivity['sessions'] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  return <>
    <button type="button" className="button button-outline" onClick={() => dialog.current?.showModal()}>Xem chi tiết</button>
    <dialog ref={dialog} className="surface face-guide" aria-labelledby={titleId}>
      <h2 id={titleId}>Chi tiết phiên điểm danh</h2>
      {sessions.length ? <ul className="attendance-session-list">{sessions.map((session) => {
        const start = new Date(session.startAt);
        const end = new Date(session.endAt);
        const startDay = sessionDate.format(start);
        const endDay = sessionDate.format(end);
        return <li key={`${session.type}:${session.startAt}`}>
          <strong>{session.type === 'check_in' ? 'Check-in' : 'Check-out'}</strong>
          <div className="attendance-session-schedule">
            <span><time dateTime={session.startAt}>{sessionTime.format(start)}</time> – <time dateTime={session.endAt}>{sessionTime.format(end)}</time></span>
            <span>{startDay === endDay ? startDay : `${startDay} – ${endDay}`}</span>
          </div>
        </li>;
      })}</ul> : <p>Chưa có phiên điểm danh.</p>}
      <form method="dialog" className="face-guide-actions">
        <button type="submit" className="button button-outline">Đóng</button>
      </form>
    </dialog>
  </>;
}

export function AttendanceConfiguration({ activity, serverTime }: { activity: SystemActivity; serverTime: string }) {
  const [type, setType] = useState<(typeof types)[number]>('check_in');
  const [pending, setPending] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [clock, setClock] = useState<number>();
  const [cancelledRevisions, setCancelledRevisions] = useState<Set<string>>(() => new Set());
  const projection = useRef<HTMLDialogElement>(null);
  const projectionTitleId = useId();
  const cancelDialog = useRef<HTMLDialogElement>(null);
  const cancelTitleId = useId();
  const router = useRouter();
  const toast = useToast();
  const session = activity.sessions.find((item) => item.type === type && !cancelledRevisions.has(item.revision ?? ''));
  const scheduledStart = session?.status === 'scheduled' || session?.status === 'scheduled_reopen'
    ? Date.parse(session.startAt) : null;
  const snapshot = Date.parse(serverTime);
  const now = Math.max(snapshot, clock ?? snapshot);
  const remaining = scheduledStart === null ? 0 : Math.ceil((scheduledStart - now) / 1000);
  const countdown = remaining > 0 ? [
    Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60,
  ].map((value) => String(value).padStart(2, '0')).join(':') : null;
  useEffect(() => {
    if (scheduledStart === null) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setClock(current);
      if (current >= scheduledStart) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [scheduledStart]);
  const qrMessage = session?.status === 'open' ? 'Dịch vụ cấp mã QR chưa khả dụng.' : 'Chưa có mã QR cho phiên này.';
  const canEdit = !session || (session.status === 'scheduled' && Date.parse(session.startAt) > now && !!session.revision);

  async function submit(form?: FormData) {
    const revision = session?.revision;
    if (pending || refreshing || !canEdit || (!form && !revision)) return;
    setPending(true);
    try {
      const body = form ? {
        type, revision,
        startAt: new Date(`${form.get('startAt')}+07:00`).toISOString(),
        endAt: new Date(`${form.get('endAt')}+07:00`).toISOString(),
        radius: Number(form.get('radius')),
      } : { type, revision };
      const response = await fetch(`/api/backend/activities/${activity.id}/attendance-sessions${form ? '' : '/cancel'}`, {
        method: form && session ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const { message } = await response.json() as { message?: string };
        toast('error', message ?? (form ? 'Không thể lưu cấu hình phiên điểm danh.' : 'Không thể hủy phiên điểm danh.'));
        return;
      }
      if (!form && revision) {
        setCancelledRevisions((current) => new Set(current).add(revision));
        cancelDialog.current?.close();
      }
      toast('success', form ? 'Đã lưu cấu hình phiên điểm danh.' : 'Đã hủy phiên điểm danh.');
      startTransition(() => router.refresh());
    } catch {
      toast('error', 'Không thể xác nhận kết quả. Vui lòng tải lại để kiểm tra.');
    } finally {
      setPending(false);
    }
  }

  return <div className="activity-detail-grid">
    <section className="surface activity-detail">
      <div className="activity-detail-section-heading"><h2>Cấu hình phiên điểm danh</h2></div>
      <div className="evidence-tabs" role="group" aria-label="Loại phiên điểm danh">
        {types.map((item) => <button key={item} type="button" className="button button-outline" disabled={pending} aria-pressed={type === item} onClick={() => setType(item)}>
          {item === 'check_in' ? 'Check-in' : 'Check-out'}
        </button>)}
      </div>
      <form key={`${type}:${session?.revision ?? ''}`} onSubmit={(event) => { event.preventDefault(); void submit(new FormData(event.currentTarget)); }}>
        <fieldset className="ongoing-activity-fields" disabled={!canEdit || pending || refreshing}>
          <label className="field">Bắt đầu<input type="datetime-local" name="startAt" step="1" defaultValue={vietnamTime(session?.startAt)} required /></label>
          <label className="field">Kết thúc<input type="datetime-local" name="endAt" step="1" defaultValue={vietnamTime(session?.endAt)} required /></label>
          <label className="field">Bán kính GPS (m)<input type="number" name="radius" min="30" max="300" defaultValue={session?.radius ?? 100} required /></label>
        </fieldset>
        {!canEdit && <p className="field-hint">Phiên này không thể chỉnh sửa.</p>}
        {canEdit && <div className="face-guide-actions">
          {session && <button type="button" className="button button-outline activity-danger" disabled={pending || refreshing} onClick={() => cancelDialog.current?.showModal()}>Hủy</button>}
          <button type="submit" className="button button-primary" disabled={pending || refreshing}>Lưu</button>
        </div>}
      </form>
      <dialog ref={cancelDialog} className="surface face-guide" aria-labelledby={cancelTitleId}
        onCancel={(event) => { if (pending) event.preventDefault(); }}>
        <h2 id={cancelTitleId}>Xác nhận hủy phiên</h2>
        <p>Bạn có muốn hủy phiên {type === 'check_in' ? 'Check-in' : 'Check-out'} đã cấu hình?</p>
        <div className="face-guide-actions">
          <button type="button" className="button button-outline" disabled={pending} onClick={() => cancelDialog.current?.close()}>Giữ phiên</button>
          <button type="button" className="button button-outline activity-danger" disabled={!canEdit || pending || refreshing}
            onClick={() => void submit()}>{pending ? 'Đang hủy…' : 'Hủy phiên'}</button>
        </div>
      </dialog>
    </section>
    <section className="surface activity-detail">
      <div className="activity-detail-section-heading"><h2>Mã QR điểm danh</h2></div>
      <div className="attendance-qr-preview">
        {(countdown || !session) && <p role="timer">Còn <strong>{countdown ?? 'hh:mm:ss'}</strong> để bắt đầu điểm danh</p>}
        <div className="attendance-qr-placeholder" aria-hidden="true" />
        <p>{qrMessage}</p>
        <button type="button" className="button button-outline" onClick={() => projection.current?.showModal()}>Trình chiếu</button>
      </div>
      <dialog ref={projection} className="surface face-guide activity-lightbox" aria-labelledby={projectionTitleId}>
        <div className="activity-lightbox-header">
          <h2 id={projectionTitleId}>Mã QR điểm danh</h2>
          <button type="button" className="button button-outline" onClick={() => projection.current?.close()}>Đóng</button>
        </div>
        <div className="attendance-qr-preview">
          {(countdown || !session) && <p role="timer">Còn <strong>{countdown ?? 'hh:mm:ss'}</strong> để bắt đầu điểm danh</p>}
          <div className="attendance-qr-placeholder attendance-qr-placeholder-large" aria-hidden="true" />
          <p>{qrMessage}</p>
        </div>
      </dialog>
    </section>
  </div>;
}
