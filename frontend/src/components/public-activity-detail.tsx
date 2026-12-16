import { backendUrl } from '@/lib/backend';
import { displayDate, remainingSeats, type ListedActivity } from '@/lib/officer-activities';
import { ActivitySummary } from './activity-summary';
import { ActivityStatusLabel } from './activity-status-label';

// Only the public projection is available outside the user's workspace scope.
export async function PublicActivityDetail({ id }: { id: number }) {
  const response = await fetch(backendUrl('activities'), {
    cache: 'no-store', signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (!response?.ok) return <p role="alert">Không thể tải hoạt động. Vui lòng thử lại.</p>;
  const { items } = await response.json() as { items: (Omit<ListedActivity, 'description'> & { scopeLabel: string })[] };
  const item = items.find(activity => activity.id === id);
  if (!item) return <p role="status">Hoạt động không còn trong danh sách công khai.</p>;
  const activity = { ...item, description: null };
  return <div className="activity-detail-grid">
    <ActivitySummary activity={activity} title={item.name} status={<ActivityStatusLabel status={item.status} />}
      start={displayDate(item.startAt)} end={displayDate(item.endAt)} seats={remainingSeats(activity)}>
      <p>{item.scopeLabel}</p>
      <p>Số lượng đăng ký: {item.registrations}{item.capacity != null && `/${item.capacity}`}</p>
    </ActivitySummary>
  </div>;
}
