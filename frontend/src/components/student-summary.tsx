'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { canRegisterByDeadline, hasOpenAttendanceSession, registrationDeadline, type WorkspaceData } from '@/lib/workspace';
import { displayDate } from '@/lib/officer-activities';
import { Icon } from './icon';
import styles from './workspace.module.css';

const goal = 60;
const day = 86400000;
const registeredUrl = '/system?view=activities&group=registered';
type Evidence = WorkspaceData['evidence'][number];

const colors = { green: '#159873', red: '#dc4055', blue: '#3979ee', yellow: '#efb72e', gray: 'var(--navigation)', purple: '#895ad7', teal: '#0896a4' };

export type StatusSegments = (readonly [string, number, keyof typeof colors])[];

export function StatusBar({ label, segments }: {
  label: string;
  segments: StatusSegments;
}) {
  const [open, setOpen] = useState(false);
  return <button type="button" className={styles.statusBar}
    aria-label={[label, ...segments.map(([name, count]) => name + ': ' + count)].join(', ')}
    aria-expanded={open}
    onPointerEnter={event => { if (event.pointerType === 'mouse') setOpen(true); }}
    onPointerLeave={event => { if (event.pointerType === 'mouse') setOpen(false); }}
    onFocus={event => { if (event.currentTarget.matches(':focus-visible')) setOpen(true); }}
    onBlur={() => setOpen(false)}
    onClick={event => setOpen(event.detail === 0 || window.matchMedia('(hover: hover)').matches || !open)}
    onKeyDown={event => { if (event.key === 'Escape') setOpen(false); }}>
    <span className={styles.statusTrack}>
      {segments.map(([name, count, color]) => count > 0 &&
        <span key={name} style={{ flex: count, background: colors[color] }} />)}
    </span>
    {open && <span className={styles.statusDetails}>
      {segments.map(([name, count, color]) => <span key={name}>
        <i style={{ background: colors[color] }} />{name}<b>{count}</b>
      </span>)}
    </span>}
  </button>;
}

export function ExpandableList({ children, limit }: { children: ReactNode[]; limit: number }) {
  const [expanded, setExpanded] = useState(false);
  return <>
    <ul>{expanded ? children : children.slice(0, limit)}</ul>
    {children.length > limit && <button className={styles.more} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? 'Thu gọn' : 'Xem thêm'}
    </button>}
  </>;
}

const sources = [
  { label: 'Toàn trường', color: '#3866ec' },
  { label: 'Cấp khoa', color: '#8b5bd9' },
  { label: 'Theo khóa', color: '#0c9883' },
  { label: 'Bên ngoài', color: '#f29944' },
];

function PointChart({ total, external, activities }: Pick<WorkspaceData, 'activities'> & { total: number; external: number }) {
  const [selected, select] = useState<number | null>(null);
  const points = ['toan_truong', 'khoa', 'khoa_hoc'].map(scope => activities.reduce((sum, activity) =>
    sum + (activity.registrationStatus && activity.scope === scope ? activity.awardedPoints : 0), 0));
  points.push(external);
  const unclassified = total - points.reduce((sum, value) => sum + value, 0);
  let offset = 0;
  const segments = sources.map(({ color }, index) => {
    const start = offset;
    offset += total ? points[index] * 100 / total : 0;
    return `${color} ${start}% ${offset}%`;
  });
  const percent = (n: number) => total ? Math.round(n * 100 / total) : 0;
  return <section className={styles.distribution}>
    <h2>Phân bổ điểm tích lũy</h2>
    <div className={styles.chart}>
      <div className={styles.ring} aria-hidden="true" style={{ background: total
        ? `conic-gradient(${segments.join(',')}, var(--line) 0)` : 'var(--line)' }}>
        <div><b>{selected === null ? total : points[selected]}</b>
          <small>{selected === null ? 'Tổng điểm' : percent(points[selected]) + '% tổng điểm'}</small></div>
      </div>
      <div className={styles.legend}>
        {sources.map(({ label, color }, index) => <button key={label} aria-pressed={selected === index}
          aria-label={`${label}: ${points[index]} điểm, ${percent(points[index])}%`}
          onMouseEnter={() => select(index)} onMouseLeave={() => select(null)}
          onFocus={() => select(index)} onBlur={() => select(null)} onClick={() => select(index)}>
          <i aria-hidden="true" style={{ background: color }} />{label}<b>{points[index]} điểm</b>
        </button>)}
      </div>
    </div>
    {unclassified > 0 && <small>{unclassified} điểm chưa có thông tin phạm vi.</small>}
  </section>;
}

function evidenceKey(item: Evidence) {
  return JSON.stringify([item.name, item.organization, item.date]).normalize('NFC').toLocaleLowerCase('vi').replace(/\s+/gu, ' ');
}

const reminderIcons = ['location', 'document', 'upload', 'calendar'] as const;
const destinations = ['điểm danh', 'Nhiệm vụ hoạt động', 'Kê khai hoạt động bên ngoài', 'chi tiết hoạt động'];
type Reminder = { key: string; priority: 0 | 1 | 2 | 3; time: number; title: string; detail: string; href: string };

export function StudentSummary({ activities, evidence, now: serverTime, student, earnedPoints }: Pick<WorkspaceData, 'activities' | 'evidence'> & {
  now: number; student: boolean; earnedPoints: number;
}) {
  const [clock, setClock] = useState(serverTime);
  useEffect(() => {
    const started = performance.now();
    const timer = window.setInterval(() => {
      if (!document.querySelector('dialog[open]')) setClock(serverTime + performance.now() - started);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [serverTime]);
  const now = Math.max(serverTime, clock);
  const attended = activities.filter(a => a.registrationStatus === 'completed').length;
  const missed = activities.filter(a => a.registrationStatus === 'missed').length;
  const unsettled = activities.filter(a => a.registrationStatus === 'registered' &&
    !['cancelled', 'issues'].includes(a.status) && a.endAt && Date.parse(a.endAt) <= now).length;
  const approved = evidence.filter(item => item.status === 'approved');
  const external = approved.reduce((sum, item) => sum + item.points, 0);
  const reminders: Reminder[] = [];
  const tasks = activities.filter(a => !['draft', 'pending_approve', 'cancelled', 'issues'].includes(a.status))
    .flatMap(activity => activity.tasks.map(task => ({ activity, task })));
  const done = tasks.filter(({ task }) => task.status === 'completed').length;
  const waiting = tasks.filter(({ task }) => task.status === 'pending_review').length;
  let overdue = 0;
  for (const { activity, task } of tasks) {
    if (!['assigned', 'in_progress'].includes(task.status)) continue;
    const time = Date.parse(task.deadlineAt ?? '');
    if (time < now) { overdue++; continue; }
    reminders.push({ key: 'task-' + task.id, priority: 1, time: Number.isFinite(time) ? time : Infinity,
      title: task.name + ' · ' + activity.name, detail: task.deadlineAt ? 'Hạn hoàn thành ' + displayDate(task.deadlineAt) : 'Chưa có hạn hoàn thành',
      href: `/system?view=tasks&taskActivity=${activity.id}` });
  }
  const unfinished = tasks.length - done - overdue - waiting;
  const upcoming = activities.filter(a => a.registrationStatus === 'registered' && ['published','pending'].includes(a.status) &&
    a.startAt && Date.parse(a.startAt) > now && Date.parse(a.startAt) <= now + 7 * day)
    .sort((a,b) => Date.parse(a.startAt!) - Date.parse(b.startAt!));
  for (const activity of activities) {
    if (!student || activity.registrationStatus !== 'registered' || !hasOpenAttendanceSession(activity, now)) continue;
    const session = activity.sessions.find(s => !s.attended && s.status === 'open' && Date.parse(s.startAt) <= now &&
      now < Date.parse(s.endAt) && (activity.status !== 'pending_completed' || s.type === 'check_out'));
    if (session) reminders.push({ key: 'session-' + session.id, priority: 0, time: Date.parse(session.endAt), title: activity.name,
      detail: (session.type === 'check_out' ? 'Check-out' : 'Check-in') + ' đến ' + displayDate(session.endAt),
      href: `${registeredUrl}&activity=${activity.id}#activity-attendance` });
  }
  const seen = new Set<string>();
  for (const item of [...evidence].sort((a,b) => b.id - a.id)) {
    const key = evidenceKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    if (student && item.status === 'rejected') reminders.push({ key: 'evidence-' + item.id, priority: 2, time: -item.id,
      title: item.name, detail: 'Minh chứng bị từ chối', href: '/system?view=evidence' });
  }
  for (const activity of upcoming) {
    const deadline = registrationDeadline(activity);
    const closing = canRegisterByDeadline(activity, now) && deadline <= now + day;
    reminders.push({ key: 'upcoming-' + activity.id, priority: 3, time: closing ? deadline : Date.parse(activity.startAt!),
      title: activity.name, detail: closing ? 'Có thể hủy trước ' + displayDate(new Date(deadline).toISOString()) : 'Bắt đầu ' + displayDate(activity.startAt),
      href: `${registeredUrl}&activity=${activity.id}` });
  }
  reminders.sort((a,b) => a.priority - b.priority || a.time - b.time);
  return <div className={styles.studentSummary}>
    <dl className={styles.metrics}>
      <div><dt>Điểm tích lũy</dt><dd>{earnedPoints} <small>/ {goal} điểm</small>
        <progress aria-label="Tiến độ tích luỹ điểm hoạt động" max={goal} value={Math.min(earnedPoints, goal)} />
      </dd></div>
      <div><dt><Link href={registeredUrl}>Tiến độ hoạt động</Link></dt><dd>{attended + missed + unsettled} <small>hoạt động</small>
        <StatusBar label="Hoạt động đã đăng ký và đã diễn ra" segments={[
          ['Hoàn thành', attended, 'green'], ['Không tham gia', missed, 'red'],
          ...(unsettled ? [['Chờ chốt', unsettled, 'yellow'] as const] : []),
        ]} />
      </dd></div>
      <div><dt><Link href="/system?view=tasks">Tiến độ nhiệm vụ</Link></dt><dd>{tasks.length} <small>nhiệm vụ</small>
        <StatusBar label="Nhiệm vụ" segments={[
          ['Hoàn thành', done, 'green'], ['Chưa hoàn thành', unfinished, 'blue'],
          ['Chờ xác nhận', waiting, 'yellow'], ['Quá hạn', overdue, 'red'],
        ]} />
      </dd></div>
      <div><dt><Link href="/system?view=evidence">Kê khai hoạt động bên ngoài</Link></dt><dd>{evidence.length} <small>hồ sơ</small>
        <StatusBar label="Kê khai hoạt động bên ngoài" segments={[
          ['Đã duyệt', approved.length, 'green'],
          ['Chờ xác nhận', evidence.filter(e => e.status === 'pending').length, 'yellow'],
          ['Từ chối', evidence.filter(e => e.status === 'rejected').length, 'red'],
        ]} />
      </dd></div>
    </dl>
    <div className={styles.panels}>
      <PointChart total={earnedPoints} external={external} activities={activities} />
      <section className={styles.reminders}>
        <header><h2>Cần thực hiện</h2><small>{reminders.length} công việc</small></header>
        {reminders.length ? <ExpandableList limit={3}>{reminders.map(r => <li key={r.key} data-icon={reminderIcons[r.priority]}>
          <Icon name={reminderIcons[r.priority]} />
          <div><b>{r.title}</b><small>{r.detail}</small></div>
          <Link href={r.href} prefetch={false} aria-label={`Mở ${destinations[r.priority]} – ${r.title}`}>
            <Icon name="arrowRight" />
          </Link>
        </li>)}</ExpandableList> : <div className={styles.allClear}><Icon name="check" /><b>Bạn đã hoàn thành tất cả!</b></div>}
      </section>
    </div>
  </div>;
}
