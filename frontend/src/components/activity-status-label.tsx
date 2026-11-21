import { activityStatusLabel } from '@/lib/workspace';

export function ActivityStatusLabel({ status }: { status: string }) {
  return <span className="status-label activity-status-label" data-status={status}>{activityStatusLabel(status)}</span>;
}
