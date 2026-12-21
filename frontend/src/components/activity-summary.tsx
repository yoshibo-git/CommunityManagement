import type { ReactNode, Ref } from 'react';
import type { ListedActivity } from '@/lib/officer-activities';
import { ActivityMedia } from './activity-media';
import { Icon } from './icon';
import styles from './workspace.module.css';

type SummaryProps = {
  activity: ListedActivity;
  title: string;
  headingRef?: Ref<HTMLHeadingElement>;
  status: ReactNode;
  start: string;
  end: string;
  seats: string | number;
  children?: ReactNode;
};

export function ActivitySummary({ activity, title, headingRef, status, start, end, seats, children }: SummaryProps) {
  return <section className={`activity-summary ${styles.detailPanel}`}>
      <div className={styles.detailHeading}>
        <h2 className={styles.activityName} ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{title}</h2>
        {status}
      </div>
      <dl className={`activity-summary-logistics ${styles.detailFacts}`}>
        <div><dt><Icon name="calendar" />Bắt đầu</dt><dd>{start}</dd></div>
        <div><dt><Icon name="calendar" />Kết thúc</dt><dd>{end}</dd></div>
        <div><dt>Điểm hoạt động</dt><dd>{activity.points ?? 'Chưa có thông tin'}</dd></div>
        <div><dt>Số chỗ còn lại</dt><dd>{seats}</dd></div>
        <div><dt><Icon name="location" />Địa điểm</dt><dd>{activity.locationNote && <>{activity.locationNote} — </>}{activity.location || 'Chưa có thông tin'}</dd></div>
      </dl>
      {activity.imageUrl && <ActivityMedia src={activity.imageUrl} preview />}
      {activity.description && <p className={styles.detailDescription}>{activity.description}</p>}
      {children}
  </section>;
}
