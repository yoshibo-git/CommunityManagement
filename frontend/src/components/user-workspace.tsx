'use client';

import { ActivityOrder, orderActivities } from './activity-order';
import { activityDay, AgendaCalendar, AgendaEntry } from './activity-agenda';
import agenda from './agenda.module.css';
import { PageHeader } from './workspace-layout';
import { assigneeLabel, pointDeadline, isStudentRole, participationResults } from '@/lib/workspace';

import { ChangePasswordForm } from './change-password-form';
import { ActivityAssignments } from './activity-assignments';
import { OfficerTaskCards } from './officer-task-cards';
import { PersonalProfile } from './personal-profile';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from './icon';
import { ServiceNotice } from './service-notice';
import { AdminAccounts } from './admin-accounts';
import { AdminActionDialog } from './admin-action-dialog';
import { SelectField } from './select-field';
import { EvidenceRecords } from './external-evidence';
import { ActivityRow } from './activity-row';
import { ActivitySummary } from './activity-summary';
import { ActivityCard as SharedActivityCard } from './activity-card';
import { ActivityCard, Button } from './student-activities';
import styles from './workspace.module.css';
import { DialogCloseButton } from './dialog-close-button';
import { ActivityStatusLabel } from './activity-status-label';
import { OngoingActivityAction } from './ongoing-activity-action';
import { AttendanceConfiguration, AttendanceSessionDetails } from './attendance-configuration';
import { ActivityAttendanceResults } from './activity-attendance-results';
import { ActivityAttendanceTest } from './activity-attendance-test';
import { assignmentKey, type Assignment } from '@/lib/activity-draft';
import { useToast } from './toast';
import { activityStartDay, activityStatusLabel, canRegisterByDeadline, canRegisterForActivity, canRegisterLate, hasOpenAttendanceSession, isActivityPublicationExpired, isStaffAttendanceActivity, userActivityGroup, workspaceViews, type SystemActivity, type WorkspaceView, type WorkspaceData } from '@/lib/workspace';

const dateTime = (value: string | null) => value ? new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
}).format(new Date(value)) : 'Chưa có thông tin';

const statusLabels: Record<string, string> = {
  registered: 'Đã đăng ký', completed: 'Hoàn thành', missed: 'Không tham gia',
  assigned: 'Đã phân công', in_progress: 'Đang thực hiện', pending_review: 'Chờ xác nhận',
  scheduled: 'Đã lên lịch', open: 'Đang mở', closed: 'Đã đóng',
  pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối',
};

function ActivityRegistration({ activity, now, card = false, detail = false, cancel = false, lateRegistration = false }: {
  activity: SystemActivity; now: number; card?: boolean; detail?: boolean; cancel?: boolean; lateRegistration?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [closed, setClosed] = useState(false);
  const alreadyRegistered = registered || !!activity.registrationStatus;
  const canSubmit = !closed && (cancel
    ? activity.registrationStatus === 'registered' && !cancelled && canRegisterByDeadline(activity, now)
    : !alreadyRegistered && canRegisterForActivity(activity, now, lateRegistration));

  async function submit() {
    if (pending || !canSubmit) return;
    setPending(true);
    try {
      const response = await fetch(`/api/backend/activities/${activity.id}/${cancel ? 'unregister' : 'register'}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      if (response.ok) {
        if (cancel) setCancelled(true);
        else setRegistered(true);
        toast('success', cancel ? 'Đã hủy đăng ký hoạt động.' : 'Đăng ký hoạt động thành công.');
      } else {
        const result = await response.json() as { code?: string; message?: string };
        if (result.code === 'DUPLICATE') setRegistered(true);
        if (result.code === 'STATE_CONFLICT' || result.code === 'DEADLINE_PASSED') setClosed(true);
        toast('error', result.message ?? (cancel ? 'Không thể hủy đăng ký.' : 'Không thể đăng ký hoạt động.'));
      }
      dialog.current?.close();
      router.refresh();
    } catch {
      toast('error', 'Không thể xác nhận kết quả. Vui lòng kiểm tra lại.');
      dialog.current?.close();
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  if (cancelled) return null;
  const trigger = {
    disabled: !canSubmit || pending,
    onClick: () => dialog.current?.showModal(),
    children: cancel ? 'Hủy đăng ký' : alreadyRegistered ? 'Đã đăng ký' : card ? 'Tham gia ngay' : 'Đăng ký ngay',
  };
  return <>
    {card ? <Button primary data-cancel={cancel} {...trigger} /> : <button type="button" className={`button ${cancel ? 'button-outline activity-danger' : 'button-primary'}${detail ? ' activity-detail-registration' : ''}`} {...trigger} />}
    <dialog ref={dialog} className={styles.registrationDialog} aria-labelledby={titleId}
      aria-describedby={`${titleId}-description`}
      onCancel={(event) => { if (pending) event.preventDefault(); }}>
      <h2 id={titleId}>{cancel ? 'Xác nhận hủy đăng ký' : 'Xác nhận đăng ký hoạt động'}</h2>
      <DialogCloseButton disabled={pending} onClose={() => dialog.current?.close()} />
      <p id={`${titleId}-description`}>
        {cancel ? 'Bạn muốn hủy đăng ký tham gia' : 'Bạn muốn đăng ký tham gia'} <strong>“{activity.name}”</strong>?
      </p>
      <div className={styles.registrationActions}>
        <button type="button" className="button" data-cancel={cancel} disabled={!canSubmit || pending} onClick={() => void submit()}>
          {pending ? 'Đang xử lý…' : cancel ? 'Xác nhận hủy' : 'Xác nhận đăng ký'}
        </button>
      </div>
    </dialog>
  </>;
}

function ActivityRemoval({ activity, actorId, cancel = false, disabled = false, label }: {
  activity: SystemActivity; actorId: number; cancel?: boolean; disabled?: boolean; label?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const dialogId = useId();
  const [pending, setPending] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const action = label ?? (cancel ? 'Hủy hoạt động' : 'Xóa bản nháp');
  const reviewRemoval = !cancel && label === 'Gỡ';

  if (disabled) return <button type="button" className="button button-outline" disabled>{action}</button>;

  async function remove(reason: string) {
    if (pending) return;
    setPending(true);
    try {
      const response = await fetch(`/api/backend/activities/${activity.id}${cancel ? '/cancel' : ''}`, {
        method: cancel ? 'POST' : 'DELETE', headers: { 'Content-Type': 'application/json' },
        ...(cancel && { body: JSON.stringify({ reason }) }),
      });
      if (!response.ok) {
        const body = await response.json() as { message?: string };
        toast('error', body.message ?? (cancel ? 'Không thể hủy hoạt động.' : reviewRemoval ? 'Không thể gỡ hoạt động.' : 'Không thể xóa bản nháp.'), dialog.current);
        return;
      }
      if (!cancel) {
        try {
          localStorage.removeItem(assignmentKey(actorId, activity.id));
        } catch {
          // Ignore cleanup failures for older local drafts.
        }
      }
      dialog.current?.close();
      toast('success', cancel ? 'Đã hủy hoạt động.' : reviewRemoval ? 'Đã gỡ hoạt động khỏi danh sách xét duyệt.' : 'Đã xóa bản nháp.');
      if (!cancel) router.replace('/system?view=activities');
      router.refresh();
    } catch {
      toast('error', 'Không thể xác nhận kết quả. Vui lòng tải lại trang để kiểm tra.', dialog.current);
    } finally {
      setPending(false);
    }
  }

  return <>
    <button type="button" className="button button-outline activity-danger" onClick={() => dialog.current?.showModal()}>{action}</button>
    <dialog ref={dialog} id={dialogId} className="surface face-guide" aria-labelledby={`${dialogId}-title`} aria-describedby={`${dialogId}-description`}
      onCancel={(event) => { if (pending) event.preventDefault(); }}>
      <h2 id={`${dialogId}-title`}>{cancel ? 'Xác nhận hủy hoạt động' : reviewRemoval ? 'Xác nhận gỡ hoạt động' : 'Xác nhận xóa bản nháp'}</h2>
      <p id={`${dialogId}-description`}>{cancel ? 'Hoạt động sẽ ngừng tiếp nhận đăng ký.' : reviewRemoval
        ? 'Hoạt động sẽ được gỡ khỏi danh sách Xét duyệt. Lịch sử xét duyệt và tệp đính kèm vẫn được lưu.'
        : activity.sessions.length
        ? 'Bản nháp và cấu hình phiên điểm danh sẽ bị xóa.'
        : 'Bản nháp sẽ bị xóa.'} Bạn muốn tiếp tục với “{activity.name}”?</p>
      <form onSubmit={(event) => {
        event.preventDefault();
        const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim();
        if (cancel && !reason) { toast('error', 'Nhập lý do hủy hoạt động.', dialog.current); return; }
        void remove(reason);
      }}>
      {cancel && <label className="field">Lý do hủy<textarea name="reason" maxLength={1000} required disabled={pending} /></label>}
      <div className="face-guide-actions">
        <button type="button" className="button button-outline" disabled={pending} onClick={() => dialog.current?.close()}>{cancel ? 'Giữ hoạt động' : 'Giữ bản nháp'}</button>
        <button type="submit" className="button button-outline activity-danger" disabled={pending}>{pending ? 'Đang xử lý…' : action}</button>
      </div>
      </form>
    </dialog>
  </>;
}

const setupLabels = { ready: 'Đã thiết lập', partial: 'Thiếu Check-out', missing: 'Chưa thiết lập' };

function attendanceSetup(activity: SystemActivity) {
  if (!activity.sessions.some(session => session.type === 'check_in')) return 'missing';
  return activity.sessions.some(session => session.type === 'check_out') ? 'ready' : 'partial';
}

function ParticipationSummary({ activity }: { activity: SystemActivity }) {
  return <details className="participation-summary">
    <summary><span className="activity-title">{activity.name}</span></summary>
    <dl className="record-facts">
      <div><dt>Bắt đầu</dt><dd>{dateTime(activity.startAt)}</dd></div>
      <div><dt>Kết thúc</dt><dd>{dateTime(activity.endAt)}</dd></div>
      <div><dt>Địa điểm</dt><dd>{activity.location || 'Chưa có thông tin'}</dd></div>
    </dl>
    {activity.sessions.length > 0 && <Link prefetch={false} href={`/system?view=activities&activity=${activity.id}`}>Xem hoạt động và phiên điểm danh</Link>}
  </details>;
}

function SessionReport({ activity, personal, now }: { activity: SystemActivity; personal: boolean; now: number }) {
  return <section className={styles.detailPanel}>
    <h2>{personal ? 'Kết quả điểm danh của bạn' : 'Lịch điểm danh'}</h2>
    {['check_in', 'check_out'].map(type => {
      const sessions = activity.sessions.filter(s => s.type === type);
      const passed = sessions.some(s => s.attended);
      const failed = sessions.length > 0 && sessions.every(s => s.attended === false &&
        (activity.status === 'completed' || (activity.status === 'pending_completed' && type === 'check_in') ||
          ['closed', 'manually_closed', 'locked'].includes(s.status) || Date.parse(s.endAt) <= now));
      const result = !activity.registrationStatus ? 'Chưa đăng ký' : passed ? 'Đạt' :
        ['cancelled', 'issues'].includes(activity.status) ? 'Không áp dụng' :
        !sessions.length ? 'Chưa có phiên' : failed ? 'Không đạt' : 'Chưa ghi nhận';
      return <div key={type} className={styles.sessionRow}>
        <Icon name="calendar" />
        <div><strong>{type === 'check_in' ? 'Check-in' : 'Check-out'}</strong>
          {sessions.map(s => <p key={s.id}>{dateTime(s.startAt)} – {dateTime(s.endAt)}</p>)}
          {!personal && !sessions.length && <p>Chưa có phiên</p>}
        </div>
        {personal && <strong data-result={result}>{result}</strong>}
      </div>;
    })}
  </section>;
}

export function UserWorkspace({ data, view, activityId, staffGroup = 'all', registeredOnly = false, accountCategory, attendanceProof }: {
  data: WorkspaceData; view: WorkspaceView; activityId: number | null; staffGroup?: 'all' | 'upcoming' | 'review' | 'completed'; registeredOnly?: boolean; accountCategory?: string;
  attendanceProof?: { proof: string; sessionId: number };
}) {
  const router = useRouter();
  const [order, setOrder] = useState('');
  const [participation, setParticipation] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedDay, setSelectedDay] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [activityListPage, setActivityListPage] = useState({ view, page: 1 });
  const activityPage = activityListPage.view === view ? activityListPage.page : 1;
  const [detailTab, setDetailTab] = useState<'overview' | 'assignments' | 'configuration' | 'results'>(attendanceProof ? 'configuration' : 'overview');
  useEffect(() => {
    function openAttendance() {
      if (window.location.hash === '#activity-attendance') setDetailTab('configuration');
    }
    openAttendance();
    window.addEventListener('hashchange', openAttendance);
    return () => window.removeEventListener('hashchange', openAttendance);
  }, [activityId]);
  const [detailStatus, setDetailStatus] = useState<{ snapshot: string; status: 'pending_issues' | 'progress' }>();
  const [activityFilter, setActivityFilter] = useState('all');
  const [reviewFilter, setReviewFilter] = useState('all');
  const [publishTarget, setPublishTarget] = useState<SystemActivity>();
  const publishDialog = useRef<HTMLDialogElement>(null);
  const toast = useToast();
  const activityListRef = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [view, activityId, data.user.type]);
  const student = isStudentRole(data.user.role) && data.user.type === 'student';
  const staffList = data.user.role === 'staff';
  const [registrationClock, setRegistrationClock] = useState<number>();
  const serverTime = Date.parse(data.serverTime);
  useEffect(() => {
    if ((!student && !staffList) || view !== 'activities') return;
    const started = performance.now();
    const timer = window.setInterval(() => setRegistrationClock(serverTime + performance.now() - started), 1000);
    return () => window.clearInterval(timer);
  }, [serverTime, staffList, student, view]);
  const registrationNow = Math.max(serverTime, registrationClock ?? serverTime);
  const lateRegistration = (activity: SystemActivity) => canRegisterLate(activity, registrationNow, student && data.lateRegistrationTesting);
  const { registrations, earnedPoints } = participationResults(data);
  const attendanceActivities = activityId === null ? registrations : registrations.filter((activity) => activity.id === activityId);
  const href = (next: WorkspaceView, activity?: number) => `/system?view=${next}${activity ? `&activity=${activity}` : ''}`;
  const staffAttendance = staffList && view === 'attendance';
  const canEndOngoing = (activity: SystemActivity) => staffList &&
    activity.status === 'progress' && Date.parse(activity.startAt ?? '') <= serverTime;
  const canManageOngoing = (activity: SystemActivity) =>
    canEndOngoing(activity) && serverTime < Date.parse(activity.endAt ?? '');
  const selectedActivity = (view === 'activities' || view === 'published' || staffAttendance) ? data.activities.find((activity) => activity.id === activityId) : undefined;
  useEffect(() => {
    if (attendanceProof || (!student && !staffList)) return;
    const activities = selectedActivity ? [selectedActivity] : data.activities;
    const deadlines = activities.flatMap((activity) => {
      if (!['published', 'pending', 'progress', 'pending_completed'].includes(activity.status) || !activity.endAt) return [];
      const deadlines = [pointDeadline(activity.endAt)];
      if (staffAttendance && ['published', 'pending'].includes(activity.status)) {
        deadlines.push(activityStartDay(activity), Date.parse(activity.startAt ?? ''), Date.parse(activity.endAt));
      }
      if (staffList && activity.status === 'pending_completed') {
        for (const session of activity.sessions) {
          if (session.type === 'check_out' && ['open', 'scheduled', 'scheduled_reopen'].includes(session.status)) {
            deadlines.push(Date.parse(session.endAt));
          }
        }
      }
      return deadlines.filter(time => time > serverTime);
    });
    if (!deadlines.length) return;
    const deadline = Math.min(...deadlines);
    const started = performance.now();
    const timer = window.setInterval(() => {
      if (serverTime + performance.now() - started >= deadline + 5000) {
        window.clearInterval(timer);
        router.refresh();
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [attendanceProof, data.activities, router, selectedActivity, serverTime, staffAttendance, staffList, student]);
  useEffect(() => {
    if (!student || view !== 'activities' || attendanceProof) return;
    const activities = selectedActivity ? [selectedActivity] : data.activities;
    const startTimes = activities.flatMap((activity) => activity.registrationStatus === 'registered' &&
      ['published', 'pending'].includes(activity.status) && activity.startAt ? [Date.parse(activity.startAt)] : []);
    const sessions = activities.flatMap((activity) =>
      activity.registrationStatus === 'registered' && ['published', 'pending', 'progress', 'pending_completed'].includes(activity.status)
        ? activity.sessions.filter((session) => ['scheduled', 'scheduled_reopen'].includes(session.status) &&
          (activity.status !== 'pending_completed' || session.type === 'check_out') && Date.parse(session.endAt) > serverTime)
        : []);
    if (!sessions.length && !startTimes.length) return;
    const started = performance.now();
    const timer = window.setInterval(() => {
      const now = serverTime + performance.now() - started;
      if (startTimes.some((start) => start <= now) ||
        sessions.some((session) => Date.parse(session.startAt) <= now && now < Date.parse(session.endAt))) router.refresh();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [attendanceProof, data.activities, router, selectedActivity, serverTime, student, view]);
  const selected = selectedActivity && detailStatus?.snapshot === data.serverTime
    ? { ...selectedActivity, status: detailStatus.status } : selectedActivity;
  const paused = selected?.status === 'pending_issues';
  const updateDetailStatus = (status: 'pending_issues' | 'progress') => setDetailStatus({ snapshot: data.serverTime, status });
  const showDetailTabs = staffList && !!selected && !['draft', 'pending_approve', 'published', 'pending'].includes(selected.status);
  const canReadResults = showDetailTabs && selected.ownerId === data.user.id;
  const showAttendanceResults = canReadResults && detailTab === 'results';
  const canManageDraft = (activity: SystemActivity) =>
    data.user.role === 'staff' && activity.ownerId === data.user.id && activity.status === 'draft' && activity.reviewStatus !== 'pending';
  const selectedExpired = !!selected && isActivityPublicationExpired(selected.startAt, registrationNow);
  const canEdit = !!selected && !selectedExpired && canManageDraft(selected);
  const draftActionId = canEdit ? selected.id : undefined;
  const [draftActions, setDraftActions] = useState<{ id: number; snapshot: string; canPublish: boolean; canRemove: boolean }>();
  useEffect(() => {
    if (!draftActionId) return;
    const controller = new AbortController();
    void fetch(`/api/backend/activities/${draftActionId}/editor`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return;
        const { canPublish, canRemove } = await response.json() as { canPublish: boolean; canRemove: boolean };
        if (!controller.signal.aborted) setDraftActions({ id: draftActionId, snapshot: data.serverTime, canPublish, canRemove });
      }).catch(() => {});
    return () => controller.abort();
  }, [draftActionId, data.serverTime]);
  const currentDraftActions = draftActions?.id === draftActionId && draftActions?.snapshot === data.serverTime ? draftActions : undefined;
  const canPublish = (activity: SystemActivity) => !isActivityPublicationExpired(activity.startAt, registrationNow) && canManageDraft(activity) && (activity.id === draftActionId
    ? currentDraftActions?.canPublish === true : activity.reviewStatus === 'approved');
  async function publishActivity() {
    if (!publishTarget || !canPublish(publishTarget)) return 'Hoạt động chưa đủ điều kiện công bố.';
    const id = publishTarget.id;
    const editor = await fetch(`/api/backend/activities/${id}/editor`, { cache: 'no-store' });
    if (!editor.ok) return 'Không thể tải thông tin hoạt động.';
    const { name, revision, reviewId, canPublish: publishable, assignments } = await editor.json() as {
      name: string; revision: string; reviewId: number | null; canPublish: boolean; assignments: Assignment[];
    };
    if (!publishable || reviewId !== (publishTarget.reviewId ?? null)) {
      router.refresh();
      return 'Hồ sơ đã thay đổi. Vui lòng kiểm tra lại trước khi công bố.';
    }
    if (assignments.filter(({ type }) => type === 'leader').length !== 1) return 'Chọn đúng một Chủ toạ trong phần Chỉnh sửa trước khi công bố.';
    if (assignments.some(({ name, userId }) => !name.trim() || !userId)) return 'Nhập tên và chọn người phụ trách cho từng nhiệm vụ.';
    const response = await fetch(`/api/backend/activities/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, revision, publish: true,
        assignments: assignments.map(({ name, userId, type, description }) => ({ name, userId: Number(userId), type, description })) }),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { message?: string } | null;
      return body?.message ?? 'Không thể công bố hoạt động.';
    }
    try { localStorage.removeItem(assignmentKey(data.user.id, id)); } catch { /* The publication was committed. */ }
    toast('success', 'Đã công bố hoạt động.');
    router.replace('/system?view=activities&group=upcoming');
    router.refresh();
    return null;
  }
  function publishButton(activity: SystemActivity) {
    return <button className="button button-primary" type="button" disabled={!canPublish(activity)} onClick={() => {
      setPublishTarget(activity);
      publishDialog.current?.showModal();
    }}>{isActivityPublicationExpired(activity.startAt, registrationNow) ? 'Hết hạn' : 'Công bố'}</button>;
  }
  const canCancelActivity = (activity: SystemActivity) => staffList && activity.ownerId === data.user.id &&
    canRegisterByDeadline(activity, registrationNow);
  const canCancel = !!selected && canCancelActivity(selected);
  const canConfigureUpcoming = staffList && !!selected && selected.ownerId === data.user.id &&
    (selected.status === 'published' || selected.status === 'pending') && serverTime < Date.parse(selected.startAt ?? '');
  const canConfigureDraft = staffList && !!selected && selected.ownerId === data.user.id &&
    ['draft', 'pending_approve'].includes(selected.status) && !!selected.startAt && !selectedExpired;
  const canConfigureAttendance = staffList && !!selected &&
    (canConfigureDraft || canConfigureUpcoming || canManageOngoing(selected) || paused || selected.status === 'pending_completed');
  const showAttendanceConfiguration = canConfigureAttendance && detailTab === 'configuration';
  const showAttendance = detailTab === 'configuration';
  const showOverview = detailTab === 'overview';
  const activityViews: WorkspaceView[] = staffList ? ['activities', 'attendance', 'published', 'evidenceReview'] : isStudentRole(data.user.role) ? ['activities', 'registrations', 'evidence'] : [];
  const activityScroller = activityViews.includes(view);
  const management = staffList && view === 'activities';
  const staffReview = management && staffGroup === 'review';
  const scheduling = management && staffGroup === 'upcoming';
  const completion = management && staffGroup === 'completed';
  const groupStatuses = completion ? ['completed']
    : scheduling ? ['published', 'pending', 'progress', 'pending_completed', 'cancelled'] : null;
  const source = staffAttendance
    ? data.activities.filter(activity => isStaffAttendanceActivity(activity, serverTime))
    : view === 'published'
      ? data.activities.filter((activity) => ['completed', 'issues', 'cancelled'].includes(activity.status) ||
        (staffList && activity.status === 'pending_completed' && activity.ownerId === data.user.id))
      : management ? data.activities.filter(activity => {
        if (groupStatuses) return groupStatuses.includes(activity.status);
        if (activity.status === 'pending_completed') return false;
        const reviewed = activity.ownerId === data.user.id && activity.status !== 'cancelled' && !!activity.reviewStatus;
        if (staffReview) return reviewed;
        return activity.status !== 'draft' || reviewed;
      }) : data.activities;
  const showStatusFilter = staffList && (view === 'published' || !!groupStatuses);
  const userActivityList = isStudentRole(data.user.role) && view === 'activities';
  const studentList = userActivityList && !selected;
  const nextBatch = useRef<HTMLButtonElement>(null);
  const showSearch = !staffList || showStatusFilter || management || staffAttendance;
  const cardList = studentList || ((management || staffAttendance) && !selected);
  const matching = source.filter((activity) =>
    (!showSearch || activity.name.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi'))) &&
    (!showStatusFilter || activityFilter === 'all' || activity.status === activityFilter) &&
    (!staffAttendance || activityFilter === 'all' || attendanceSetup(activity) === activityFilter) &&
    (!staffReview || reviewFilter === 'all' || activity.reviewStatus === reviewFilter) &&
    (!userActivityList || (student && (activity.registrationStatus === 'registered' &&
      ['published', 'pending', 'progress', 'pending_completed'].includes(activity.status) ||
      userActivityGroup(activity, registrationNow, lateRegistration(activity)) !== null))));
  const filtered = scheduling && selectedDay ? matching.filter(item => activityDay(item.startAt) === selectedDay)
    : studentList && (registeredOnly || participation) ? matching.filter(item => participation === 'attendance'
      ? studentAttendanceAvailable(item) : item.registrationStatus === 'registered') : matching;
  const visible = orderActivities(filtered, order);
  const ordering = <ActivityOrder value={order} onChange={value => { setOrder(value); resetListPage(); }} />;
  function selectDay(value: string) {
    setSelectedDay(value);
    resetListPage();
  }
  const pageItems = visible.slice(activityScroller ? 0 : (page - 1) * 10, activityScroller ? activityPage * 10 : page * 10);
  useEffect(() => {
    const button = nextBatch.current;
    if (!button || !cardList) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setActivityListPage({ view, page: activityPage + 1 });
    }, { rootMargin: '80px' });
    observer.observe(button);
    return () => observer.disconnect();
  }, [activityPage, cardList, view, visible.length]);
  useEffect(() => {
    const list = activityListRef.current;
    if (!list) return;
    const items = Array.from(list.children).slice(0, 4);
    const resize = () => {
      const count = window.matchMedia('(min-width: 1100px)').matches ? 4 : 2;
      const top = list.getBoundingClientRect().top;
      const bottom = Math.max(...items.slice(0, count).map((item) => item.getBoundingClientRect().bottom - top + list.scrollTop));
      if (Number.isFinite(bottom)) list.style.setProperty('--activity-list-height', `${Math.ceil(bottom)}px`);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(list);
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, [activityFilter, activityScroller, order, pageItems.length, reviewFilter, search, selectedActivity, selectedDay, staffGroup, view]);
  useEffect(() => {
    if (activityListRef.current) activityListRef.current.scrollTop = 0;
  }, [view]);
  function setActivityPage(nextPage: number | ((current: number) => number)) {
    setActivityListPage((current) => ({
      view,
      page: typeof nextPage === 'function' ? nextPage(current.view === view ? current.page : 1) : nextPage,
    }));
  }
  function resetListPage() {
    setPage(1);
    setActivityPage(1);
    if (activityListRef.current) activityListRef.current.scrollTop = 0;
  }
  const locked = 'Chức năng chưa khả dụng.';

  function studentAttendanceAvailable(activity: SystemActivity) {
    return student && activity.registrationStatus === 'registered' &&
      (activity.status === 'progress' || hasOpenAttendanceSession(activity, registrationNow));
  }

  function participationStatus(activity: SystemActivity) {
    if (studentAttendanceAvailable(activity) && !['published', 'pending'].includes(activity.status)) {
      return { code: 'progress', label: 'Điểm danh ngay' };
    }
    if (student && activity.registrationStatus === 'registered' && ['published', 'pending'].includes(activity.status)) {
      return { code: 'registered', label: 'Đã đăng ký' };
    }
    return null;
  }

  function workspaceActivityStatus(activity: SystemActivity) {
    const result = activity.registrationStatus;
    if (student && (result === 'completed' || result === 'missed')) {
      return <span className="status-label" data-status={result}>{statusLabels[result]}</span>;
    }
    if (student && activity.status === 'completed') {
      return <span className="status-label">Đã kết thúc</span>;
    }
    const status = participationStatus(activity);
    if (status) return <span className="status-label" data-status={status.code}>{status.label}</span>;
    return <ActivityStatusLabel status={activity.status} reviewStatus={activity.reviewStatus} />;
  }

  function availableSeats(activity: SystemActivity) {
    if (activity.capacity === null) return 'Không giới hạn';
    if (!Number.isFinite(activity.capacity) || !Number.isFinite(activity.registrations)) return 'Chưa có thông tin';
    return `${Math.max(0, activity.capacity - activity.registrations)} chỗ`;
  }

  function activityRow(activity: SystemActivity) {
    const attendanceAvailable = studentAttendanceAvailable(activity);
    const detailHref = href(view, activity.id);
    const Row = staffList ? AgendaEntry : ActivityRow;
    return <Row key={activity.id} activity={activity} href={detailHref} time={dateTime(activity.startAt)}
      image={student ? activity.imageUrl : null} seats={`Còn lại · ${availableSeats(activity)}`}
      status={<>
        {workspaceActivityStatus(activity)}
        {activity.registrationStatus && activity.registrationStatus !== 'registered' && <span className="status-label" data-status={activity.registrationStatus}>{statusLabels[activity.registrationStatus] ?? 'Chưa xác định'}</span>}
      </>}>
        {attendanceAvailable && <Link prefetch={false} className="button button-primary" href={`${href('activities', activity.id)}#activity-attendance`}>Điểm danh</Link>}
        {student && !attendanceAvailable && <ActivityRegistration activity={activity} now={registrationNow} lateRegistration={lateRegistration(activity)} />}
    </Row>;
  }

  const publicationDialog = staffList && <AdminActionDialog dialog={publishDialog} title="Công bố hoạt động?" confirmLabel="Xác nhận công bố"
    confirmClass="button button-primary" message={`Hoạt động “${publishTarget?.name ?? ''}” sẽ mở đăng ký và người phụ trách sẽ nhận thông báo phân công.`}
    onConfirm={publishActivity} />;

  function checkoutPending(activity: SystemActivity) {
    return activity.sessions.some(s => s.type === 'check_out' &&
      ['open', 'scheduled', 'scheduled_reopen'].includes(s.status) && Date.parse(s.endAt) > registrationNow);
  }

  function editUrl(activity: SystemActivity) {
    if (!canManageDraft(activity)) return null;
    if (!isActivityPublicationExpired(activity.startAt, registrationNow)) return `/system?view=activities&editor=${activity.id}`;
    return activity.reviewStatus === 'rejected' && activity.external === false
      ? `/system?view=activities&editor=new&retry=${activity.id}` : null;
  }

  const selectedEditUrl = selected && editUrl(selected);

  function managementCard(activity: SystemActivity) {
    if (staffAttendance) {
      const setup = attendanceSetup(activity);
      const detail = href('attendance', activity.id) + '#activity-attendance';
      return <SharedActivityCard key={activity.id} item={activity} detail={detail} titleId={'attendance-' + activity.id}
        description={activity.description}
        status={<span className={styles.badge} data-setup={setup}>{setupLabels[setup]}</span>}>
        <Link href={detail} prefetch={false}>Xem phiên điểm danh</Link>
      </SharedActivityCard>;
    }
    const review = activity.reviewStatus;
    const inReview = activity.status === 'draft' || activity.status === 'pending_approve';
    const detail = href('activities', activity.id) + (staffGroup === 'all' ? '' : '&group=' + staffGroup);
    const edit = editUrl(activity);
    const finished = activity.status === 'completed';
    const awaiting = activity.status === 'pending_completed';
    const cancelLabel = canCancelActivity(activity) ? undefined
      : activity.ownerId !== data.user.id ? 'Hủy hoạt động · Chỉ người tạo được hủy'
      : !Number.isFinite(Date.parse(activity.startAt ?? '')) ? 'Hủy hoạt động · Chưa xác định được hạn hủy' : 'Hết hạn hủy';
    const status = finished || awaiting
      ? <span className={styles.badge} data-status={activity.status}>{finished ? 'Hoàn thành' : 'Chờ xác nhận hoàn thành'}</span>
      : staffReview || inReview ? <ActivityStatusLabel status="draft" reviewStatus={review} /> : workspaceActivityStatus(activity);
    return <SharedActivityCard key={activity.id} item={activity} detail={detail} titleId={'staff-activity-' + activity.id}
      description={activity.description}
      status={status}>
      {finished && <Link href={detail} prefetch={false} className={styles.viewDetail}>Xem chi tiết</Link>}
      {awaiting && activity.ownerId === data.user.id &&
        <OngoingActivityAction activity={activity} action="finalize" enabled={!!activity.endAt && !checkoutPending(activity)} />}
      {inReview && review === 'pending' && <button type="button" className={styles.waitReview} disabled>Chờ xét duyệt</button>}
      {inReview && review === 'approved' && publishButton(activity)}
      {inReview && review === 'rejected' && (edit
        ? <Link className={styles.editReview} prefetch={false} href={edit}>Chỉnh sửa</Link>
        : <button type="button" disabled>Hết hạn</button>)}
      {activity.status === 'published'
        ? <ActivityRemoval activity={activity} actorId={data.user.id} cancel disabled={!!cancelLabel} label={cancelLabel} />
        : staffReview && !inReview && !finished && !awaiting && review === 'approved' && <button type="button" disabled>Đã công bố</button>}
    </SharedActivityCard>;
  }

  if (cardList) return <div className={styles.activityList}>
    <PageHeader cover>
      <h1 ref={heading} tabIndex={-1}>{staffAttendance ? 'Điểm danh' : management ? 'Quản lý hoạt động' : 'Khám phá hoạt động'}</h1>
    </PageHeader>
    <section aria-label="Kết quả hoạt động">
      <div className={styles.toolbar}>
        {!staffAttendance && <nav className={styles.activityTabs} aria-label="Nhóm hoạt động">
          {management && <Link className={styles.createActivity} href="/system?view=activities&editor=new" prefetch={false}>Tạo hoạt động</Link>}
          <Link href="/system?view=activities" aria-current={staffGroup === 'all' && !registeredOnly ? 'page' : undefined}>Tất cả hoạt động</Link>
          {management ? <>
            <Link href="/system?view=activities&group=review" aria-current={staffReview ? 'page' : undefined}>Xét duyệt</Link>
            <Link href="/system?view=activities&group=upcoming" aria-current={scheduling ? 'page' : undefined}>Điều hành</Link>
            <Link href="/system?view=activities&group=completed" aria-current={completion ? 'page' : undefined}>Hoàn thành</Link>
          </> : <Link href="/system?view=activities&group=registered" aria-current={registeredOnly ? 'page' : undefined}>Đã đăng ký</Link>}
        </nav>}
        <button type="button" className={styles.filterToggle} aria-expanded={filtersOpen}
          aria-controls="activity-filters" onClick={() => setFiltersOpen(open => !open)}>
          <Icon name="search" />
          Tìm kiếm và bộ lọc
          {!filtersOpen && (search || participation || order || selectedDay || reviewFilter !== 'all' || activityFilter !== 'all') && <span>Đang áp dụng</span>}
          <Icon name="chevronDown" />
        </button>
        <div id="activity-filters" hidden={!filtersOpen}>
        <form role="search" onSubmit={(event) => event.preventDefault()}>
          <Icon name="search" />
          <input id="activity-search" type="search" aria-label="Tìm kiếm" value={search}
            onChange={(event) => { setSearch(event.target.value); resetListPage(); }} placeholder="Tìm theo tên hoạt động" />
        </form>
        {staffReview && <label>Trạng thái xét duyệt<SelectField value={reviewFilter} onChange={event => { setReviewFilter(event.target.value); resetListPage(); }}>
          <option value="all">Tất cả</option><option value="pending">Chờ xét duyệt</option>
          <option value="approved">Đã duyệt</option><option value="rejected">Từ chối</option>
        </SelectField></label>}
        {groupStatuses && <label>Trạng thái hoạt động<SelectField value={activityFilter} onChange={event => { setActivityFilter(event.target.value); resetListPage(); }}>
          <option value="all">Tất cả</option>
          {groupStatuses.map(status => <option key={status} value={status}>
            {status === 'pending_completed' ? 'Chờ xác nhận hoàn thành' : activityStatusLabel(status)}
          </option>)}
        </SelectField></label>}
        {studentList && <label>Tham gia<SelectField value={participation} onChange={event => { setParticipation(event.target.value); resetListPage(); }}>
          <option value="">Tất cả</option>
          <option value="attendance">Có thể điểm danh</option>
        </SelectField></label>}
        {staffAttendance ? <label>Trạng thái<SelectField value={activityFilter} onChange={event => { setActivityFilter(event.target.value); resetListPage(); }}>
          <option value="all">Tất cả</option>
          {Object.entries(setupLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </SelectField></label> : ordering}
        </div>
      </div>
      {scheduling && filtersOpen && <div className={styles.managementCalendar}><AgendaCalendar items={source} selected={selectedDay} onSelect={selectDay} /></div>}
      {pageItems.length ? <div className={staffList ? styles.grid + ' ' + styles.managementGrid : styles.grid} role="region" aria-label="Danh sách hoạt động">
        {staffList ? pageItems.map(managementCard) : pageItems.map((activity) => {
          const registration = activity.registrationStatus;
          const attendance = studentAttendanceAvailable(activity) ||
            (student && registration === 'registered' && !canRegisterByDeadline(activity, registrationNow));
          return <ActivityCard key={activity.id} activity={activity} status={participationStatus(activity)}
            detail={href('activities', activity.id) + (registeredOnly ? '&group=registered' : '')}
            registrationLabel={registration && registration !== 'registered' ? statusLabels[registration] ?? 'Chưa xác định' : undefined}
            now={registrationNow} attendance={attendance}>
            {student && <ActivityRegistration key={registration} card cancel={registration === 'registered'}
              activity={activity} now={registrationNow} lateRegistration={lateRegistration(activity)} />}
          </ActivityCard>;
        })}
      </div> : <div className={styles.empty}>
        <Icon name="compass" />
        <h3>{search || participation || activityFilter !== 'all' ? 'Không tìm thấy hoạt động phù hợp' : registeredOnly ? 'Chưa có hoạt động đã đăng ký phù hợp.' : 'Chưa có hoạt động nào!'}</h3>
        {participation && <Button onClick={() => { setParticipation(''); resetListPage(); }}>Bỏ lọc tham gia</Button>}
        {search && <Button onClick={() => { setSearch(''); resetListPage(); }}>Xóa tìm kiếm</Button>}
      </div>}
      {pageItems.length < visible.length && <Button ref={nextBatch} onClick={() => setActivityPage(activityPage + 1)}>Xem thêm hoạt động</Button>}
    </section>
    {publicationDialog}
  </div>;

  return <div className="container system-workspace">
        {!selected && <PageHeader cover={view === 'tasks' ||
          (staffList ? view === 'published' : view === 'evidence')}><div>
          <h1 ref={heading} tabIndex={-1}>{view === 'accounts' ? accountCategory ?? 'Tài khoản' : staffList && view === 'tasks' ? 'Duyệt nhiệm vụ' : registeredOnly ? 'Hoạt động của tôi' : workspaceViews[view]}</h1>
        </div></PageHeader>}

        {view === 'accounts' && <AdminAccounts activities={data.activities} />}

        {view === 'published' && !selected && <section className={staffList ? 'activity-results' : 'activity-results activity-discovery'} aria-label="Kết quả hoạt động">
          <div className={agenda.board}>
          {showSearch && <form className="activity-results-filters" role="search" onSubmit={(event) => event.preventDefault()}><div className="field"><label htmlFor="activity-search">Tìm kiếm</label><input id="activity-search" type="search" value={search} onChange={(event) => { setSearch(event.target.value); resetListPage(); }} placeholder="Nhập tên hoạt động" /></div>
          {showStatusFilter && <label className="field">Trạng thái hoạt động<SelectField value={activityFilter} onChange={(event) => { setActivityFilter(event.target.value); resetListPage(); }}>
            <option value="all">Tất cả</option>{[...new Set(source.map((activity) => activity.status))].map((status) => <option key={status} value={status}>{activityStatusLabel(status)}</option>)}
          </SelectField></label>}
          {ordering}</form>}
          {!showSearch && ordering}
          <div className={agenda.summary}>
            <h2>Danh sách hoạt động</h2>
            <span role="status">{visible.length === source.length ? `${visible.length} hoạt động` : `${visible.length} kết quả trong ${source.length} hoạt động`}
              {pageItems.length < visible.length && ` · Đã tải ${pageItems.length}`}</span>
          </div>
          {visible.length ? <div className={activityScroller ? 'activity-results-list activity-scroll-list' : 'activity-results-list'}
            ref={activityScroller ? activityListRef : undefined} tabIndex={activityScroller ? 0 : undefined} role={activityScroller ? 'region' : undefined}
            aria-label={activityScroller ? 'Danh sách hoạt động' : undefined}
            onScroll={activityScroller ? (event) => {
              const list = event.currentTarget;
              if (pageItems.length < visible.length && list.scrollHeight - list.scrollTop - list.clientHeight < 80) {
                setActivityPage((current) => Math.max(current, activityPage + 1));
              }
            } : undefined}>{pageItems.map(activityRow)}</div> : <div className="workspace-empty"><Icon name="calendar" /><h3>{source.length ? 'Không có hoạt động phù hợp với bộ lọc.' : 'Chưa có hoạt động nào!'}</h3></div>}
          {activityScroller && pageItems.length < visible.length && <div className="workspace-pagination"><button type="button" className="button button-outline" onClick={() => setActivityPage(activityPage + 1)}>Xem thêm hoạt động</button></div>}
          {!activityScroller && visible.length > 10 && <div className="workspace-pagination"><button className="button button-outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Trang trước</button><span>Trang {page}</span><button className="button button-outline" disabled={page * 10 >= visible.length} onClick={() => setPage(page + 1)}>Trang sau</button></div>}
          </div>
        </section>}

        {selected && <div className="workspace-detail-toolbar staff-activity-detail-toolbar">
          {staffList && selected.external && <p className="field-hint">Hoạt động bên ngoài</p>}
          {staffList && selected.ownerId === data.user.id && selected.reviewStatus === 'pending' &&
            <button type="button" className="button button-outline" onClick={async (event) => {
              const button = event.currentTarget;
              button.disabled = true;
              try {
                const response = await fetch(`/api/backend/activities/${selected.id}/withdraw-review`, {
                  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reviewId: selected.reviewId }),
                });
                if (!response.ok) throw new Error();
                toast('success', 'Đã rút yêu cầu xét duyệt.');
                router.refresh();
              } catch {
                toast('error', 'Không thể rút yêu cầu. Vui lòng kiểm tra trạng thái hồ sơ.');
                router.refresh();
              } finally {
                button.disabled = false;
              }
            }}>Rút yêu cầu xét duyệt</button>}
          {(isStudentRole(data.user.role) || staffList) && <div className={styles.activityTabs} role="group" aria-label="Nội dung chi tiết">
            <button type="button" aria-pressed={showOverview} onClick={() => setDetailTab('overview')}>Tổng quan</button>
            {staffList && <button type="button" aria-pressed={detailTab === 'assignments'} onClick={() => setDetailTab('assignments')}>Phân công</button>}
            <button type="button" aria-pressed={showAttendance} onClick={() => setDetailTab('configuration')}>Điểm danh</button>
            {staffList && <button type="button" aria-pressed={detailTab === 'results'} onClick={() => setDetailTab('results')}>Kết quả</button>}
          </div>}
          {canReadResults && selected.status === 'pending_completed' && selected.endAt &&
            <div className={styles.finalizeActions}>
              <span>Chốt điểm tự động lúc {dateTime(new Date(pointDeadline(selected.endAt)).toISOString())}</span>
              {checkoutPending(selected)
                ? <span role="status">Vui lòng chờ phiên Check-out kết thúc.</span>
                : <OngoingActivityAction activity={selected} action="finalize" enabled detail />}
            </div>}
          {student && showOverview && (canRegisterForActivity(selected, registrationNow, lateRegistration(selected)) || selected.registrationStatus === 'registered') &&
            <div className="activity-card-actions staff-activity-detail-actions">
              <ActivityRegistration key={selected.registrationStatus ?? 'available'} activity={selected} now={registrationNow}
                detail cancel={selected.registrationStatus === 'registered'} lateRegistration={lateRegistration(selected)} />
            </div>}
          {staffList && showOverview && (selected.status === 'progress' || paused) && <div className="activity-card-actions staff-activity-detail-actions">
            <OngoingActivityAction activity={selected} action={paused ? 'resume' : 'incident'}
              enabled={paused ? serverTime < Date.parse(selected.endAt ?? '') : canManageOngoing(selected)} onStatusChange={updateDetailStatus} />
            <OngoingActivityAction activity={selected} action={paused ? 'close-incident' : 'end-early'} enabled={paused || canEndOngoing(selected)} detail />
          </div>}
          {showOverview && selected.status === 'draft' && selected.ownerId === data.user.id && staffList && <div className="activity-card-actions staff-activity-detail-actions">
            {publishButton(selected)}
            {selectedEditUrl ? <Link prefetch={false} className="button button-outline" href={selectedEditUrl}>Chỉnh sửa</Link>
              : <button type="button" className="button button-outline" disabled>Chỉnh sửa</button>}
            <ActivityRemoval activity={selected} actorId={data.user.id} label="Gỡ"
              disabled={!selectedExpired && (!!selected.reviewStatus || !currentDraftActions?.canRemove)} />
          </div>}
          {!canEdit && ((showAttendanceConfiguration && !['draft', 'pending_approve', 'pending_completed'].includes(selected.status)) || (canCancel && showOverview)) && <div className="activity-card-actions staff-activity-detail-actions">
            {showAttendanceConfiguration ? <AttendanceSessionDetails sessions={selected.sessions} /> : <>
              <ActivityRemoval activity={selected} actorId={data.user.id} cancel />
            </>}
          </div>}
        </div>}
        {selected && showAttendanceResults && <ActivityAttendanceResults key={selected.id} activityId={selected.id} />}
        {selected && staffList && detailTab === 'results' && !canReadResults &&
          <p className={styles.detailPanel}>{selected.ownerId !== data.user.id ? 'Chỉ người tạo hoạt động được xem kết quả.' : 'Chưa có kết quả điểm danh.'}</p>}
        {selected && staffList && showAttendance && <div className="activity-detail-grid">
          {showAttendanceConfiguration
            ? <AttendanceConfiguration activity={selected} serverTime={data.serverTime} />
            : <SessionReport activity={selected} now={registrationNow} personal={false} />}
        </div>}
        {selected && isStudentRole(data.user.role) && showAttendance && <div className="activity-detail-grid">
          <SessionReport activity={selected} now={registrationNow} personal />
          {(selected.registrationStatus === 'registered' || attendanceProof) &&
            <ActivityAttendanceTest key={`${selected.id}:${selected.registrationStatus}:${attendanceProof?.proof ?? ''}`}
              student={student} activity={selected} serverTime={data.serverTime} initialProof={attendanceProof} />}
        </div>}
        {selected && showOverview && <div className="activity-detail-grid">
          <ActivitySummary activity={selected} title={selected.name} headingRef={heading} status={workspaceActivityStatus(selected)}
            start={dateTime(selected.startAt)} end={dateTime(selected.endAt)} seats={availableSeats(selected)}>
            {selected.reviewReason && <p><strong>Lý do từ chối</strong> · {selected.reviewReason}</p>}
            {!selected.imageUrl && !selected.description && !selected.reviewReason && <p className="field-hint">Chưa có mô tả hoạt động.</p>}
          </ActivitySummary>
        </div>}
        {selected && staffList && detailTab === 'assignments' && <ActivityAssignments staff activity={selected}
          manager={selected.ownerId === data.user.id}
          canComplete={selected.ownerId === data.user.id && !['draft', 'pending_approve', 'cancelled', 'issues'].includes(selected.status)} />}

        {view === 'attendance' && !staffList && <section className="record-register" aria-labelledby="attendance-list-title">
          <header className="record-register-heading"><h2 id="attendance-list-title">Phiên điểm danh đã đăng ký</h2></header>
          <ServiceNotice title={locked}>{locked}</ServiceNotice>
          {attendanceActivities.flatMap((activity) => activity.sessions.map((session, index) =>
            <article className="attendance-ledger-row" key={activity.id + ':' + index}>
              <div><h3><Link className="activity-title" prefetch={false} href={href('activities', activity.id)}>{activity.name}</Link></h3><span className="status-label" data-status={session.status}>{statusLabels[session.status] ?? 'Chưa xác định'}</span></div>
              <dl className="record-facts"><div><dt>Loại phiên</dt><dd>{session.type === 'check_in' ? 'Check-in' : 'Check-out'}</dd></div><div><dt>Bắt đầu</dt><dd>{dateTime(session.startAt)}</dd></div><div><dt>Kết thúc</dt><dd>{dateTime(session.endAt)}</dd></div></dl>
              <button className="button button-primary" disabled>Bắt đầu điểm danh</button>
            </article>))}
          {!attendanceActivities.some((activity) => activity.sessions.length) && <div className="workspace-empty"><h3>Chưa có phiên điểm danh</h3></div>}
        </section>}

        {(view === 'statistics' || view === 'registrations') && <section className="participation-results" aria-label="Điểm và lịch sử tham gia">
          <dl className="result-scoreboard"><div><dt>Điểm đã ghi nhận</dt><dd>{earnedPoints}</dd></div><div><dt>Hoạt động đã đăng ký</dt><dd>{registrations.length}</dd></div></dl>
          <div className="record-register workspace-table" role="region" aria-label="Bảng kết quả tham gia" tabIndex={0}><table><caption>Kết quả tham gia</caption><thead><tr><th>Hoạt động</th><th>Ngày tham gia</th><th>Trạng thái</th><th>Điểm</th></tr></thead><tbody>{registrations.length ? registrations.slice((page - 1) * 10, page * 10).map((activity) => <tr key={activity.id}><td><ParticipationSummary activity={activity} /></td><td><span className="cell-key" aria-hidden="true">Ngày tham gia</span>{dateTime(activity.startAt)}</td><td><span className="cell-key" aria-hidden="true">Trạng thái</span><span className="status-label" data-status={activity.registrationStatus ?? undefined}>{statusLabels[activity.registrationStatus ?? ''] ?? 'Chưa xác định'}</span></td><td><span className="cell-key" aria-hidden="true">Điểm</span>{activity.awardedPoints}</td></tr>) : <tr><td colSpan={4}>Chưa có kết quả tham gia.</td></tr>}</tbody></table></div>
          {registrations.length > 10 && <div className="workspace-pagination"><button className="button button-outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Trang trước</button><span>Trang {page}</span><button className="button button-outline" disabled={page * 10 >= registrations.length} onClick={() => setPage(page + 1)}>Trang sau</button></div>}
        </section>}

        {view === 'evidence' && <EvidenceRecords items={data.evidence} canSubmit={student} />}

        {view === 'tasks' && <OfficerTaskCards student={student} manager={staffList}
          activities={staffList ? data.activities
            .filter(activity => activity.ownerId === data.user.id && !['draft', 'pending_approve'].includes(activity.status))
            .map(activity => ({
              ...activity,
              tasks: (activity.assignments ?? []).flatMap(row => row.mine === false && row.status ? [{
                ...row, assignee: assigneeLabel(row), status: row.status, startAt: row.startAt ?? null, endAt: row.endAt ?? null,
              }] : []),
            })) : data.activities} />}

        {view === 'profile' && <div className="profile-layout">
          <PersonalProfile user={data.user} />
          <section className="surface profile-card">
            <div className="profile-header"><h2>Bảo mật tài khoản</h2></div>
            <ChangePasswordForm />
          </section>
        </div>}
    {publicationDialog}
  </div>;
}
