import { EventRing } from './event-ring';
import { StudentSummary, ExpandableList, StatusBar, type StatusSegments } from './student-summary';
import styles from './workspace.module.css';
import Link from 'next/link';
import { backendUrl } from '@/lib/backend';
import { displayDate } from '@/lib/officer-activities';
import { activityStatusLabel, canAccessDepartmentReviewHistory, formatActivityDay, participationResults, isOfficerRole, isReviewOfficer, officerReviewsUrl, officerWorkspaceUrl, type SystemActivity, type WorkspaceData } from '@/lib/workspace';
import { ScheduleDate } from './schedule-date';
import { Icon } from './icon';
import type { AssignedActivity } from './officer-task-cards';

function OverviewHeader({ user }: { user: WorkspaceData['user'] }) {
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

type ActivityFile = Pick<SystemActivity, 'id' | 'name' | 'startAt' | 'location' | 'external'> & { href: string };

function ActivityFiles({ files, failed = false }: { files: ActivityFile[]; failed?: boolean }) {
  return <section className={styles.history}>
    <header><h2>Hồ sơ hoạt động</h2>{!failed && <span>{files.length} hồ sơ</span>}</header>
    {failed && <p role="alert">Không thể tải đủ hồ sơ hoạt động.</p>}
    {files.length ? <ExpandableList limit={5}>{files.map(a => <li key={a.id}>
      <div className={styles.historyMeta}>{a.startAt && <time dateTime={a.startAt}>{formatActivityDay(a.startAt)}</time>}
        <span>{a.external ? 'Bên ngoài' : 'Nhà trường'}</span></div>
      <Link href={a.href}>{a.name}</Link>
      {a.location && <p><Icon name="location" />{a.location}</p>}
      <p data-status="completed"><Icon name="check" />Hoàn thành</p>
    </li>)}</ExpandableList> : !failed && <p className="overview-empty">Chưa có hoạt động hoàn thành.</p>}
  </section>;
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
    { icon: 'calendar', title: 'Công bố hoạt động', detail: `${ready.length} hồ sơ đã được duyệt`,
      href: ready.length === 1 ? `/system?view=activities&activity=${ready[0].id}` : '/system?view=activities', count: ready.length },
    { icon: 'document', title: 'Duyệt nhiệm vụ', detail: `${awaiting} nhiệm vụ chờ xác nhận`, href: '/system?view=tasks', count: awaiting },
    { icon: 'upload', title: 'Duyệt kê khai', detail: `${evidencePending} hồ sơ bên ngoài chờ duyệt`, href: '/system?view=evidenceReview', count: evidencePending },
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
        {evidence ? <StaffProgress title="Kê khai hoạt động bên ngoài" href="/system?view=evidenceReview" count={evidence.length - evidencePending}
          segments={[
            ['Đã duyệt', evidence.filter(e => e.status === 'approved').length, 'green'],
            ['Chờ duyệt', evidencePending, 'yellow'],
            ['Từ chối', evidence.filter(e => e.status === 'rejected').length, 'red'],
          ]} />
          : <div><dt><Link href="/system?view=evidenceReview">Kê khai hoạt động bên ngoài</Link></dt><dd><small role="alert">Không thể tải hồ sơ minh chứng.</small></dd></div>}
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
          <header><h2>Cần xử lý</h2>{evidence && <small>{work.reduce((sum, item) => sum + item.count, 0)} việc</small>}</header>
          {work.length ? <ul>{work.map(item => <li key={item.href} data-icon={item.icon}>
            <Icon name={item.icon} /><div><b>{item.title}</b><small>{item.detail}</small></div>
            <Link href={item.href} aria-label={item.title}><Icon name="arrowRight" /></Link>
          </li>)}</ul> : <div className={styles.allClear}>{evidence ? <><Icon name="check" /><b>Không có công việc cần xử lý.</b></> : 'Chưa tải đủ dữ liệu.'}</div>}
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
      <ActivityFiles files={files.map(a => ({ ...a, href: `/system?view=activities&group=completed&activity=${a.id}` }))} />
    </div>
  </>;
}

async function loadOverview<T>(path: string, headers: HeadersInit) {
  try {
    const response = await fetch(backendUrl(path), { headers, cache: 'no-store', signal: AbortSignal.timeout(10000) });
    return response.ok ? await response.json() as T : null;
  } catch {
    return null;
  }
}

type OverviewReview = {
  id_yeu_cau_duyet: number; id_hoat_dong: number; name: string; trang_thai: string;
  startAt: string | null; external: boolean;
  approvedActivity?: { status: string; location: string | null };
};

function EventRatio({ title, count, total, label, rest, color }: {
  title: string; count: number; total: number; label: string; rest: string; color: string;
}) {
  const percent = total ? count * 100 / total : 0;
  return <section>
    <h2>{title}</h2>
    {total ? <EventRing total={total} slices={[
      { label, count, color }, { label: rest, count: total - count, color: 'var(--line)' },
    ]}>
      <b>{percent.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%</b><small>{count} / {total}</small>
    </EventRing> : <div className={styles.allClear}>Chưa có hoạt động để thống kê.</div>}
  </section>;
}

type OfficerStatistics = { school: number; unit: number; completed: number } |
  { total: number; completed: number; groups: { label: string; count: number }[] };

function OfficerCharts({ statistics, user }: { statistics: OfficerStatistics; user: WorkspaceData['user'] }) {
  if ('groups' in statistics) {
    const total = statistics.groups.reduce((sum, group) => sum + group.count, 0);
    const slices = [];
    const groups = statistics.groups.filter(group => group.count > 0)
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'vi'));
    for (const [index, { label, count }] of groups.entries()) {
      const color = label === 'Toàn trường' ? 'var(--accent)' : label === 'Khác' ? '#8995ab'
        : `hsl(${(165 + index * 137.5) % 360} 66% 43%)`;
      slices.push({ label, count, color });
    }
    return <>
      <EventRatio title="Tỉ lệ hoàn thành hoạt động" count={statistics.completed} total={statistics.total}
        label="Đã hoàn thành" rest="Chưa hoàn thành" color="var(--positive)" />
      <section>
        <h2>Tỉ lệ tổ chức hoạt động</h2>
        {total ? <EventRing slices={slices} total={total}>
          <b>{total}</b><small>Đã duyệt</small>
        </EventRing> : <div className={styles.allClear}>Chưa có hoạt động đã duyệt.</div>}
      </section>
    </>;
  }
  const faculty = user.role === 'can_bo_khoa';
  const unit = faculty ? 'khoa' : 'đơn vị';
  const facultyName = user.faculty?.trim() || user.facultyId || '';
  return <>
    <EventRatio title={`Tỉ lệ hoàn thành hoạt động của ${unit}`} count={statistics.completed} total={statistics.unit}
      label="Đã hoàn thành" rest="Chưa hoàn thành" color="var(--positive)" />
    <EventRatio title={`Tỉ lệ tổ chức sự kiện của ${unit}`} count={statistics.unit} total={statistics.school}
      label={faculty ? `Khoa ${facultyName.replace(/^khoa\s+/iu, '')}`.trim() : 'Đơn vị mình'}
      rest={faculty ? 'Khoa khác' : 'Đơn vị khác'} color="var(--accent)" />
  </>;
}

async function OfficerOverview({ data, headers }: { data: WorkspaceData; headers: HeadersInit }) {
  const { user } = data;
  const now = Date.parse(data.serverTime);
  const tasksHref = officerWorkspaceUrl + '&section=tasks&tab=mine';
  const canReview = isReviewOfficer(user);
  const canReadHistory = canReview || (canAccessDepartmentReviewHistory(user) && ['truong_phong', 'pho_phong'].includes(user.type ?? ''));
  const [activities, reviews, statistics] = await Promise.all([
    loadOverview<AssignedActivity[]>('system/my-assignments', headers),
    canReadHistory ? loadOverview<OverviewReview[]>('activities/reviews', headers) : [],
    loadOverview<OfficerStatistics>('system/officer/statistics', headers),
  ]);
  const assigned = (activities ?? []).filter(a => !['draft', 'pending_approve', 'cancelled', 'issues'].includes(a.status));
  const tasks = assigned.flatMap(activity => activity.tasks.map(task => ({ ...task, activityId: activity.id, activityName: activity.name })));
  const actionable = tasks.filter(task => ['assigned', 'in_progress'].includes(task.status) &&
    !(Date.parse(task.deadlineAt ?? '') < now)).sort((a, b) =>
    (Date.parse(a.deadlineAt ?? '') || Infinity) - (Date.parse(b.deadlineAt ?? '') || Infinity));
  const latest = new Map<number, OverviewReview>();
  for (const review of reviews ?? []) {
    const previous = latest.get(review.id_hoat_dong);
    if (!previous || previous.id_yeu_cau_duyet < review.id_yeu_cau_duyet) latest.set(review.id_hoat_dong, review);
  }
  const records = [...latest.values()];
  const pending = canReview ? records.filter(r => r.trang_thai === 'pending') : [];
  const approved = records.filter(r => r.trang_thai === 'approved');
  const files: ActivityFile[] = [];
  const failed = reviews === null;
  for (const r of approved) {
    if (r.approvedActivity?.status !== 'completed') continue;
    const { location } = r.approvedActivity;
    files.push({
      id: r.id_hoat_dong, name: r.name, external: r.external, startAt: r.startAt, location,
      href: `${officerReviewsUrl}&tab=history&review=${r.id_yeu_cau_duyet}`,
    });
  }
  files.sort((a, b) => Date.parse(b.startAt ?? '') - Date.parse(a.startAt ?? ''));
  const work = [
    ...pending.map(r => ({ icon: 'document' as const, title: 'Duyệt hoạt động', detail: r.name,
      href: `${officerReviewsUrl}&review=${r.id_yeu_cau_duyet}` })),
    ...actionable.map(task => ({ icon: 'check' as const, title: `Xác nhận nhiệm vụ: ${task.name}`,
      detail: task.activityName + (task.deadlineAt ? ` · Hạn ${displayDate(task.deadlineAt)}` : ''),
      href: `${tasksHref}&taskActivity=${task.activityId}`, taskId: task.id })),
  ];
  return <>
    <OverviewHeader user={user} />
    <div className={styles.staffSummary}>
      <div className={`${styles.panels} ${styles.officerWork}`}>
        <section className={styles.reminders}>
          <header><h2>Cần xử lý</h2>{reviews && activities && <small>{work.length} việc</small>}</header>
          {work.length ? <ExpandableList limit={3}>{work.map(item => <li key={'taskId' in item ? item.taskId : item.href} data-icon={item.icon}>
            <Icon name={item.icon} /><div><b>{item.title}</b><small>{item.detail}</small></div>
            <Link href={item.href} aria-label={`${item.title} · ${item.detail}`}><Icon name="arrowRight" /></Link>
          </li>)}</ExpandableList> : <div className={styles.allClear}>{reviews && activities
            ? <><Icon name="check" /><b>Không có việc cần xử lý.</b></> : 'Chưa tải đủ dữ liệu.'}</div>}
        </section>
      </div>
      <div className={`${styles.panels} ${styles.statistics}`}>
        {statistics ? <OfficerCharts statistics={statistics} user={user} />
          : <p role="alert">Không thể tải thống kê hoạt động.</p>}
      </div>
      <ActivityFiles files={files} failed={failed} />
    </div>
  </>;
}

export function WorkspaceOverview({ data, headers }: { data: WorkspaceData; headers: HeadersInit }) {
  return <div className="container system-workspace workspace-overview">
    {data.user.role === 'staff' ? <StaffOverview headers={headers} data={data} /> :
      isOfficerRole(data.user.role) ? <OfficerOverview data={data} headers={headers} /> : <StudentOverview data={data} />}
  </div>;
}
