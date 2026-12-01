'use client';

import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { toDataURL } from 'qrcode';
import type { SystemActivity } from '@/lib/workspace';
import { useToast } from './toast';
import { DateTimeField } from './date-time-field';

const types = ['check_in', 'check_out'] as const;
const sessionDate = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short' });
const sessionTime = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', timeStyle: 'short' });
const formatCountdown = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((value) => String(value).padStart(2, '0')).join(':');
};

function AttendanceSessionSchedule({ sessions }: { sessions: SystemActivity['sessions'] }) {
  return sessions.length ? <ul className="attendance-session-list">{sessions.map((session) => {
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
  })}</ul> : <p>Chưa có phiên điểm danh.</p>;
}

export function AttendanceSessionDetails({ sessions }: { sessions: SystemActivity['sessions'] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  return <>
    <button type="button" className="button button-outline" onClick={() => dialog.current?.showModal()}>Xem chi tiết</button>
    <dialog ref={dialog} className="surface face-guide" aria-labelledby={titleId}>
      <h2 id={titleId}>Chi tiết phiên điểm danh</h2>
      <AttendanceSessionSchedule sessions={sessions} />
      <form method="dialog" className="face-guide-actions">
        <button type="submit" className="button button-outline">Đóng</button>
      </form>
    </dialog>
  </>;
}

export function AttendanceConfiguration({ activity, serverTime }: { activity: SystemActivity; serverTime: string }) {
  const awaitingReview = activity.status === 'pending_completed';
  const draft = activity.status === 'draft';
  const paused = activity.status === 'pending_issues';
  const [type, setType] = useState<(typeof types)[number]>(awaitingReview ? 'check_out' : 'check_in');
  const endedCheckIn = awaitingReview && type === 'check_in';
  const [pending, setPending] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [clock, setClock] = useState<number>();
  const [qr, setQr] = useState<{ sessionId: number; image: string; validUntil: number }>();
  const [cancelledRevisions, setCancelledRevisions] = useState<Set<string>>(() => new Set());
  const projection = useRef<HTMLDialogElement>(null);
  const projectionTitleId = useId();
  const cancelDialog = useRef<HTMLDialogElement>(null);
  const cancelTitleId = useId();
  const router = useRouter();
  const toast = useToast();
  const session = activity.sessions.find((item) => item.type === type && !cancelledRevisions.has(item.revision ?? ''));
  const sessionId = session?.id;
  const sessionStart = session ? Date.parse(session.startAt) : null;
  const sessionEnd = session ? Date.parse(session.endAt) : null;
  const snapshot = Date.parse(serverTime);
  const now = Math.max(snapshot, clock ?? snapshot);
  const activityEnd = Date.parse(activity.endAt ?? '');
  const checkoutDeadline = activityEnd + 2 * 60 * 60 * 1000;
  const unconfiguredCheckout = awaitingReview && type === 'check_out' && !session;
  const checkoutExpired = unconfiguredCheckout && now >= checkoutDeadline;
  const clockEnd = unconfiguredCheckout && Number.isFinite(checkoutDeadline) ? checkoutDeadline : sessionEnd;
  const finished = endedCheckIn || (!!session && (['closed', 'manually_closed', 'locked'].includes(session.status) || (sessionEnd !== null && now >= sessionEnd)));
  const inWindow = !finished && sessionStart !== null && sessionEnd !== null && sessionStart <= now && now < sessionEnd;
  const shouldIssue = !draft && !paused && inWindow && !!session && ['scheduled', 'scheduled_reopen', 'open'].includes(session.status);
  useEffect(() => {
    if (draft || endedCheckIn || clockEnd === null) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setClock(current);
      if (current >= clockEnd) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [draft, endedCheckIn, clockEnd]);
  useEffect(() => {
    if (!shouldIssue || !sessionId) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    const url = `/api/backend/attendance-sessions/${sessionId}/qr`;
    async function refreshQr() {
      let delay = 3000;
      const requestedAt = Date.now();
      try {
        let response = await fetch(url, { cache: 'no-store', signal });
        if (response.status === 409) {
          const opening = await fetch(`/api/backend/activities/${activity.id}/attendance-sessions/${sessionId}/open`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal,
          });
          if (opening.ok) response = await fetch(url, { cache: 'no-store', signal });
        }
        if (!response.ok) throw new Error();
        const { token, expiresAt, serverTime } = await response.json() as { token: string; expiresAt: number; serverTime: number };
        const validUntil = requestedAt + expiresAt - serverTime;
        const link = new URL('/system', window.location.origin);
        link.search = new URLSearchParams({ view: 'activities', activity: String(activity.id), qr: token }).toString();
        const image = await toDataURL(link.toString(), { width: 600, errorCorrectionLevel: 'M' });
        if (signal.aborted) return;
        if (validUntil > Date.now()) setQr({ sessionId: sessionId!, image, validUntil });
        delay = Math.max(250, validUntil - Date.now() + 100);
      } catch {
        if (!signal.aborted) setQr(undefined);
      }
      if (!signal.aborted) timer = setTimeout(() => void refreshQr(), delay);
    }
    void refreshQr();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [activity.id, sessionId, shouldIssue]);
  const liveQr = shouldIssue && qr?.sessionId === sessionId && qr && qr.validUntil > (clock ?? now) ? qr : undefined;
  const sessionLabel = type === 'check_in' ? 'Check-in' : 'Check-out';
  const countdownText = paused ? 'Vui lòng tiếp tục hoạt động'
    : checkoutExpired ? 'Đã hết thời gian thực hiện điểm danh'
    : unconfiguredCheckout ? 'Chưa có phiên Check-out'
    : finished ? 'Đã kết thúc phiên điểm danh' : inWindow
    ? `Còn ${formatCountdown(sessionEnd! - now)} để thực hiện điểm danh`
    : `Còn ${sessionStart === null ? 'hh:mm:ss' : formatCountdown(sessionStart - now)} để bắt đầu điểm danh`;
  const qrMessage = liveQr ? `Mã còn hiệu lực ${formatCountdown(liveQr.validUntil - (clock ?? now))}`
    : paused || finished || (awaitingReview && !session) ? null : 'Chưa có mã QR cho phiên này.';
  const canEdit = (!draft || !!activity.startAt) && !endedCheckIn && (!paused || now < activityEnd) &&
    (!awaitingReview || now < checkoutDeadline) &&
    (!session || (session.status === 'scheduled' && (draft || Date.parse(session.startAt) > now) && !!session.revision));

  async function submit(form?: FormData) {
    const revision = session?.revision;
    if (pending || refreshing || !canEdit || (!form && !revision)) return;
    const startAt = String(form?.get('startAt') ?? '');
    const endAt = String(form?.get('endAt') ?? '');
    if (form && (!Number.isFinite(Date.parse(startAt)) || !Number.isFinite(Date.parse(endAt)))) {
      toast('error', 'Chọn đủ ngày, giờ và phút theo bước 5 phút.');
      return;
    }
    setPending(true);
    try {
      const body = form ? {
        type, revision,
        startAt, endAt,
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

  return <div className="activity-detail-grid attendance-configuration-grid">
    <section className="surface activity-detail">
      <div className="activity-detail-section-heading"><h2>Cấu hình phiên điểm danh</h2></div>
      <div className="evidence-tabs" role="group" aria-label="Loại phiên điểm danh">
        {types.map((item) => <button key={item} type="button" className="button button-outline" disabled={pending} aria-pressed={type === item} onClick={() => setType(item)}>
          {item === 'check_in' ? 'Check-in' : 'Check-out'}
        </button>)}
      </div>
      <form key={`${type}:${session?.revision ?? ''}`} onSubmit={(event) => { event.preventDefault(); void submit(new FormData(event.currentTarget)); }}>
        <fieldset className="attendance-session-fields" disabled={!canEdit || pending || refreshing}>
          <DateTimeField label="Bắt đầu" name="startAt" defaultValue={session?.startAt} required />
          <DateTimeField label="Kết thúc" name="endAt" defaultValue={session?.endAt} required />
          <label className="field attendance-radius">Bán kính GPS (m)<input type="number" name="radius" min="30" max="1000" defaultValue={session?.radius ?? 100} required /></label>
        </fieldset>
        {draft && !activity.startAt && <p className="field-hint">Lưu lịch và địa điểm đã ghim trước khi cấu hình phiên.</p>}
        {(canEdit || (awaitingReview && !endedCheckIn)) && <div className="face-guide-actions attendance-panel-actions">
          {canEdit && session && <button type="button" className="button button-outline activity-danger" disabled={pending || refreshing} onClick={() => cancelDialog.current?.showModal()}>Hủy</button>}
          <button type="submit" className="button button-primary" disabled={!canEdit || pending || refreshing}>{checkoutExpired ? 'Đã kết thúc' : 'Lưu'}</button>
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
    {!draft && <section className="surface activity-detail">
      <div className="activity-detail-section-heading"><h2>Mã QR điểm danh</h2></div>
      <div className="attendance-qr-preview">
        <p role="timer"><strong>{countdownText}</strong></p>
        {liveQr ? <Image unoptimized className="attendance-qr-placeholder" src={liveQr.image} width={600} height={600} alt={`Mã QR ${sessionLabel}`} />
          : <div className="attendance-qr-placeholder" aria-hidden="true" />}
        {qrMessage && <p>{qrMessage}</p>}
      </div>
      <div className="face-guide-actions attendance-panel-actions">
        <button type="button" className="button button-outline" disabled={paused || (awaitingReview && (endedCheckIn || !session))} onClick={() => projection.current?.showModal()}>Trình chiếu</button>
      </div>
      <dialog ref={projection} className="surface face-guide activity-lightbox" aria-labelledby={projectionTitleId}>
        <div className="activity-lightbox-header">
          <h2 id={projectionTitleId}>Mã QR điểm danh · {sessionLabel}</h2>
          <button type="button" className="button button-outline" onClick={() => projection.current?.close()}>Đóng</button>
        </div>
        <div className="attendance-qr-preview">
          <p role="timer"><strong>{countdownText}</strong></p>
          {liveQr ? <Image unoptimized className="attendance-qr-placeholder attendance-qr-placeholder-large" src={liveQr.image} width={600} height={600} alt={`Mã QR ${sessionLabel}`} />
            : <div className="attendance-qr-placeholder attendance-qr-placeholder-large" aria-hidden="true" />}
          {qrMessage && <p>{qrMessage}</p>}
        </div>
      </dialog>
    </section>}
  </div>;
}
