import type { ReactNode } from 'react';
import type { ListedActivity } from '@/lib/officer-activities';
import { ActivityMedia } from './activity-media';
import { Icon } from './icon';

type SummaryProps = {
  activity: ListedActivity;
  title: string;
  status: ReactNode;
  start: string;
  end: string;
  seats: string | number;
  children?: ReactNode;
};

export function ActivitySummary({ activity, title, status, start, end, seats, children }: SummaryProps) {
  return <section className="activity-summary">
    <div className="activity-summary-story">
      <div className="activity-detail-section-heading">
        <h2 className="activity-detail-name">{title}</h2>
        {status}
      </div>
      {activity.imageUrl && <ActivityMedia src={activity.imageUrl} preview />}
      {activity.description && <p>{activity.description}</p>}
      {children}
    </div>
    <section className="activity-summary-logistics">
      <h2>Lịch và thông tin tham gia</h2>
      <dl>
        <div><dt>Bắt đầu</dt><dd>{start}</dd></div>
        <div><dt>Kết thúc</dt><dd>{end}</dd></div>
        <div className="span-all"><dt><Icon name="location" />Địa điểm</dt><dd>{activity.location || 'Chưa có thông tin'}</dd></div>
        {activity.locationNote && <div className="span-all"><dt>Ghi chú</dt><dd>{activity.locationNote}</dd></div>}
        <div><dt>Điểm hoạt động</dt><dd>{activity.points ?? 'Chưa có thông tin'}</dd></div>
        <div><dt>Số chỗ còn lại</dt><dd>{seats}</dd></div>
      </dl>
    </section>
  </section>;
}
