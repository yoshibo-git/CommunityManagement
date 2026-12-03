'use client';

import { automaticActivityCompletion, isStudentRole } from '@/lib/workspace';

import { ChangePasswordForm } from './change-password-form';
import { PersonalProfile } from './personal-profile';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from './icon';
import { ServiceNotice } from './service-notice';
import { ActivityBackLink } from './activity-back-link';
import { AdminAccounts } from './admin-accounts';
import { AdminActionDialog } from './admin-action-dialog';
import { SelectField } from './select-field';
import { ActivityMedia } from './activity-media';
import { ActivityStatusLabel } from './activity-status-label';
import { OngoingActivityAction } from './ongoing-activity-action';
import { AttendanceConfiguration, AttendanceSessionDetails } from './attendance-configuration';
import { ActivityAttendanceResults } from './activity-attendance-results';
import { ActivityAttendanceTest } from './activity-attendance-test';
import { ActivityRegistrationList } from './activity-registration-list';
import { assignmentKey, type Assignment } from '@/lib/activity-draft';
import { useToast } from './toast';
import { activityStatusLabel, canRegisterByDeadline, canRegisterForActivity, canRegisterLate, hasOpenAttendanceSession, isActivityPublicationExpired, isStaffAttendanceActivity, userActivityGroup, workspaceViews, type SystemActivity, type WorkspaceView, type WorkspaceData } from '@/lib/workspace';

const dateTime = (value: string | null) => value ? new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
}).format(new Date(value)) : 'Chưa có thông tin';

const statusLabels: Record<string, string> = {
  registered: 'Đã đăng ký', completed: 'Hoàn thành', missed: 'Không hoàn thành',
  assigned: 'Đã phân công', in_progress: 'Đang thực hiện', pending_review: 'Chờ xác nhận',
  scheduled: 'Đã lên lịch', open: 'Đang mở', closed: 'Đã đóng',
  pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối',
};

function ActivityRegistration({ activity, now, detail = false, cancel = false, lateRegistration = false }: {
  activity: SystemActivity; now: number; detail?: boolean; cancel?: boolean; lateRegistration?: boolean;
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
  return <>
    <button type="button" className={`button ${cancel ? 'button-outline activity-danger' : 'button-primary'}${detail ? ' activity-detail-registration' : ''}`}
      disabled={!canSubmit || pending} onClick={() => dialog.current?.showModal()}>
      {cancel ? 'Hủy đăng ký' : alreadyRegistered ? 'Đã đăng ký' : 'Đăng ký ngay'}
    </button>
    <dialog ref={dialog} className="surface face-guide" aria-labelledby={titleId}
      onCancel={(event) => { if (pending) event.preventDefault(); }}>
      <h2 id={titleId}>{cancel ? 'Xác nhận hủy đăng ký' : 'Xác nhận đăng ký hoạt động'}</h2>
      <p>{cancel ? 'Bạn muốn hủy đăng ký tham gia' : 'Bạn muốn đăng ký tham gia'} “{activity.name}”?</p>
      <div className="face-guide-actions">
        <button type="button" className="button button-outline" disabled={pending} onClick={() => dialog.current?.close()}>Quay lại</button>
        <button type="button" className={cancel ? 'button button-outline activity-danger' : 'button button-primary'} disabled={!canSubmit || pending} onClick={() => void submit()}>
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
  const action = label ?? (cancel ? 'Hủy' : 'Xóa bản nháp');
  const reviewRemoval = !cancel && !!activity.reviewStatus;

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

function ActivityAssignments({ activity, canComplete }: { activity: SystemActivity; canComplete: boolean }) {
  const [saving, setSaving] = useState<number>();
  const router = useRouter();
  const toast = useToast();
  const rows = [...(activity.assignments ?? [])]
    .sort((first, second) => Number(second.type === 'leader') - Number(first.type === 'leader'));
  async function complete(id: number) {
    if (saving !== undefined) return;
    setSaving(id);
    try {
      const response = await fetch(`/api/backend/activities/${activity.id}/tasks/${id}/complete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (!response.ok) throw new Error();
      toast('success', 'Đã đánh dấu nhiệm vụ hoàn thành.');
      router.refresh();
    } catch { toast('error', 'Không thể cập nhật nhiệm vụ. Vui lòng thử lại.'); }
    finally { setSaving(undefined); }
  }
  return <section className="surface activity-detail">
    <div className="activity-detail-section-heading"><h2>Phân công</h2></div>
    {rows.length > 0 ? <div className="activity-task-table" tabIndex={0} role="region" aria-label="Danh sách phân công">
      <table><thead><tr><th scope="col">Loại nhiệm vụ</th><th scope="col">Tên nhiệm vụ</th><th scope="col">Người phụ trách</th><th scope="col">Trạng thái</th></tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index}>
        <td>{row.type === 'leader' ? 'Trưởng BTC' : 'Thành viên'}</td><td>{row.name}</td><td>{row.assignee}</td>
        <td><span className="status-label" data-status={row.status}>{row.status === 'completed' ? 'Hoàn thành' : 'Chưa hoàn thành'}</span>
          {canComplete && row.status && row.status !== 'completed' && <button type="button" className="text-button" disabled={saving !== undefined} onClick={() => void complete(row.id)}>{saving === row.id ? 'Đang lưu…' : 'Đánh dấu hoàn thành'}</button>}
        </td>
      </tr>)}</tbody></table>
    </div> : <p>Chưa có nhiệm vụ hiển thị.</p>}
  </section>;
}

function EvidenceRecords({ items }: { items: WorkspaceData['evidence'] }) {
  const [status, setStatus] = useState('pending');
  const visible = items.filter((item) => item.status === status);
  return <section className="surface evidence-records">
    <div className="evidence-tabs" role="group" aria-label="Trạng thái minh chứng">
      {['pending', 'approved', 'rejected'].map((value) => <button className="button button-outline" key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}>{statusLabels[value]}</button>)}
    </div>
    {visible.length ? visible.map((item) => <article key={item.id}><div className="activity-card-top"><h2>{item.name}</h2><span className="status-label" data-status={item.status}>{statusLabels[item.status]}</span></div><p>{item.organization}</p><p>{item.date?.split('-').reverse().join('/')}</p>{item.reason && <p>{item.reason}</p>}<button className="button button-outline" disabled>Xem tệp minh chứng</button></article>) : <div className="workspace-empty"><h2>Chưa có minh chứng</h2></div>}
  </section>;
}

export function UserWorkspace({ data, view, activityId, showUpcoming = false, attendanceProof }: {
  data: WorkspaceData; view: WorkspaceView; activityId: number | null; showUpcoming?: boolean;
  attendanceProof?: { proof: string; sessionId: number };
}) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [activityListPage, setActivityListPage] = useState({ view, page: 1 });
  const activityPage = activityListPage.view === view ? activityListPage.page : 1;
  const [staffGroup, setStaffGroup] = useState(showUpcoming ? 'upcoming' : 'review');
  const [detailTab, setDetailTab] = useState<'overview' | 'configuration' | 'registrations' | 'results'>('overview');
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
  const tasks = data.activities.flatMap((activity) => activity.tasks.map((task) => ({ ...task, activity: activity.name })));
  const registrations = data.activities.filter((activity) => activity.registrationStatus);
  const attendanceActivities = activityId === null ? registrations : registrations.filter((activity) => activity.id === activityId);
  const earnedPoints = registrations.reduce((total, activity) => total + activity.awardedPoints, 0) + data.evidence.reduce((total, item) => total + item.points, 0);
  const href = (next: WorkspaceView, activity?: number) => `/system?view=${next}${activity ? `&activity=${activity}` : ''}`;
  const staffAttendance = staffList && view === 'attendance';
  const canEndOngoing = (activity: SystemActivity) => staffList &&
    activity.status === 'progress' && Date.parse(activity.startAt ?? '') <= serverTime;
  const canManageOngoing = (activity: SystemActivity) =>
    canEndOngoing(activity) && serverTime < Date.parse(activity.endAt ?? '');
  const selectedActivity = (view === 'activities' || view === 'published' || staffAttendance) ? data.activities.find((activity) => activity.id === activityId) : undefined;
  useEffect(() => {
    if (!automaticActivityCompletion || attendanceProof || (!student && !staffList)) return;
    const activities = selectedActivity ? [selectedActivity] : data.activities;
    const deadlines = activities.flatMap((activity) => {
      if (!['published', 'pending', 'progress', 'pending_completed'].includes(activity.status) || !activity.endAt) return [];
      const checkouts = activity.sessions.filter((session) => session.type === 'check_out');
      return checkouts.length ? [Math.max(Date.parse(activity.endAt), ...checkouts.map((session) => Date.parse(session.endAt)))] : [];
    });
    if (!deadlines.length) return;
    const deadline = Math.min(...deadlines);
    const started = performance.now();
    const timer = window.setInterval(() => {
      if (serverTime + performance.now() - started >= deadline) router.refresh();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [attendanceProof, data.activities, router, selectedActivity, serverTime, staffList, student]);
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
  const showDetailTabs = staffList && !!selected && !['draft', 'published', 'pending'].includes(selected.status);
  const canReadResults = showDetailTabs && selected.ownerId === data.user.id;
  const showAttendanceResults = canReadResults && detailTab === 'results';
  const canManageDraft = (activity: SystemActivity) =>
    data.user.role === 'staff' && activity.ownerId === data.user.id && activity.status === 'draft' && activity.reviewStatus !== 'pending';
  const canRemoveRejected = (activity: SystemActivity) => canManageDraft(activity) &&
    activity.reviewStatus === 'rejected' && isActivityPublicationExpired(activity.startAt, registrationNow);
  const canEdit = !!selected && canManageDraft(selected);
  const draftActionId = canEdit ? selected?.id : undefined;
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
    ? currentDraftActions?.canPublish === true : activity.reviewStatus === 'approved' || activity.external === true);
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
    if (assignments.filter(({ type }) => type === 'leader').length !== 1) return 'Chọn đúng một Trưởng BTC trong phần Chỉnh sửa trước khi công bố.';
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
  const day = 86400000;
  const offset = 7 * 3600000;
  const canCancelActivity = (activity: SystemActivity) => data.user.role === 'staff' && activity.ownerId === data.user.id &&
    activity.status === 'published' && !!activity.startAt &&
    Date.parse(data.serverTime) < (Math.floor((Date.parse(activity.startAt) + offset) / day) - 1) * day - offset;
  const canCancel = !!selected && canCancelActivity(selected);
  const canConfigureUpcoming = staffList && !!selected && selected.ownerId === data.user.id &&
    (selected.status === 'published' || selected.status === 'pending') && serverTime < Date.parse(selected.startAt ?? '');
  const canConfigureAttendance = staffList && !!selected &&
    (canEdit || canConfigureUpcoming || canManageOngoing(selected) || paused || selected.status === 'pending_completed');
  const showAttendanceConfiguration = canConfigureAttendance && detailTab === 'configuration';
  const canViewRegistrations = staffList && !!selected && selected.ownerId === data.user.id && selected.status !== 'draft';
  const showActivityRegistrations = canViewRegistrations && detailTab === 'registrations';
  const showOverview = !showAttendanceConfiguration && !showActivityRegistrations && !showAttendanceResults;
  const activityViews: WorkspaceView[] = staffList ? ['activities', 'attendance', 'published', 'evidenceReview'] : isStudentRole(data.user.role) ? ['activities', 'registrations', 'evidence'] : [];
  const activityScroller = activityViews.includes(view);
  const upcomingStatuses = ['published', 'pending'];
  const staffReview = staffList && view === 'activities' && staffGroup === 'review';
  const upcoming = (activity: SystemActivity) => upcomingStatuses.includes(activity.status) && !!activity.startAt && Date.parse(activity.startAt) > Date.parse(data.serverTime);
  const source = staffAttendance
    ? data.activities.filter(isStaffAttendanceActivity)
    : view === 'published'
      ? data.activities.filter((activity) => ['completed', 'issues', 'cancelled'].includes(activity.status))
      : staffList ? data.activities.filter((activity) => staffGroup === 'review'
        ? activity.ownerId === data.user.id && !!activity.reviewStatus
        : upcoming(activity)) : data.activities;
  const showStatusFilter = staffList && (view === 'published' || (view === 'activities' && staffGroup === 'upcoming'));
  const userActivityList = isStudentRole(data.user.role) && view === 'activities';
  const showSearch = !staffList || showStatusFilter || staffReview;
  const visible = source.filter((activity) =>
    (!showSearch || activity.name.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi'))) &&
    (!showStatusFilter || activityFilter === 'all' || activity.status === activityFilter) &&
    (!staffReview || reviewFilter === 'all' || activity.reviewStatus === reviewFilter) &&
    (!userActivityList || (student && (activity.registrationStatus === 'registered' &&
      ['published', 'pending', 'progress', 'pending_completed'].includes(activity.status) ||
      userActivityGroup(activity, registrationNow, lateRegistration(activity)) !== null))));
  const pageItems = visible.slice(activityScroller ? 0 : (page - 1) * 10, activityScroller ? activityPage * 10 : page * 10);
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
  }, [activityFilter, activityScroller, pageItems.length, reviewFilter, search, selectedActivity, staffGroup, view]);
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

  function workspaceActivityStatus(activity: SystemActivity) {
    if (studentAttendanceAvailable(activity) && !['published', 'pending'].includes(activity.status)) {
      return <span className="status-label" data-status="progress">Điểm danh ngay</span>;
    }
    if (student && activity.registrationStatus === 'registered' && ['published', 'pending'].includes(activity.status)) {
      return <span className="status-label" data-status="registered">Đã đăng ký</span>;
    }
    return <ActivityStatusLabel status={activity.status} reviewStatus={activity.reviewStatus} />;
  }

  function activityCard(activity: SystemActivity) {
    const attendanceAvailable = studentAttendanceAvailable(activity);
    return <article className="surface activity-card" key={activity.id}>
      <ActivityMedia src={activity.imageUrl} />
      <div className="activity-card-top">
        <h2>{activity.name}</h2>{staffReview
          ? <ActivityStatusLabel status="draft" reviewStatus={activity.reviewStatus} />
          : workspaceActivityStatus(activity)}
        {activity.registrationStatus && activity.registrationStatus !== 'registered' && <span className="status-label activity-registration-status" data-status={activity.registrationStatus}>{statusLabels[activity.registrationStatus] ?? 'Chưa xác định'}</span>}
      </div>
      <dl className="activity-facts"><div><dt>Thời gian</dt><dd>{dateTime(activity.startAt)}</dd></div><div><dt>Địa điểm</dt><dd>{activity.location}</dd></div><div><dt>Số chỗ còn lại</dt><dd>{activity.capacity === null ? 'Không giới hạn' : Math.max(0, activity.capacity - activity.registrations)}</dd></div><div><dt>Điểm hoạt động</dt><dd>{activity.points}</dd></div></dl>
      <div className={staffList ? `activity-card-actions staff-card-actions${staffReview ? ' staff-review-actions' : ''}` : 'activity-card-actions'}>
        {attendanceAvailable
          ? <Link prefetch={false} className="button button-primary" href={`${href('activities', activity.id)}#activity-attendance`}>Điểm danh</Link>
          : <Link prefetch={false} className="button button-outline" href={`${href(view, activity.id)}${staffList && view === 'activities' && staffGroup === 'upcoming' ? '&group=upcoming' : ''}`} aria-label={`Xem chi tiết ${activity.name}`}>Xem chi tiết</Link>}
        {staffReview && (activity.status === 'draft' ? publishButton(activity) : activity.reviewStatus === 'approved' &&
          <button className="button button-primary" type="button" disabled>Đã công bố</button>)}
        {student && !attendanceAvailable && <ActivityRegistration activity={activity} now={registrationNow} lateRegistration={lateRegistration(activity)} />}
        {staffAttendance && <OngoingActivityAction activity={activity}
          action={activity.status === 'pending_issues' ? 'close-incident' : 'end-early'}
          enabled={activity.status === 'pending_issues' || canEndOngoing(activity)} />}
        {staffList && view === 'activities' && !staffReview && (activity.status !== 'draft' || !activity.reviewStatus) && <ActivityRemoval activity={activity} actorId={data.user.id} cancel={activity.status !== 'draft'}
          disabled={!canManageDraft(activity) && !canCancelActivity(activity)} />}
      </div>
    </article>;
  }

  return <div className="container system-workspace">
        {data.user.role !== 'admin' && (selected || !activityViews.includes(view)) &&
          <ActivityBackLink
            view={staffAttendance ? 'attendance' : view === 'published' ? 'published' : 'activities'}
            upcoming={staffList && view === 'activities' && (showUpcoming || selected?.status === 'published' || selected?.status === 'pending')} />}
        <div className={selected ? 'workspace-heading activity-detail-heading' : 'workspace-heading'}><div><h1 ref={heading} tabIndex={-1}>{selected ? 'Chi tiết hoạt động' : activityViews.includes(view) ? workspaceViews.activities : workspaceViews[view]}</h1></div></div>

        {!automaticActivityCompletion && staffList && showOverview && selected?.status === 'progress' && serverTime >= Date.parse(selected.endAt ?? '') &&
          <p className="workspace-description">Đã qua giờ kết thúc. Chọn Kết thúc để chuyển hoạt động sang Chờ xác nhận hoàn thành.</p>}

        {!selected && activityViews.includes(view) && <nav className="workspace-tabs" aria-label="Các mục hoạt động">{activityViews.map((tab) => <Link key={tab} className="button button-outline" href={href(tab)} prefetch={false} aria-current={view === tab ? 'page' : undefined}>{workspaceViews[tab]}</Link>)}</nav>}
        {data.user.role === 'staff' && view === 'activities' && !selected && <div className="staff-activity-toolbar">
          <div className="evidence-tabs" role="group" aria-label="Nhóm hoạt động">
            <button type="button" className="button button-outline" aria-pressed={staffGroup === 'review'} onClick={() => { setStaffGroup('review'); resetListPage(); }}>Xét duyệt</button>
            <button type="button" className="button button-outline" aria-pressed={staffGroup === 'upcoming'} onClick={() => { setStaffGroup('upcoming'); resetListPage(); }}>Đăng ký</button>
          </div>
          <Link className="button button-primary" href="/system?view=activities&editor=new" prefetch={false}>Tạo hoạt động</Link>
        </div>}

        {view === 'evidenceReview' && <section className="surface workspace-empty"><Icon name="document" /><h2>Duyệt minh chứng</h2><p>Chức năng duyệt minh chứng chưa khả dụng.</p><div className="activity-card-actions"><button className="button button-primary" disabled>Duyệt</button><button className="button button-outline" disabled>Từ chối</button></div></section>}
        {view === 'accounts' && <AdminAccounts activities={data.activities} />}

        {(view === 'activities' || view === 'published' || staffAttendance) && !selected && <>
          {showSearch && <form className={staffList ? 'workspace-toolbar staff-activity-filters' : 'workspace-toolbar'} onSubmit={(event) => event.preventDefault()}><div className="field"><label htmlFor="activity-search">Tìm kiếm</label><input id="activity-search" type="search" value={search} onChange={(event) => { setSearch(event.target.value); resetListPage(); }} placeholder="Nhập tên hoạt động" /></div>
          {showStatusFilter && <label className="field">Trạng thái hoạt động<SelectField value={activityFilter} onChange={(event) => { setActivityFilter(event.target.value); resetListPage(); }}>
            <option value="all">Tất cả</option>{(view === 'activities' ? upcomingStatuses : [...new Set(source.map((activity) => activity.status))]).map((status) => <option key={status} value={status}>{activityStatusLabel(status)}</option>)}
          </SelectField></label>}
          {staffReview && <label className="field">Trạng thái xét duyệt<SelectField value={reviewFilter} onChange={(event) => { setReviewFilter(event.target.value); resetListPage(); }}>
            <option value="all">Tất cả</option><option value="pending">Chờ xét duyệt</option>
            <option value="approved">Đã duyệt</option><option value="rejected">Từ chối</option>
          </SelectField></label>}</form>}
          {visible.length ? <div className={activityScroller ? 'activity-list activity-scroll-list' : 'activity-list'}
            ref={activityScroller ? activityListRef : undefined} tabIndex={activityScroller ? 0 : undefined} role={activityScroller ? 'region' : undefined}
            aria-label={activityScroller ? 'Danh sách thẻ hoạt động' : undefined}
            onScroll={activityScroller ? (event) => {
              const list = event.currentTarget;
              if (pageItems.length < visible.length && list.scrollHeight - list.scrollTop - list.clientHeight < 80) {
                setActivityPage((current) => Math.max(current, activityPage + 1));
              }
            } : undefined}>{pageItems.map(activityCard)}</div> : <div className="surface workspace-empty"><Icon name="calendar" /><h2>{staffList && view === 'activities' && staffGroup === 'review' ? 'Chưa có hoạt động đã gửi xét duyệt.' : 'Chưa có hoạt động nào!'}</h2></div>}
          {!activityScroller && visible.length > 10 && <div className="workspace-pagination"><button className="button button-outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Trang trước</button><span>Trang {page}</span><button className="button button-outline" disabled={page * 10 >= visible.length} onClick={() => setPage(page + 1)}>Trang sau</button></div>}
        </>}

        {selected && <div className="staff-activity-detail-toolbar">
          {(isStudentRole(data.user.role) || (staffList && (showDetailTabs || canConfigureAttendance || canViewRegistrations))) && <div className="evidence-tabs" role="group" aria-label="Nội dung chi tiết">
            <button type="button" className="button button-outline" aria-pressed={showOverview} onClick={() => setDetailTab('overview')}>Tổng quan</button>
            {canConfigureAttendance && <button type="button" className="button button-outline" aria-pressed={showAttendanceConfiguration} onClick={() => setDetailTab('configuration')}>Điểm danh</button>}
            {canViewRegistrations && <button type="button" className="button button-outline" aria-pressed={showActivityRegistrations}
              onClick={() => setDetailTab('registrations')}>Danh sách đăng ký</button>}
            {canReadResults && <button type="button" className="button button-outline" aria-pressed={showAttendanceResults} onClick={() => setDetailTab('results')}>Kết quả</button>}
          </div>}
          {student && (canRegisterForActivity(selected, registrationNow, lateRegistration(selected)) || selected.registrationStatus === 'registered') &&
            <div className="activity-card-actions staff-activity-detail-actions">
              <ActivityRegistration key={selected.registrationStatus ?? 'available'} activity={selected} now={registrationNow}
                detail cancel={selected.registrationStatus === 'registered'} lateRegistration={lateRegistration(selected)} />
            </div>}
          {staffList && showOverview && isStaffAttendanceActivity(selected) && <div className="activity-card-actions staff-activity-detail-actions">
            <OngoingActivityAction activity={selected} action={paused ? 'resume' : 'incident'}
              enabled={paused ? serverTime < Date.parse(selected.endAt ?? '') : canManageOngoing(selected)} onStatusChange={updateDetailStatus} />
            <OngoingActivityAction activity={selected} action={paused ? 'close-incident' : 'end-early'} enabled={paused || canEndOngoing(selected)} detail />
          </div>}
          {selected.status === 'draft' && selected.ownerId === data.user.id && staffList && <div className="activity-card-actions staff-activity-detail-actions">
            {publishButton(selected)}
            {canEdit ? <Link prefetch={false} className="button button-outline" href={`/system?view=activities&editor=${selected.id}`}>Chỉnh sửa</Link>
              : <button type="button" className="button button-outline" disabled>Chỉnh sửa</button>}
            <ActivityRemoval activity={selected} actorId={data.user.id} label="Gỡ"
              disabled={selected.reviewStatus ? !canRemoveRejected(selected) : !currentDraftActions?.canRemove} />
          </div>}
          {!canEdit && ((showAttendanceConfiguration && selected.status !== 'pending_completed') || (canCancel && !showActivityRegistrations)) && <div className="activity-card-actions staff-activity-detail-actions">
            {showAttendanceConfiguration ? <AttendanceSessionDetails sessions={selected.sessions} /> : <>
              <ActivityRemoval activity={selected} actorId={data.user.id} cancel />
            </>}
          </div>}
        </div>}
        {selected && showAttendanceResults && <ActivityAttendanceResults key={selected.id} activityId={selected.id} />}
        {selected && showAttendanceConfiguration && <AttendanceConfiguration activity={selected} serverTime={data.serverTime} />}
        {selected && showActivityRegistrations && <ActivityRegistrationList activityId={selected.id} />}
        {selected && showOverview && <div className="activity-detail-grid">
          <section className="surface activity-detail activity-general">
            <div className="activity-detail-section-heading"><h2>Thông tin chung</h2></div>
            <div className="activity-card-top"><h3 className="activity-detail-name">{selected.name}</h3>{workspaceActivityStatus(selected)}</div>
            <ActivityMedia src={selected.imageUrl} preview />{selected.description && <p>{selected.description}</p>}
            {selected.reviewReason && <p><strong>Lý do từ chối</strong> · {selected.reviewReason}</p>}
            <dl className="activity-facts">
              <div><dt>Bắt đầu</dt><dd>{dateTime(selected.startAt)}</dd></div>
              <div><dt>Kết thúc</dt><dd>{dateTime(selected.endAt)}</dd></div>
              <div className="activity-location"><dt>Địa điểm</dt><dd>{selected.location || 'Chưa có thông tin'}</dd></div>
              {selected.locationNote && <div className="activity-location-note"><dt>Ghi chú</dt><dd>{selected.locationNote}</dd></div>}
              <div className="activity-points"><dt>Điểm hoạt động</dt><dd>{selected.points}</dd></div>
              <div className="activity-capacity-fact"><dt>Số chỗ còn lại</dt><dd>{selected.capacity === null ? 'Không giới hạn' : Math.max(0, selected.capacity - selected.registrations)}</dd></div>
            </dl>
          </section>
          {isStudentRole(data.user.role) && <ActivityAttendanceTest key={`${selected.id}:${selected.registrationStatus}:${attendanceProof?.proof ?? ''}`}
            student={student} activity={selected} serverTime={data.serverTime} initialProof={attendanceProof} />}
          {staffList && <ActivityAssignments activity={selected}
            canComplete={selected.ownerId === data.user.id && !['draft', 'cancelled', 'issues'].includes(selected.status)} />}
        </div>}

        {view === 'attendance' && !staffList && <><p className="workspace-description">Phiên điểm danh của các hoạt động bạn đã đăng ký.</p>{attendanceActivities.flatMap((activity) => activity.sessions.map((session, index) => <section className="surface attendance-card" key={`${activity.id}-${index}`}><div className="activity-card-top"><h2>{activity.name}</h2><span className="status-label" data-status={session.status}>{statusLabels[session.status] ?? 'Chưa xác định'}</span></div><p>{session.type === 'check_in' ? 'Check-in' : 'Checkout'}</p><p>{dateTime(session.startAt)} — {dateTime(session.endAt)}</p><div className="verification-steps"><span>Quét QR</span><span>Vị trí GPS</span><span>Xác minh FaceIO</span><span>Xác nhận</span></div><ServiceNotice title={locked}>{locked}</ServiceNotice><button className="button button-primary" disabled>Bắt đầu điểm danh</button></section>))}{!attendanceActivities.some((activity) => activity.sessions.length) && <div className="surface workspace-empty"><h2>Chưa có phiên điểm danh</h2></div>}</>}

        {(view === 'statistics' || view === 'registrations') && <>
          <div className="workspace-statistics"><div className="surface"><span>Hoạt động đã đăng ký</span><strong>{registrations.length}</strong></div><div className="surface"><span>Điểm đã ghi nhận</span><strong>{earnedPoints}</strong></div></div>
          <div className="surface workspace-table"><table><caption>Kết quả tham gia</caption><thead><tr><th>Hoạt động</th><th>Ngày tham gia</th><th>Trạng thái</th><th>Điểm</th></tr></thead><tbody>{registrations.length ? registrations.slice((page - 1) * 10, page * 10).map((activity) => <tr key={activity.id}><td>{activity.sessions.length > 0 ? <Link prefetch={false} href={href('activities', activity.id)}>{activity.name}</Link> : activity.name}</td><td>{dateTime(activity.startAt)}</td><td><span className="status-label" data-status={activity.registrationStatus ?? undefined}>{statusLabels[activity.registrationStatus ?? ''] ?? 'Chưa xác định'}</span></td><td>{activity.awardedPoints}</td></tr>) : <tr><td colSpan={4}>Chưa có kết quả tham gia.</td></tr>}</tbody></table></div>
          {registrations.length > 10 && <div className="workspace-pagination"><button className="button button-outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Trang trước</button><span>Trang {page}</span><button className="button button-outline" disabled={page * 10 >= registrations.length} onClick={() => setPage(page + 1)}>Trang sau</button></div>}
        </>}

        {view === 'evidence' && <div className="evidence-layout"><section className="surface evidence-form"><h2>Nộp minh chứng</h2><p className="field-hint">Hoạt động cộng đồng ngoài hệ thống.</p><fieldset disabled><div className="field"><label htmlFor="evidence-name">Tên hoạt động</label><input id="evidence-name" /></div><div className="field"><label htmlFor="evidence-organization">Đơn vị tổ chức</label><input id="evidence-organization" /></div><div className="field"><label htmlFor="evidence-date">Ngày tham gia</label><input id="evidence-date" type="date" /></div><div className="field"><label htmlFor="evidence-description">Mô tả hoạt động</label><textarea id="evidence-description" rows={3} /></div><div className="field"><label htmlFor="evidence-file">Tệp minh chứng</label><input id="evidence-file" type="file" accept=".jpg,.jpeg,.png,.pdf" /><p className="field-hint">JPG, JPEG, PNG hoặc PDF · Tối đa 10 MB</p></div></fieldset><button className="button button-primary" disabled>Nộp minh chứng</button></section><EvidenceRecords items={data.evidence} /></div>}

        {view === 'tasks' && <>{tasks.length ? tasks.map((task) => <article className="surface task-card" key={task.id}><div className="activity-card-top"><h2>{task.name}</h2><span className="status-label" data-status={task.status}>{statusLabels[task.status] ?? 'Chưa xác định'}</span></div><p>{task.activity}</p><div className="activity-card-actions"><button className="button button-primary" disabled>Bắt đầu</button><button className="button button-outline" disabled>Báo hoàn thành</button></div></article>) : <div className="surface workspace-empty"><h2>Chưa có nhiệm vụ được giao</h2></div>}</>}

        {view === 'profile' && <div className="profile-layout">
          <PersonalProfile user={data.user} />
          <section className="surface profile-card">
            <div className="profile-header"><h2>Bảo mật tài khoản</h2></div>
            <ChangePasswordForm />
          </section>
        </div>}
    {staffList && <AdminActionDialog dialog={publishDialog} title="Công bố hoạt động?" confirmLabel="Xác nhận công bố"
      confirmClass="button button-primary" message={`Hoạt động “${publishTarget?.name ?? ''}” sẽ mở đăng ký và người phụ trách sẽ nhận thông báo phân công.`}
      onConfirm={publishActivity} />}
  </div>;
}
