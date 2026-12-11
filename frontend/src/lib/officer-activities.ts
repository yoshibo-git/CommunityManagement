import { officerWorkspaceUrl, type SystemActivity } from './workspace';

export const activitiesUrl = `${officerWorkspaceUrl}&section=activities`;
const date = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
export type ListedActivity = Pick<SystemActivity, 'id' | 'name' | 'status' | 'startAt' | 'endAt' | 'location' |
  'locationNote' | 'imageUrl' | 'description' | 'points' | 'capacity' | 'registrations'>;
export const remainingSeats = (activity: ListedActivity) => activity.capacity === null ? 'Không giới hạn' : Math.max(0, activity.capacity - activity.registrations);
export const displayDate = (value: string | null) => value ? date.format(new Date(value)) : 'Chưa có thông tin';
