import { StudentSummary, ExpandableList, StatusBar, type StatusSegments } from './student-summary';
import styles from './workspace.module.css';
import { ActivityDisclosure } from './activity-row';
import Link from 'next/link';
import { backendUrl } from '@/lib/backend';
import { activitiesUrl, displayDate } from '@/lib/officer-activities';
import { activityStatusLabel, canAccessDepartmentReviewHistory, formatActivityDay, participationResults, isOfficerRole, isReviewOfficer, officerReviewsUrl, officerWorkspaceUrl, type SystemActivity, type WorkspaceData } from '@/lib/workspace';
import { ScheduleDate } from './schedule-date';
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

function StudentOverview({ data }: { data: WorkspaceData }) {
  const { earnedPoints } = participationResults(data);
  const approved = data.evidence.filter(item => item.status === 'approved');
  const labels: Record<string, string> = {
    registered: 'Đã đăng ký', completed: 'Hoàn thành', missed: 'Không tham gia',
  };
  const now = Date.parse(data.serverTime);
  const internal = data.activities
    .filter(activity => activity.registrationStatus || activity.tasks.some(task => task.status === 'completed'))
    .filter(activity => activity.registrationStatus === 'completed' || activity.registrationStatus === 'missed' ||
      (activity.startAt && Date.parse(activity.startAt) <= now));
  const history = [
    ...internal.map(activity => ({
      key: `activity-${activity.id}`, name: activity.name, startAt: activity.startAt,
      badge: activity.tasks.some(task => task.status === 'completed') ? 'Ban tổ chức' : 'Tình nguyện viên',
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
  return <>
    <OverviewHeader user={data.user} />
    <StudentSummary activities={data.activities.filter(a => a.registrationStatus || a.tasks.length)}
      evidence={data.evidence} earnedPoints={earnedPoints} now={now} student={data.user.type === 'student'} />
    <section className={styles.history}>
      <header><h2>Lịch sử hoạt động</h2><span>{history.length} hoạt động</span></header>
      {history.length ? <ExpandableList limit={5}>{history.map(activity => <li key={activity.key}>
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
      </li>)}</ExpandableList> : <p className="overview-empty">Chưa có hoạt động trong lịch sử.</p>}
    </section>
  </>;
}

const reviewUrl = '/system?view=activities&group=review';

function StaffProgress({ title, href, count, segments, suffix = 'đã xử lý' }: {
  title: string; href?: string; count: number; segments: StatusSegments; suffix?: string;
}) {
  const total = segments.reduce((sum, [, value]) => sum + value, 0);
  return <div><dt>{href ? <Link href={href}>{title}</Link> : title}</dt>
    <dd>{count} <small>/ {total} {suffix}</small>
      <StatusBar label={title} segments={segments} />
    </dd>
  </div>;
}

function sessionWarning(sessions: SystemActivity['sessions']) {
  const checkIn = sessions.some(s => s.type === 'check_in');
  const checkOut = sessions.some(s => s.type === 'check_out');
  if (!checkIn && !checkOut) return 'Chưa cài đặt phiên điểm danh';
  if (!checkIn) return 'Chưa cài đặt Check-in';
  if (!checkOut) return 'Chưa cài đặt Check-out';
  return null;
}

async function StaffOverview({ data, headers }: { data: WorkspaceData; headers: HeadersInit }) {
  const evidence = await fetch(backendUrl('evidence'), { headers, cache: 'no-store', signal: AbortSignal.timeout(10000) })
    .then(async response => response.ok ? await response.json() as WorkspaceData['evidence'] : null).catch(() => null);
  const evidencePending = evidence?.filter(item => item.status === 'pending').length ?? 0;
  const now = Date.parse(data.serverTime);
  const own = data.activities.filter(a => a.ownerId === data.user.id && a.status !== 'cancelled');
  const reviews = own.filter(a => ['approved', 'pending', 'rejected'].includes(a.reviewStatus ?? ''));
  const pending = reviews.filter(a => a.reviewStatus === 'pending');
  const ready = own.filter(a => a.status === 'draft' && a.reviewStatus === 'approved' && a.startAt && Date.parse(a.startAt) > now);
  const tasks = own.filter(a => !['draft', 'pending_approve', 'issues'].includes(a.status))
    .flatMap(a => a.assignments?.filter(t => t.mine === false && t.status) ?? []);
  const completed = tasks.filter(t => t.status === 'completed').length;
  const awaiting = tasks.filter(t => t.status === 'pending_review').length;
  const overdue = tasks.filter(t => t.status !== 'completed' && t.status !== 'pending_review' && now > Date.parse(t.deadlineAt ?? '')).length;
  const activityCount = (status: string) => data.activities.filter(a => a.status === status).length;
  const finished = activityCount('completed');
  const files = own.filter(a => a.status === 'completed');
  const waitingForPoints = own.filter(a => a.status === 'pending_completed');
  const schedule = own.filter((a): a is SystemActivity & { startAt: string } => !!a.startAt &&
    (a.status === 'progress' || (['published', 'pending'].includes(a.status) && Date.parse(a.startAt) > now)))
    .sort((a,b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  const inProgress = schedule.filter(a => a.status === 'progress').length;
  const actions = [
    { icon: 'check', title: 'Xác nhận hoàn thành hoạt động', detail: `${waitingForPoints.length} hoạt động chờ xác nhận`,
      href: waitingForPoints.length === 1 ? `/system?view=activities&group=upcoming&activity=${waitingForPoints[0].id}` : '/system?view=activities&group=upcoming', count: waitingForPoints.length },
    { icon: 'calendar', title: 'Công bố hoạt động', detail: `${ready.length} hồ sơ đã được duyệt`, href: reviewUrl, count: ready.length },
    { icon: 'document', title: 'Duyệt nhiệm vụ', detail: `${awaiting} nhiệm vụ chờ xác nhận`, href: '/system?view=tasks', count: awaiting },
    { icon: 'upload', title: 'Duyệt minh chứng', detail: `${evidencePending} hồ sơ bên ngoài chờ duyệt`, href: '/system?view=evidenceReview', count: evidencePending },
  ] as const;
  const work = actions.filter(action => action.count > 0);
  return <>
    <OverviewHeader user={data.user} />
    <div className={styles.staffSummary}>
      <dl className={styles.metrics} aria-label="Tiến độ quản lý">
        <StaffProgress title="Xét duyệt hoạt động" href={reviewUrl} count={reviews.length - pending.length} segments={[
          ['Đã duyệt', reviews.filter(a => a.reviewStatus === 'approved').length, 'green'],
          ['Chờ xét duyệt', pending.length, 'yellow'],
          ['Từ chối', reviews.filter(a => a.reviewStatus === 'rejected').length, 'red'],
        ]} />
        <StaffProgress title="Tiến độ nhiệm vụ" href="/system?view=tasks" count={completed} segments={[
          ['Hoàn thành', completed, 'green'],
          ['Chưa hoàn thành', tasks.length - completed - awaiting - overdue, 'blue'],
          ['Chờ xác nhận', awaiting, 'yellow'],
          ['Quá hạn', overdue, 'red'],
        ]} />
        {evidence ? <StaffProgress title="Minh chứng bên ngoài" href="/system?view=evidenceReview" count={evidence.length - evidencePending}
          segments={[
            ['Đã duyệt', evidence.filter(e => e.status === 'approved').length, 'green'],
            ['Chờ duyệt', evidencePending, 'yellow'],
            ['Từ chối', evidence.filter(e => e.status === 'rejected').length, 'red'],
          ]} />
          : <div><dt><Link href="/system?view=evidenceReview">Minh chứng bên ngoài</Link></dt><dd><small role="alert">Không thể tải hồ sơ minh chứng.</small></dd></div>}
        <StaffProgress title="Tiến độ hoạt động" count={finished} suffix="hoàn thành" segments={[
          ['Hoàn thành', finished, 'green'],
          ['Mở đăng ký', activityCount('published'), 'blue'],
          ['Ngừng đăng ký', activityCount('pending'), 'purple'],
          ['Đang diễn ra', activityCount('progress'), 'teal'],
          ['Chờ chốt kết quả', activityCount('pending_completed'), 'yellow'],
        ]} />
      </dl>
      <div className={styles.panels}>
        <section className={styles.reminders}>
          <header><h2>Việc cần xử lý</h2>{evidence && <small>{work.reduce((sum, item) => sum + item.count, 0)} việc</small>}</header>
          {work.length ? <ul>{work.map(item => <li key={item.href} data-icon={item.icon}>
            <Icon name={item.icon} /><div><b>{item.title}</b><small>{item.detail}</small></div>
            <Link href={item.href} aria-label={item.title}><Icon name="arrowRight" /></Link>
          </li>)}</ul> : <div className={styles.allClear}>{evidence ? <><Icon name="check" /><b>Không có việc cần xử lý.</b></> : 'Chưa tải đủ dữ liệu.'}</div>}
        </section>
        <section className={`${styles.reminders} ${styles.schedule}`}>
          <header><h2>Lịch điều hành</h2><small>{schedule.length - inProgress} công bố · {inProgress} diễn ra</small></header>
          {schedule.length ? <ExpandableList limit={3}>{schedule.map(a => {
            const running = a.status === 'progress';
            const warning = sessionWarning(a.sessions);
            return <li key={a.id} data-icon={running ? 'location' : 'calendar'}>
              <ScheduleDate value={a.startAt} />
              <div><b>{a.name}</b>
                <small><span>{activityStatusLabel(a.status)}</span>
                  {warning ? <span className={styles.sessionWarning}>{warning}</span> :
                    <span className={styles.sessionReady}><span aria-hidden="true">•</span> Đã cài đặt phiên điểm danh</span>}
                </small>
              </div>
              <Link href={running ? `/system?view=attendance&activity=${a.id}` : `/system?view=activities&activity=${a.id}&group=upcoming`}
                aria-label={`Mở ${a.name}`}><Icon name="arrowRight" /></Link>
            </li>;
          })}</ExpandableList> : <div className={styles.allClear}><Icon name="calendar" />Chưa có lịch điều hành.</div>}
        </section>
      </div>
      <section className={styles.history}>
        <header><h2>Hồ sơ hoạt động</h2><span>{files.length} hồ sơ</span></header>
        {files.length ? <ExpandableList limit={5}>{files.map(a => <li key={a.id}>
          <div className={styles.historyMeta}>{a.startAt && <time dateTime={a.startAt}>{formatActivityDay(a.startAt)}</time>}
            <span>{a.external ? 'Bên ngoài' : 'Nhà trường'}</span></div>
          <Link href={`/system?view=activities&group=completed&activity=${a.id}`}>{a.name}</Link>
          {a.location && <p><Icon name="location" />{a.location}</p>}
          <p data-status="completed"><Icon name="check" />Hoàn thành</p>
        </li>)}</ExpandableList> : <p className="overview-empty">Chưa có hoạt động hoàn thành.</p>}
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
    {data.user.role === 'admin' ? <AdminOverview data={data} /> : data.user.role === 'staff' ? <StaffOverview headers={headers} data={data} /> :
      isOfficerRole(data.user.role) ? <OfficerOverview user={data.user} headers={headers} /> : <StudentOverview data={data} />}
  </div>;
}
