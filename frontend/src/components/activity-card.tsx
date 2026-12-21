import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatActivityDay, type SystemActivity } from '@/lib/workspace';
import { Icon } from './icon';
import { ActivityMedia } from './activity-media';
import styles from '../features/public-portal/public-portal.module.css';

const clock = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });

function schedule(start: string | null, end?: string | null) {
  if (!start || !Number.isFinite(Date.parse(start))) return null;
  const day = formatActivityDay(start);
  const from = day + ' ' + clock.format(new Date(start));
  if (!end || !(Date.parse(end) > Date.parse(start))) return from;
  const lastDay = formatActivityDay(end);
  return from + ' — ' + (lastDay === day ? '' : lastDay + ' ') + clock.format(new Date(end));
}

type CardActivity = Pick<SystemActivity, 'id' | 'name' | 'startAt' | 'endAt' | 'imageUrl' | 'location' |
  'locationNote' | 'points' | 'registrations' | 'capacity'> & { scopeLabel?: string };

export function ActivityCard({ item, titleId, detail, description, status, children }: {
  item: CardActivity; titleId: string; detail?: string; description?: string | null;
  status: ReactNode; children?: ReactNode;
}) {
  const time = schedule(item.startAt, item.endAt);
  const hasCount = Number.isInteger(item.registrations);
  const place = [item.locationNote?.trim(), item.location?.trim()].filter(Boolean).join(' — ');
  return <article className={styles.card} aria-labelledby={titleId}>
    <ActivityMedia src={item.imageUrl} preview />
    <div className={styles.body}>
      <div className={styles.badges}>
        {status}
        {Number.isFinite(item.points) && <span className={styles.points}>{item.points > 0 ? '+' : ''}{item.points} điểm</span>}
      </div>
      <h3 id={titleId}>{detail
        ? <Link className={styles.cardLink} href={detail} prefetch={false}>{item.name}</Link>
        : item.name}</h3>
      {description && <p className={styles.description}>{description}</p>}
      {item.scopeLabel && <p><Icon name="people" />{item.scopeLabel}</p>}
      <p><Icon name="calendar" />{time && item.startAt
        ? <time dateTime={item.startAt}>{time}</time> : 'Chưa có lịch'}</p>
      <p><Icon name="location" />{place || 'Chưa có thông tin địa điểm'}</p>
    </div>
    {(hasCount || children) && <footer className={styles.controls}>
      {hasCount && <div className={styles.count}>
        <p>Số lượng đăng ký <strong>{item.registrations}{item.capacity != null && `/${item.capacity} chỗ`}</strong></p>
        {item.capacity != null && item.capacity > 0 &&
          <progress aria-label="Số lượng đăng ký" value={item.registrations} max={item.capacity} />}
      </div>}
      {children}
    </footer>}
  </article>;
}
