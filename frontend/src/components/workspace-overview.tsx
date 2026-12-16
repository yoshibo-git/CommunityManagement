import { ScheduleDate } from './schedule-date';
import styles from './workspace.module.css';
import { ActivityDisclosure } from './activity-row';
import Link from 'next/link';
import { backendUrl } from '@/lib/backend';
import { activitiesUrl, displayDate } from '@/lib/officer-activities';
import { canAccessDepartmentReviewHistory, formatActivityDay, participationResults, isOfficerRole, isReviewOfficer, officerReviewsUrl, officerWorkspaceUrl, type SystemActivity, type WorkspaceData } from '@/lib/workspace';
import { ActivityStatusLabel } from './activity-status-label';
import { Icon } from './icon';
import type { AssignedActivity } from './officer-task-cards';

function OverviewHeader({ user, action }: {
  user: WorkspaceData['user']; action?: { href: string; label: string };
}) {
  const department = user.departmentName?.trim();
  const faculty = user.faculty?.trim();
  const unit = user.departmentId === 'CTSV' || department === 'CTSV'
    ? 'Phòng Công tác sinh viên'
    : department ? `Phòng ${department.replace(/^phòng\s+/iu, '')}`
    : faculty ? `Khoa ${faculty.replace(/^khoa\s+/iu, '')}` : '';
  return <header className={styles.welcome}>
    <div>
      <h1>Xin chào, {user.name}</h1>
      <div className={styles.identity}>{user.username && `Mã số ${user.username}`}{unit && user.username && <span aria-hidden="true">•</span>}{unit}</div>
    </div>
    {action && <Link href={action.href} className="button button-primary">{action.label}<Icon name="arrowRight" /></Link>}
  </header>;
}

function ActivityQueue({ title, activities, href, empty, dated = false }: {
  title: string; activities: SystemActivity[]; href: string; empty: string; dated?: boolean;
}) {
  return <section className="overview-panel surface">
    <div className="overview-panel-heading"><h2><Icon name={dated ? "calendar" : "document"} />{title}</h2><Link href={href}>Xem tất cả</Link></div>
    {activities.length ? <ul className="overview-rows">{activities.slice(0, 5).map((activity) => <li key={activity.id}>
      {dated && activity.startAt && <ScheduleDate value={activity.startAt} />}
      <div><Link className="activity-title" href={`/system?view=activities&activity=${activity.id}`}>{activity.name}</Link>
        {dated && activity.startAt && <p>{new Date(activity.startAt).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' })}{activity.location && ` · ${activity.location}`}</p>}
      </div><ActivityStatusLabel status={activity.status} reviewStatus={activity.reviewStatus} />
    </li>)}</ul> : <p className="overview-empty">{empty}</p>}
  </section>;
}

function StudentOverview({ data }: { data: WorkspaceData }) {
  const { registrations, earnedPoints } = participationResults(data);
  const assignedTasks = data.activities.reduce((sum, activity) => sum + activity.tasks.length, 0);
  const approved = data.evidence.filter(item => item.status === 'approved');
  const attended = registrations.filter(activity => activity.registrationStatus === 'completed').length + approved.length;
  const labels: Record<string, string> = {
    registered: 'Đã đăng ký', completed: 'Hoàn thành', missed: 'Không tham gia',
  };
  const now = Date.parse(data.serverTime);
  const internal = data.activities
    .filter(activity => activity.registrationStatus || activity.tasks.length)
    .filter(activity => activity.registrationStatus === 'completed' || activity.registrationStatus === 'missed' ||
      (activity.startAt && Date.parse(activity.startAt) <= now));
  const history = [
    ...internal.map(activity => ({
      key: `activity-${activity.id}`, name: activity.name, startAt: activity.startAt,
      badge: activity.tasks.length ? 'Ban tổ chức' : 'Tình nguyện viên',
      href: `/system?view=activities&activity=${activity.id}`,
      registrationStatus: activity.registrationStatus, awardedPoints: activity.awardedPoints,
    })),
    ...approved.map(item => ({
      key: `evidence-${item.id}`, name: item.name, startAt: item.date ? `${item.date}T00:00:00+07:00` : null,
      badge: 'Bên ngoài', href: '/system?view=evidence',
      registrationStatus: 'completed', awardedPoints: item.points,
    })),
  ]
    .sort((a, b) => (b.startAt ? Date.parse(b.startAt) : 0) - (a.startAt ? Date.parse(a.startAt) : 0));
  const pointGoal = 60;
  return <>
    <OverviewHeader user={data.user} />
    <dl className={styles.metrics}>
      <div><dt>Tổng số nhiệm vụ phân công</dt><dd>{assignedTasks} <small>được giao</small></dd></div>
      <div><dt>Tổng số hoạt động tham gia</dt><dd>{attended} <small>đã hoàn thành</small></dd></div>
      <div>
        <dt>Tổng số điểm tích luỹ</dt>
        <dd>{earnedPoints} <small>/ {pointGoal} điểm hoạt động</small>
          <progress aria-label="Tiến độ tích luỹ điểm hoạt động" max={pointGoal} value={Math.min(earnedPoints, pointGoal)} />
        </dd>
      </div>
    </dl>
    <section className={styles.history}>
      <header><h2>Lịch sử hoạt động</h2><span>{history.length} hoạt động</span></header>
      {history.length ? <ul>{history.map(activity => <li key={activity.key}>
        <div className={styles.historyMeta}>
          {activity.startAt && <time dateTime={activity.startAt}>{formatActivityDay(activity.startAt)}</time>}
          <span>{activity.badge}</span>
        </div>
        <Link prefetch={false} href={activity.href}>{activity.name}</Link>
        <p>
          <span>Ghi nhận: <strong>+{activity.awardedPoints} điểm</strong></span>
          {activity.registrationStatus && <>
            <span aria-hidden="true">•</span>
            <span data-status={activity.registrationStatus}>{labels[activity.registrationStatus] ?? 'Chưa xác định'}</span>
          </>}
        </p>
      </li>)}</ul> : <p className="overview-empty">Chưa có hoạt động trong lịch sử.</p>}
    </section>
  </>;
}

function StaffOverview({ data }: { data: WorkspaceData }) {
  const own = data.activities.filter((activity) => activity.ownerId === data.user.id);
  const pending = own.filter((activity) => activity.reviewStatus === 'pending');
  const drafts = own.filter((activity) => activity.status === 'draft' && activity.reviewStatus !== 'pending');
  const approved = own.filter(activity => activity.status === 'draft' && activity.reviewStatus === 'approved');
  const running = own.filter((activity) => ['progress', 'pending_issues', 'pending_completed'].includes(activity.status));
  return <>
    <OverviewHeader user={data.user}
      action={{ href: '/system?view=activities&editor=new', label: 'Tạo hoạt động' }} />
    <section className="overview-metrics" aria-label="Hoạt động của tôi">
      <Link href="/system?view=activities&group=review"><Icon name="shield" /><span>Chờ xét duyệt</span><strong>{pending.length}</strong></Link>
      <Link href="/system?view=activities&group=review"><Icon name="document" /><span>Hồ sơ nháp của tôi</span><strong>{drafts.length}</strong></Link>
      <Link href="/system?view=attendance"><Icon name="calendar" /><span>Đang điều hành</span><strong>{running.length}</strong></Link>
    </section>
    <div className="overview-grid staff-overview">
      {approved.length > 0 && <ActivityQueue title="Đã duyệt, chưa công bố" activities={approved} href="/system?view=activities&group=review" empty="" dated />}
      <ActivityQueue title="Hồ sơ đang chờ" activities={pending} href="/system?view=activities&group=review" empty="Chưa có hồ sơ đang chờ xét duyệt." />
      <ActivityQueue title="Hoạt động đang điều hành" activities={running} href="/system?view=attendance" empty="Chưa có hoạt động đang điều hành." dated />
      <section className="overview-panel surface">
        <h2>Tiếp nhận và xử lý</h2>
        <div className="overview-shortcuts">
          <Link href="/system?view=proposals"><Icon name="document" /><span>Đề xuất bên ngoài</span><Icon name="arrowRight" /></Link>
          <Link href="/system?view=tasks"><Icon name="check" /><span>Duyệt nhiệm vụ</span><Icon name="arrowRight" /></Link>
          <Link href="/system?view=published"><Icon name="chart" /><span>Lịch sử hoạt động</span><Icon name="arrowRight" /></Link>
        </div>
      </section>
    </div>
  </>;
}

async function OfficerOverview({ user, headers }: { user: WorkspaceData['user']; headers: HeadersInit }) {
  const response = await fetch(backendUrl('system/my-assignments'), {
    headers, cache: 'no-store', signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  const activities = response?.ok ? await response.json() as AssignedActivity[] : [];
  const tasks = activities.flatMap((activity) => activity.tasks.filter((task) => task.status !== 'completed')
    .map((task) => ({ ...task, activity })))
    .sort((a, b) => (Date.parse(a.deadlineAt ?? '') || Infinity) - (Date.parse(b.deadlineAt ?? '') || Infinity));
  const faculty = user.role === 'can_bo_khoa';
  const tasksHref = `${officerWorkspaceUrl}&section=tasks&tab=mine`;
  const canReview = isReviewOfficer(user);
  return <>
    <OverviewHeader user={user}
      action={{ href: tasksHref, label: 'Mở nhiệm vụ' }} />
    <div className={`overview-grid officer-overview ${faculty ? 'faculty-overview' : ''}`}>
      <section className="overview-panel surface overview-task-queue">
        <div className="overview-panel-heading"><h2>Nhiệm vụ cần theo dõi</h2><Link href={tasksHref}>Xem tất cả</Link></div>
        {!response?.ok ? <p className="overview-empty" role="alert">Không thể tải nhiệm vụ. Vui lòng thử lại.</p>
          : tasks.length ? <ul className="overview-rows">{tasks.slice(0, 5).map((task) => <li key={task.id}>
            <div><Link href={`${tasksHref}&taskActivity=${task.activity.id}`}>{task.name}</Link><p>{task.activity.name}</p></div>
            {task.deadlineAt && <time dateTime={task.deadlineAt}>{displayDate(task.deadlineAt)}</time>}
          </li>)}</ul> : <p className="overview-empty">Chưa có nhiệm vụ đang xử lý.</p>}
      </section>
      <section className="overview-panel surface">
        <h2>{faculty ? 'Công việc của khoa' : 'Xử lý nghiệp vụ'}</h2>
        <div className="overview-shortcuts">
          {canReview && <Link href={officerReviewsUrl}><Icon name="shield" /><span>Hồ sơ chờ xét duyệt</span><Icon name="arrowRight" /></Link>}
          {(canReview || (canAccessDepartmentReviewHistory(user) && ['truong_phong', 'pho_phong'].includes(user.type ?? ''))) &&
            <Link href={`${officerReviewsUrl}&tab=history`}><Icon name="document" /><span>Lịch sử xét duyệt</span><Icon name="arrowRight" /></Link>}
          <Link href={activitiesUrl}><Icon name="calendar" /><span>Danh sách hoạt động</span><Icon name="arrowRight" /></Link>
        </div>
      </section>
    </div>
  </>;
}

function AdminOverview({ data }: { data: WorkspaceData }) {
  return <>
    <OverviewHeader user={data.user}
      action={{ href: '/system?view=accounts&action=create', label: 'Tạo tài khoản' }} />
    <div className="overview-grid admin-overview">
      <section className="overview-panel surface admin-destinations"><h2>Danh mục quản trị</h2>
        <div className="overview-shortcuts">
          <Link href="/system?view=accounts"><Icon name="people" /><span>Tra cứu và quản lý tài khoản</span><Icon name="arrowRight" /></Link>
          <Link href="/system?view=accounts&category=faculties"><Icon name="shield" /><span>Khoa và phòng ban</span><Icon name="arrowRight" /></Link>
        </div>
      </section>
      <section className="overview-panel surface">
        <div className="overview-panel-heading"><h2>Điểm hoạt động</h2><Link href="/system?view=accounts&category=points">Tra cứu</Link></div>
        {data.activities.length ? <ul className="overview-rows">{data.activities.slice(0, 5).map((activity) => <li key={activity.id}><ActivityDisclosure activity={activity} /><strong>{activity.points} điểm</strong></li>)}</ul>
          : <p className="overview-empty">Chưa có hoạt động để tra cứu điểm.</p>}
      </section>
    </div>
  </>;
}

export function WorkspaceOverview({ data, headers }: { data: WorkspaceData; headers: HeadersInit }) {
  return <div className="container system-workspace workspace-overview">
    {data.user.role === 'admin' ? <AdminOverview data={data} /> : data.user.role === 'staff' ? <StaffOverview data={data} /> :
      isOfficerRole(data.user.role) ? <OfficerOverview user={data.user} headers={headers} /> : <StudentOverview data={data} />}
  </div>;
}
