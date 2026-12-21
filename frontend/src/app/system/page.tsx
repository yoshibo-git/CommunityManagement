import { ActivityReviews } from '@/components/activity-reviews';
import { StaffProposals } from '@/components/staff-proposals';
import { isOfficerRole, isReviewOfficer, isStudentRole, officerWorkspaceUrl } from '@/lib/workspace';
import { notFound, redirect } from 'next/navigation';
import { UserWorkspace } from '@/components/user-workspace';
import { EvidenceRecords } from '@/components/external-evidence';
import { PageHeader } from '@/components/workspace-layout';
import { backendUrl, sessionHeaders } from '@/lib/backend';
import { canRegisterForActivity, canRegisterLate, isStaffAttendanceActivity, userActivityGroup, workspaceViews, type WorkspaceData, type WorkspaceView } from '@/lib/workspace';
import { ActivityEditor } from '@/components/activity-editor';
import { OfficerWorkspace, PersonalAssignments } from '@/components/officer-workspace';
import { AdminAccounts } from '@/components/admin-accounts';
import { PublicActivityDetail } from '@/components/public-activity-detail';
import { WorkspaceOverview } from '@/components/workspace-overview';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Hệ thống', robots: { index: false, follow: false }, referrer: 'no-referrer' as const };

export default async function SystemPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const headers = await sessionHeaders();
  if (!headers.Cookie) redirect('/login');
  const query = await searchParams;
  if (query.view === 'officer' || query.view === 'reviews' || query.review !== undefined ||
    (query.view === 'tasks' && typeof query.taskActivity === 'string')) {
    const session = await fetch(backendUrl('auth/session'), {
      headers, cache: 'no-store', signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    if (session?.status === 401) redirect('/login');
    if (!session?.ok) return <div className="container not-found"><h1>Không thể tải dữ liệu</h1><p role="alert">Dịch vụ tạm thời không khả dụng.</p></div>;
    const user = await session.json() as WorkspaceData['user'];
    if (isOfficerRole(user.role)) return <OfficerWorkspace user={user} query={query} headers={headers} />;
    if (query.view === 'tasks' && typeof query.taskActivity === 'string' && (user.role === 'staff' || isStudentRole(user.role))) {
      return <div className="container system-workspace">
        <PageHeader cover><h1>Nhiệm vụ hoạt động</h1></PageHeader>
        <PersonalAssignments headers={headers} taskActivity={query.taskActivity} student={isStudentRole(user.role) && user.type === 'student'} />
      </div>;
    }
    if (user.role === 'staff' && typeof query.review === 'string' && /^[1-9]\d*$/.test(query.review) && Number(query.review) <= 4294967295) {
      return <ActivityReviews tab="publication" officer={false} reviewId={Number(query.review)} />;
    }
    if (user.role === 'staff' && query.view !== 'officer') redirect('/system?view=activities');
    notFound();
  }
  let response: Response;
  const workspaceUrl = backendUrl('system/workspace');
  workspaceUrl.searchParams.set('includeAccounts', 'false');
  try { response = await fetch(workspaceUrl, { headers: { ...headers, 'X-User-Activity': '1' }, cache: 'no-store', signal: AbortSignal.timeout(10000) }); }
  catch { return <div className="container not-found"><h1>Không thể tải dữ liệu</h1><p role="alert">Dịch vụ tạm thời không khả dụng.</p></div>; }
  if (response.status === 401) redirect('/login');
  if (!response.ok) return <div className="container not-found"><h1>Không thể tải dữ liệu</h1><p role="alert">Dịch vụ tạm thời không khả dụng.</p></div>;
  const data = await response.json() as WorkspaceData;
  const fromHome = query.view === 'activities' && query.from === 'home' && query.qr === undefined &&
    query.editor === undefined && typeof query.activity === 'string' && /^[1-9]\d*$/.test(query.activity) &&
    Number(query.activity) <= 4294967295;
  if (fromHome && (data.user.role === 'admin' || !data.activities.some(item => item.id === Number(query.activity)))) {
    return <PublicActivityDetail id={Number(query.activity)} />;
  }
  if (query.view === 'overview' && query.editor === undefined && query.activity === undefined && query.qr === undefined) {
    if (data.user.role === 'admin') redirect('/system?view=accounts');
    return <WorkspaceOverview data={data} headers={headers} />;
  }
  if (isOfficerRole(data.user.role) && query.view === 'tasks') redirect(`${officerWorkspaceUrl}&section=tasks&tab=mine`);
  if (isOfficerRole(data.user.role) && query.view === undefined) redirect(officerWorkspaceUrl);
  if (isReviewOfficer(data.user) && query.view !== 'profile') redirect(officerWorkspaceUrl);
  if (query.view === 'proposals') {
    if (data.user.role !== 'staff') notFound();
    const before = typeof query.before === 'string' && /^[1-9]\d*$/.test(query.before) && Number(query.before) <= 4294967295 ? query.before : undefined;
    return <StaffProposals headers={headers} before={before} />;
  }
  if (query.editor !== undefined) {
    if (data.user.role !== 'staff' || typeof query.editor !== 'string' || (query.editor !== 'new' && !/^[1-9]\d*$/.test(query.editor))) notFound();
    const id = query.editor === 'new' ? null : Number(query.editor);
    if (id !== null && (!Number.isSafeInteger(id) || id > 4294967295)) notFound();
    if (id !== null && query.action === 'publish') redirect(`/system?view=activities&activity=${id}`);
    const proposalId = typeof query.proposal === 'string' && /^[1-9]\d*$/.test(query.proposal) ? Number(query.proposal) : undefined;
    if (query.proposal !== undefined && (id !== null || !proposalId || proposalId > 4294967295)) notFound();
    const retry = typeof query.retry === 'string' ? data.activities.find(a => String(a.id) === query.retry) : undefined;
    if (query.retry !== undefined && (id !== null || proposalId || !retry || retry.ownerId !== data.user.id ||
      retry.status !== 'draft' || retry.external !== false || retry.reviewStatus !== 'rejected' ||
      !retry.startAt || !(Date.parse(retry.startAt) <= Date.parse(data.serverTime)))) notFound();
    return <ActivityEditor proposalId={proposalId} retryId={retry?.id} key={`${data.user.id}:${query.editor}:${proposalId ?? ""}:${retry?.id ?? ""}`} actorId={data.user.id} id={id}
      openConfiguration={query.tab === 'configuration'} savedActivity={data.activities.find((activity) => activity.id === id && activity.ownerId === data.user.id)}
      serverTime={data.serverTime} />;
  }
  const functionalUser = data.user.role === 'can_bo_chuc_nang' || data.user.role === 'can_bo_khoa';
  const view = query.view ?? (data.user.role === 'admin' ? 'accounts' : functionalUser ? 'profile' : 'activities');
  const allowed = data.user.role === 'admin' ? ['accounts'] : data.user.role === 'staff' ? ['activities', 'attendance', 'published', 'evidenceReview', 'tasks', 'profile'] : ['activities', 'registrations', 'attendance', 'statistics', 'evidence', 'tasks', 'profile'];
  if (typeof view !== 'string' || !Object.hasOwn(workspaceViews, view) || !allowed.includes(view)) notFound();
  if (view === 'evidenceReview' && data.user.role === 'staff') {
    const response = await fetch(backendUrl('evidence'), { headers, cache: 'no-store', signal: AbortSignal.timeout(10000) }).catch(() => null);
    if (response?.status === 401) redirect('/login');
    if (!response?.ok) return <p className="surface workspace-empty" role="alert">Không thể tải danh sách minh chứng. Vui lòng thử lại.</p>;
    const items = await response.json() as WorkspaceData['evidence'];
    return <div className="container system-workspace">
      <PageHeader cover><h1>{workspaceViews.evidenceReview}</h1></PageHeader>
      <EvidenceRecords items={items} manager />
    </div>;
  }
  if (view === 'accounts' && query.category === 'points') redirect('/system?view=accounts');
  if (view === 'accounts' && query.action === 'create') return <AdminAccounts creating />;
  const activityId = query.activity === undefined ? null : Number(query.activity);
  let attendanceProof: { proof: string; sessionId: number } | undefined;
  if (activityId !== null) {
    const activity = data.activities.find((item) => item.id === activityId);
    if (!Number.isSafeInteger(activityId) || !activity) notFound();
    if (data.user.role === 'staff' && view === 'attendance' && !isStaffAttendanceActivity(activity, Date.parse(data.serverTime))) notFound();
    if (query.qr !== undefined) {
      if (!isStudentRole(data.user.role) || view !== 'activities' || typeof query.qr !== 'string' ||
        !/^[A-Za-z0-9_-]{1,480}\.[A-Za-z0-9_-]{43}$/.test(query.qr)) notFound();
      try {
        const verification = await fetch(backendUrl(`activities/${activityId}/attendance-link`), {
          headers: { ...headers, 'X-Attendance-QR': query.qr }, cache: 'no-store', signal: AbortSignal.timeout(5000),
        });
        if (verification.ok) {
          const result = await verification.json() as { proof?: string; sessionId?: number };
          if (result.proof && typeof result.sessionId === 'number') attendanceProof = { proof: result.proof, sessionId: result.sessionId };
        }
      } catch { /* Treat an unavailable verifier as an invalid link. */ }
      if (!attendanceProof) return <div className="container not-found"><h1>Không thể mở phiên điểm danh</h1>
        <p role="alert">Mã QR đã hết hạn, phiên không khả dụng hoặc bạn chưa đăng ký. Hãy kiểm tra và quét lại.</p></div>;
    }
    if (isStudentRole(data.user.role)) {
      const now = Date.parse(data.serverTime);
      const lateRegistration = canRegisterLate(activity, now, data.lateRegistrationTesting);
      if ((view === 'activities' && !attendanceProof && !activity.registrationStatus &&
        (data.user.type !== 'student' || (!activity.reviewedInternal && !canRegisterForActivity(activity, now, lateRegistration)))) ||
        (view === 'attendance' && userActivityGroup(activity, now) !== 'attendance')) {
        if (fromHome) return <PublicActivityDetail id={activityId} />;
        notFound();
      }
    }
  }
  const staffGroup = data.user.role === 'staff' && view === 'activities' &&
    (query.group === 'upcoming' || query.group === 'review' || query.group === 'completed') ? query.group : 'all';
  const registeredOnly = isStudentRole(data.user.role) && view === 'activities' && query.group === 'registered';
  const accountCategory = query.category === 'faculties' ? 'Khoa và phòng ban' : 'Tài khoản';
  return <UserWorkspace key={`${view}:${activityId}:${staffGroup}:${registeredOnly}`} data={data} view={view as WorkspaceView}
    activityId={activityId} staffGroup={staffGroup} registeredOnly={registeredOnly} accountCategory={accountCategory} attendanceProof={attendanceProof} />;
}
