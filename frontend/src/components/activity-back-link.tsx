import Link from 'next/link';
import { Icon } from './icon';

export function ActivityBackLink({ view = 'activities', upcoming = false }: {
  view?: 'activities' | 'published' | 'attendance' | 'activityReview'; upcoming?: boolean;
}) {
  return <Link className="activity-back-link" href={`/system?view=${view}${upcoming ? '&group=upcoming' : ''}`} prefetch={false}><Icon name="arrowLeft" />Quay lại</Link>;
}
