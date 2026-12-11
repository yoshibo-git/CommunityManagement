import { isOfficerRole, isReviewOfficer, isStudentRole, officerWorkspaceUrl } from '@/lib/workspace';
import { notFound, redirect } from 'next/navigation';
import { UserWorkspace } from '@/components/user-workspace';
import { BackLink } from '@/components/back-link';
import { backendUrl, sessionHeaders } from '@/lib/backend';
import { canRegisterForActivity, canRegisterLate, isStaffAttendanceActivity, userActivityGroup, workspaceViews, type WorkspaceData, type WorkspaceView } from '@/lib/workspace';
import { ActivityEditor } from '@/components/activity-editor';
import { OfficerWorkspace, PersonalAssignments } from '@/components/officer-workspace';
import { AdminAccounts } from '@/components/admin-accounts';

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
        <BackLink href="/system?view=tasks">Xem tất cả nhiệm vụ</BackLink>
        <div className="workspace-heading"><h1>Nhiệm vụ của tôi</h1></div>
        <PersonalAssignments headers={headers} taskActivity={query.taskActivity} />
      </div>;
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
  if (isOfficerRole(data.user.role) && query.view === 'tasks') redirect(`${officerWorkspaceUrl}&section=tasks&tab=mine`);
  if (isOfficerRole(data.user.role) && query.view === undefined) redirect(officerWorkspaceUrl);
  if (isReviewOfficer(data.user) && query.view !== 'profile') redirect(officerWorkspaceUrl);
  if (query.editor !== undefined) {
    if (data.user.role !== 'staff' || typeof query.editor !== 'string' || (query.editor !== 'new' && !/^[1-9]\d*$/.test(query.editor))) notFound();
    const id = query.editor === 'new' ? null : Number(query.editor);
    if (id !== null && (!Number.isSafeInteger(id) || id > 4294967295)) notFound();
    if (id !== null && query.action === 'publish') redirect(`/system?view=activities&activity=${id}`);
    return <ActivityEditor key={`${data.user.id}:${query.editor}`} actorId={data.user.id} id={id}
      openConfiguration={query.tab === 'configuration'} savedActivity={data.activities.find((activity) => activity.id === id && activity.ownerId === data.user.id)}
      serverTime={data.serverTime} />;
  }
  const functionalUser = data.user.role === 'can_bo_chuc_nang' || data.user.role === 'can_bo_khoa';
  const view = query.view ?? (data.user.role === 'admin' ? 'accounts' : functionalUser ? 'profile' : 'activities');
  const allowed = data.user.role === 'admin' ? ['accounts'] : data.user.role === 'staff' ? ['activities', 'attendance', 'published', 'evidenceReview', 'tasks', 'profile'] : ['activities', 'registrations', 'attendance', 'statistics', 'evidence', 'tasks', 'profile'];
  if (typeof view !== 'string' || !Object.hasOwn(workspaceViews, view) || !allowed.includes(view)) notFound();
  if (view === 'accounts' && query.action === 'create') return <AdminAccounts activities={[]} creating />;
  const activityId = query.activity === undefined ? null : Number(query.activity);
  let attendanceProof: { proof: string; sessionId: number } | undefined;
  if (activityId !== null) {
    const activity = data.activities.find((item) => item.id === activityId);
    if (!Number.isSafeInteger(activityId) || !activity) notFound();
    if (data.user.role === 'staff' && view === 'attendance' && !isStaffAttendanceActivity(activity)) notFound();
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
        (view === 'attendance' && userActivityGroup(activity, now) !== 'attendance')) notFound();
    }
  }
  const showUpcoming = data.user.role === 'staff' && view === 'activities' && query.group === 'upcoming';
  return <UserWorkspace key={`${view}:${activityId}:${showUpcoming}`} data={data} view={view as WorkspaceView}
    activityId={activityId} showUpcoming={showUpcoming} attendanceProof={attendanceProof} />;
}
