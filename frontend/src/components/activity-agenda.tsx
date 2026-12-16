import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import type { ListedActivity } from '@/lib/officer-activities';
import { Icon } from './icon';
import styles from './agenda.module.css';

const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
export function activityDay(value: string | null) {
  return value ? localDay.format(new Date(value)) : '';
}

export function AgendaCalendar({ items, selected, onSelect }: {
  items: ListedActivity[]; selected: string; onSelect: (day: string) => void;
}) {
  const [choice, setChoice] = useState('');
  const counts = new Map<string, number>();
  for (const item of items) {
    const day = activityDay(item.startAt);
    if (day) counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  const months = [...new Set([...counts.keys()].map(day => day.slice(0, 7)))].sort();
  const month = months.includes(choice) ? choice : months[0];
  if (!month) return null;
  const index = months.indexOf(month);
  const [year, number] = month.split('-').map(Number);
  const offset = (new Date(Date.UTC(year, number - 1, 1)).getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate();
  function step(delta: number) {
    setChoice(months[index + delta]);
    onSelect('');
  }
  return <section className={styles.calendar} aria-label="Lọc theo ngày bắt đầu">
    <header>
      <button type="button" aria-label="Tháng có hoạt động trước" disabled={!index} onClick={() => step(-1)}><Icon name="arrowLeft" /></button>
      <h2 aria-live="polite">Tháng {number}, {year}</h2>
      <button type="button" aria-label="Tháng có hoạt động sau" disabled={index === months.length - 1} onClick={() => step(1)}><Icon name="arrowRight" /></button>
    </header>
    <div className={styles.days}>
      {['T2','T3','T4','T5','T6','T7','CN'].map(label => <small key={label}>{label}</small>)}
      {Array.from({ length }, (_, i) => {
        const day = month + '-' + String(i + 1).padStart(2, '0');
        const count = counts.get(day);
        const style = i === 0 ? { gridColumnStart: offset + 1 } : undefined;
        return count ? <button key={day} style={style} type="button" aria-pressed={selected === day}
          aria-label={`Ngày ${i + 1} tháng ${number} năm ${year}, ${count} hoạt động`}
          onClick={() => onSelect(selected === day ? '' : day)}>{i + 1}</button>
          : <span key={day} style={style}>{i + 1}</span>;
      })}
    </div>
    <footer>{selected ? <button type="button" onClick={() => onSelect('')}>Hiện mọi ngày <Icon name="close" /></button>
      : <span>Chọn ngày có dấu chấm để lọc</span>}</footer>
  </section>;
}

export function AgendaEntry({ activity, href, time, seats, status, children }: {
  activity: ListedActivity; href: string; time: string; seats: ReactNode; status: ReactNode; children?: ReactNode;
}) {
  const { capacity, registrations } = activity;
  return <article className={styles.entry}>
    <div className={styles.story}>
      <div className={styles.state}>{status}</div>
      <h3><Link className="activity-title" href={href} prefetch={false}>{activity.name}</Link></h3>
      <time dateTime={activity.startAt ?? undefined}><Icon name="calendar" />{time}</time>
      {activity.location && <span><Icon name="location" />{activity.location}</span>}
      {(activity.endAt || activity.description || activity.locationNote) && <details>
        <summary>Xem nhanh</summary>
        {activity.endAt && <p>Kết thúc lúc {new Date(activity.endAt).toLocaleString('vi-VN', {
          timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short',
        })}</p>}
        {activity.locationNote && <p>{activity.locationNote}</p>}
        {activity.description && <p>{activity.description}</p>}
      </details>}
    </div>
    <div className={styles.facts}>
      <strong>{activity.points ?? '—'} điểm</strong>
      <span>{seats}</span>
      {capacity !== null && capacity > 0 && Number.isFinite(registrations) &&
        <meter aria-label="Số chỗ đã đăng ký" min={0} max={capacity} value={registrations} />}
    </div>
    <div className={styles.actions}>{children}</div>
  </article>;
}
