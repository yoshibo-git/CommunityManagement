import { BackLink } from './back-link';

export function ActivityBackLink({ view = 'activities', upcoming = false }: {
  view?: 'activities' | 'published' | 'attendance'; upcoming?: boolean;
}) {
  return <BackLink href={`/system?view=${view}${upcoming ? '&group=upcoming' : ''}`}>Quay lại</BackLink>;
}
