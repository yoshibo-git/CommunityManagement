import { PageHeader } from './workspace-layout';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { backendUrl } from '@/lib/backend';
import {
  canAccessDepartmentReviewHistory, isReviewOfficer, officerReviewsUrl, titleWithDates,
  type SystemActivity, type WorkspaceData,
} from '@/lib/workspace';
import { ActivityReviews } from './activity-reviews';
import { ActivityAssignments } from './activity-assignments';
import { PublicActivityDetail } from './public-activity-detail';
import { ActivitySummary } from './activity-summary';
import { ActivityStatusLabel } from './activity-status-label';
import { OfficerActivityList } from './officer-activity-cards';
import { OfficerTaskCards, type AssignedActivity } from './officer-task-cards';
import { displayDate, remainingSeats, type ListedActivity } from '@/lib/officer-activities';

export async function PersonalAssignments({ headers, taskActivity, linkToActivity, student }: {
  headers: HeadersInit; taskActivity?: string; linkToActivity?: boolean; student?: boolean;
}) {
  const response = await fetch(backendUrl('system/my-assignments'), {
    headers, cache: 'no-store', signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (response?.status === 401) redirect('/login');
  if (!response?.ok) return <div className="surface workspace-empty"><p role="alert">Không thể tải dữ liệu phân công. Vui lòng thử lại.</p></div>;
  const activities = await response.json() as AssignedActivity[];
  return <OfficerTaskCards key={taskActivity} linkToActivity={linkToActivity} student={student}
    activities={taskActivity ? activities.filter(({ id }) => String(id) === taskActivity) : activities} />;
}

const reviewTabs = { publication: 'Duyệt công bố', completion: 'Duyệt hoàn thành', history: 'Lịch sử xét duyệt' };

async function ActivityList({ query, headers }: {
  query: Record<string, string | string[] | undefined>; headers: HeadersInit;
}) {
  const url = backendUrl('system/officer/activities');
  if (query.activity !== undefined) {
    if (typeof query.activity !== 'string' || !/^[1-9]\d*$/.test(query.activity) || Number(query.activity) > 4294967295) notFound();
    url.searchParams.set('activity', query.activity);
  }
  const response = await fetch(url, {
    headers, cache: 'no-store', signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (response?.status === 401) redirect('/login');
  if (!response?.ok) return <div className="surface workspace-empty"><p role="alert">Không thể tải danh sách hoạt động.</p></div>;
  const { items } = await response.json() as { items: (ListedActivity & Pick<SystemActivity, 'assignments'>)[] };
  const selected = items.find(({ id }) => String(id) === query.activity);
  if (query.activity !== undefined && !selected) {
    if (query.from === 'home') return <PublicActivityDetail id={Number(query.activity)} />;
    notFound();
  }
  const search = typeof query.search === 'string' ? query.search.trim() : '';
  const statuses = [...new Set(items.map(({ status }) => status))];
  const status = typeof query.status === 'string' && statuses.includes(query.status) ? query.status : '';
  if (selected) return <>
    <div className="activity-detail-grid">
      <ActivitySummary activity={selected}
        title={query.from === 'tasks' ? titleWithDates(selected.name, selected.startAt, selected.endAt) : selected.name}
        status={<ActivityStatusLabel status={selected.status} />}
        start={displayDate(selected.startAt)} end={displayDate(selected.endAt)} seats={remainingSeats(selected)} />
      <ActivityAssignments activity={selected} canCompleteOwn={!['draft', 'cancelled', 'issues'].includes(selected.status)} />
    </div>
  </>;
  return <OfficerActivityList items={items} initialSearch={search} initialStatus={status} />;
}

export function OfficerWorkspace({ user, query, headers }: {
  user: WorkspaceData['user'];
  query: Record<string, string | string[] | undefined>;
  headers: HeadersInit;
}) {
  const canReview = isReviewOfficer(user);
  const hasLeadershipPosition = ['truong_khoa', 'pho_khoa', 'truong_phong', 'pho_phong'].includes(user.type ?? '');
  const canReadHistory = canReview || canAccessDepartmentReviewHistory(user);
  const reviewId = query.review === undefined ? null : Number(query.review);
  if (reviewId !== null && (typeof query.review !== 'string' || !/^[1-9]\d*$/.test(query.review) || reviewId > 4294967295)) notFound();
  const reviews = query.section === 'reviews' || query.view === 'reviews' || reviewId !== null;
  const tasks = !reviews && (query.section === 'tasks' || query.view === 'tasks');
  const reviewTab = query.tab === 'history' || (reviewId !== null && !canReview) ? 'history'
    : reviewId === null && query.tab === 'completion' ? 'completion' : 'publication';
  const canOpenReview = reviewId !== null ? canReadHistory : reviewTab === 'history' ? canReadHistory : canReview;
  const taskActivity = typeof query.taskActivity === 'string' ? query.taskActivity : undefined;
  const showReviewDetail = reviewId !== null && canOpenReview;
  const workspaceNavigation = <>
    {!showReviewDetail && <PageHeader cover={tasks}><h1>{tasks ? 'Nhiệm vụ hoạt động' : reviews ? 'Xét duyệt hoạt động' : query.activity !== undefined ? 'Chi tiết hoạt động' : 'Danh sách hoạt động'}</h1></PageHeader>}
    {reviews && canReadHistory && <nav className="workspace-tabs officer-subtabs" aria-label="Các mục xét duyệt">
      {Object.entries(reviewTabs).filter(([tab]) => canReview || tab === 'history').map(([tab, label]) => <Link key={tab} className="button button-outline" prefetch={false}
        href={`${officerReviewsUrl}&tab=${tab}`} aria-current={tab === reviewTab ? 'page' : undefined}>{label}</Link>)}
    </nav>}
  </>;
  return <div className="container system-workspace">
    {!showReviewDetail && workspaceNavigation}
    {!reviews ? tasks ? <PersonalAssignments headers={headers} taskActivity={taskActivity} linkToActivity /> : <ActivityList query={query} headers={headers} />
      : reviewId === null && !hasLeadershipPosition ? <div className="surface workspace-empty">
        <p role="status">Tài khoản của bạn không có thẩm quyền.</p>
      </div>
      : reviewId === null && reviewTab === 'completion' ? <div className="surface workspace-empty">
        <p role="status">Chức năng duyệt hoàn thành hoạt động hiện đang tạm dừng và chưa hỗ trợ xử lý hồ sơ.</p>
      </div> : canOpenReview ? <ActivityReviews key={reviewId ?? reviewTab} embedded officer historyOnly={!canReview}
        tab={reviewTab} reviewId={reviewId} activities={null} workspaceNavigation={showReviewDetail ? workspaceNavigation : undefined} />
      : <div className="surface workspace-empty"><p role="status">{reviewTab === 'history'
        ? 'Tài khoản của bạn không có quyền xem lịch sử xét duyệt.'
        : 'Tài khoản của bạn không có thẩm quyền xét duyệt công bố.'}</p></div>}
  </div>;
}
