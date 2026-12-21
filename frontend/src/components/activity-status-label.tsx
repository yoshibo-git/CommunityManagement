import { activityStatusLabel } from '@/lib/workspace';

const reviewLabels: Record<string, string> = { pending: 'Chờ xét duyệt', approved: 'Đã duyệt', rejected: 'Bị từ chối', withdrawn: 'Đã rút' };

export function ActivityStatusLabel({ status, reviewStatus }: { status: string; reviewStatus?: string | null }) {
  const label = status === 'draft' && reviewStatus ? reviewLabels[reviewStatus] : undefined;
  return <span className="status-label activity-status-label" data-status={label ? reviewStatus ?? status : status}
    data-review={label ? reviewStatus : undefined}>{label ?? activityStatusLabel(status)}</span>;
}
