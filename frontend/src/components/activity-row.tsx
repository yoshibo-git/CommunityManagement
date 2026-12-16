import Link from 'next/link';
import type { ReactNode } from 'react';
import type { SystemActivity } from '@/lib/workspace';
import { ActivityMedia } from './activity-media';
import { Icon } from './icon';
import styles from './workspace.module.css';

type RowProps = {
  activity: Pick<SystemActivity, 'name' | 'startAt' | 'location' | 'points'>;
  href: string;
  time: string;
  seats: ReactNode;
  status: ReactNode;
  image?: string | null;
  children?: ReactNode;
};

export function ActivityRow({ activity, href, time, seats, status, image, children }: RowProps) {
  return <article className={styles.row}>
    <div className={styles.rowInfo}>
      {image && <ActivityMedia src={image} />}
      <div className={styles.rowHeading}>
        <h3><Link className="activity-title" prefetch={false} href={href}>{activity.name}</Link></h3>
        <div className={styles.rowStatus}>{status}</div>
      </div>
      <div className={styles.rowMeta}>
        <time dateTime={activity.startAt ?? undefined}><Icon name="calendar" />{time}</time>
        {activity.location && <span><Icon name="location" />{activity.location}</span>}
      </div>
    </div>
    <div className={styles.rowFacts}>
      <strong>{activity.points ?? '—'} điểm</strong>
      <span><Icon name="people" />{seats}</span>
    </div>
    <div className={styles.rowActions}>{children}</div>
  </article>;
}

export function ActivityDisclosure({ activity }: { activity: SystemActivity }) {
  return <details className={styles.disclosure}>
    <summary><span className="activity-title">{activity.name}</span></summary>
    <div>
      {activity.startAt && <time dateTime={activity.startAt}>{new Date(activity.startAt).toLocaleString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short',
      })}</time>}
      {activity.location && <p>{activity.location}</p>}
      <p>{activity.description || 'Chưa có mô tả hoạt động.'}</p>
    </div>
  </details>;
}
