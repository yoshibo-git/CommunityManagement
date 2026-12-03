import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { backendUrl } from '@/lib/backend';
import {
  activityStatusLabel, canAccessDepartmentReviewHistory, isReviewOfficer, officerReviewsUrl,
  officerWorkspaceUrl, type SystemActivity, type WorkspaceData,
} from '@/lib/workspace';
import { ActivityReviews } from './activity-reviews';

type Assignment = SystemActivity['tasks'][number] & { description: string | null; type: string | null };
type AssignedActivity = Pick<SystemActivity, 'id' | 'name' | 'status' | 'startAt' | 'endAt' | 'location'> & { tasks: Assignment[] };
const taskLabels: Record<string, string> = {
  assigned: 'Được giao', in_progress: 'Đang thực hiện', pending_review: 'Chờ đánh giá', completed: 'Đã hoàn thành',
};
const roleLabels: Record<string, string> = { leader: 'Trưởng BTC', member: 'Thành viên BTC' };
const date = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });

function Schedule({ startAt, endAt }: Pick<Assignment, 'startAt' | 'endAt'>) {
  return <>{startAt && <p>Bắt đầu · <time dateTime={startAt}>{date.format(new Date(startAt))}</time></p>}
    {endAt && <p>Kết thúc · <time dateTime={endAt}>{date.format(new Date(endAt))}</time></p>}</>;
}

async function Assignments({ headers, history }: { headers: HeadersInit; history: boolean }) {
  const response = await fetch(backendUrl('system/officer/assignments'), {
    headers, cache: 'no-store', signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (response?.status === 401) redirect('/login');
  if (!response?.ok) return <div className="surface workspace-empty"><p role="alert">Không thể tải dữ liệu phân công. Vui lòng thử lại.</p></div>;
  const activities = await response.json() as AssignedActivity[];
  if (!activities.length) return <div className="surface workspace-empty"><p role="status">
    {history ? 'Chưa có hoạt động được phân công.' : 'Chưa có nhiệm vụ được giao.'}
  </p></div>;

  return history ? activities.map((activity) => <article key={activity.id} className="surface task-card">
    <div className="activity-card-top"><h2>{activity.name}</h2>
      <span className="status-label" data-status={activity.status}>{activityStatusLabel(activity.status)}</span></div>
    <Schedule startAt={activity.startAt} endAt={activity.endAt} />
    {activity.location && <p>{activity.location}</p>}
    <ul>{activity.tasks.map((task) => <li key={task.id}>
      {task.name} · {roleLabels[task.type ?? ''] ?? 'Được phân công'} · {taskLabels[task.status] ?? 'Chưa xác định'}
    </li>)}</ul>
  </article>) : activities.flatMap((activity) => activity.tasks.map((task) => <article key={task.id} className="surface task-card">
    <div className="activity-card-top"><h2>{task.name}</h2>
      <span className="status-label" data-status={task.status}>{taskLabels[task.status] ?? 'Chưa xác định'}</span></div>
    <p>{activity.name} · {roleLabels[task.type ?? ''] ?? 'Được phân công'}</p>
    {task.description && <p>{task.description}</p>}
    <Schedule startAt={task.startAt} endAt={task.endAt} />
  </article>));
}

const tasksUrl = `${officerWorkspaceUrl}&section=tasks`;
const taskTabs = { mine: 'Nhiệm vụ của tôi', 'activity-history': 'Lịch sử hoạt động' };
const reviewTabs = { publication: 'Duyệt công bố', completion: 'Duyệt hoàn thành', history: 'Lịch sử xét duyệt' };

export function OfficerWorkspace({ user, query, headers }: {
  user: WorkspaceData['user'];
  query: Record<string, string | string[] | undefined>;
  headers: HeadersInit;
}) {
  const canReview = isReviewOfficer(user);
  const canReadHistory = canReview || canAccessDepartmentReviewHistory(user);
  const reviewId = query.review === undefined ? null : Number(query.review);
  if (reviewId !== null && (typeof query.review !== 'string' || !/^[1-9]\d*$/.test(query.review) || reviewId > 4294967295)) notFound();
  const reviews = query.section === 'reviews' || query.view === 'reviews' || reviewId !== null;
  const reviewTab = query.tab === 'history' || (reviewId !== null && !canReview) ? 'history'
    : reviewId === null && query.tab === 'completion' ? 'completion' : 'publication';
  const taskTab = query.tab === 'activity-history' ? 'activity-history' : 'mine';
  const canOpenReview = reviewId !== null ? canReadHistory : reviewTab === 'history' ? canReadHistory : canReview;
  return <div className="container system-workspace">
    <div className="workspace-heading"><h1>Hoạt động</h1></div>
    <nav className="workspace-tabs" aria-label="Các mục hoạt động của cán bộ">
      <Link className="button button-outline" prefetch={false} href={`${tasksUrl}&tab=mine`} aria-current={!reviews ? 'page' : undefined}>Nhiệm vụ</Link>
      <Link className="button button-outline" prefetch={false} href={`${officerReviewsUrl}&tab=publication`} aria-current={reviews ? 'page' : undefined}>Xét duyệt</Link>
    </nav>
    <nav className="workspace-tabs" aria-label={reviews ? 'Các mục xét duyệt' : 'Các mục nhiệm vụ'}>
      {Object.entries(reviews ? reviewTabs : taskTabs).map(([tab, label]) => <Link key={tab} className="button button-outline" prefetch={false}
        href={`${reviews ? officerReviewsUrl : tasksUrl}&tab=${tab}`} aria-current={tab === (reviews ? reviewTab : taskTab) ? 'page' : undefined}>{label}</Link>)}
    </nav>
    {!reviews ? <Assignments headers={headers} history={taskTab === 'activity-history'} />
      : reviewId === null && reviewTab === 'completion' ? <div className="surface workspace-empty">
        <p role="status">Chức năng duyệt hoàn thành hoạt động hiện đang tạm dừng và chưa hỗ trợ xử lý hồ sơ.</p>
      </div> : canOpenReview ? <ActivityReviews key={reviewId ?? reviewTab} embedded officer historyOnly={!canReview}
        tab={reviewTab} reviewId={reviewId} activities={null} />
      : <div className="surface workspace-empty"><p role="status">{reviewTab === 'history'
        ? 'Tài khoản của bạn không có quyền xem lịch sử xét duyệt.'
        : 'Tài khoản của bạn không có thẩm quyền xét duyệt công bố.'}</p></div>}
  </div>;
}
