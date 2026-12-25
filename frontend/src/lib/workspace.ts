export const taskTypes: Record<string, string> = { leader: 'Chủ toạ', member: 'Thành viên', logistics: 'Hậu cần' };
export function taskStatus(status?: string) {
  if (status === 'reassignment') return 'Chờ phân công lại';
  if (status === 'in_progress') return 'Đã nhận';
  if (status === 'overdue') return 'Quá hạn';
  if (status === 'completed') return 'Hoàn thành';
  if (status === 'pending_review') return 'Chờ xác nhận';
  return 'Chưa hoàn thành';
}

export type TaskChange = {
  id: number; kind: 'transfer' | 'extension'; status: 'pending' | 'approved' | 'rejected';
  reason: string; deadlineAt: string | null; response: string | null;
};

export type TaskTiming = {
  deadlineAt?: string | null;
  requestLimit?: string;
  change?: TaskChange;
};

export type SystemActivity = {
  scope?: string | null;
  imageUrl?: string | null;
  locationNote?: string | null;
  reviewStatus?: string | null;
  reviewSubmission?: { attempt: number; sentAt: string };
  reviewId?: number | null;
  reviewReason?: string | null;
  reviewedInternal?: boolean;
  external?: boolean;
  id: number; name: string; status: string; ownerId?: number; description: string | null; startAt: string | null; endAt: string | null;
  location: string | null; requiresCheckout: boolean; capacity: number | null; registrations: number; points: number;
  registrationStatus: string | null; awardedPoints: number;
  attendanceLocation?: { latitude: number; longitude: number };
  sessions: { id: number; type: string; status: string; startAt: string; endAt: string; radius?: number | null; revision?: string; attended?: boolean }[];
  tasks: (TaskTiming & { id: number; name: string; status: string; startAt: string | null; endAt: string | null; description?: string | null; type?: string | null })[];
  assignments?: (TaskTiming & { id: number; name: string; type: string | null; assignee: string; assigneeCode?: string; status?: string; mine?: boolean;
    description?: string | null; startAt?: string | null; endAt?: string | null })[];
};

export type WorkspaceData = {
  serverTime: string;
  lateRegistrationTesting?: boolean;
  user: { id: number; name: string; username: string; email: string; phone: string | null; faculty: string; facultyId: string | null; departmentId: string | null; departmentName?: string | null; role: 'user' | 'sinh_vien' | 'staff' | 'admin' | 'can_bo_chuc_nang' | 'can_bo_khoa'; type: string | null };
  accounts: { id_nguoi_dung: number; ten_dang_nhap: string; ho_ten: string; email: string; trang_thai: string; vai_tro: { ten_vai_tro: string } }[];
  activities: SystemActivity[];
  notifications: { id: number; activityId: number | null; reviewId: number | null; type?: string | null; title: string; content: string; createdAt: string; read: boolean }[];
  evidence: { id: number; name: string; sender?: string; description?: string | null; organization: string | null; date: string | null; status: string; reason: string | null; proposedPoints?: number | null; points: number }[];
};

const activityDay = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' });
export function participationResults(data: WorkspaceData) {
  const registrations = data.activities.filter(activity => activity.registrationStatus);
  const earnedPoints = registrations.reduce((sum, activity) => sum + activity.awardedPoints, 0)
    + data.evidence.reduce((sum, item) => sum + item.points, 0);
  return { registrations, earnedPoints };
}

export const formatActivityDay = (value: string) => activityDay.format(new Date(value));
export function assigneeLabel(row: { assignee: string; assigneeCode?: string }) {
  return [row.assigneeCode, row.assignee].filter(Boolean).join(' - ');
}

export function titleWithDates(name: string, startAt?: string | null, endAt?: string | null) {
  if (!startAt) return name;
  const startDay = formatActivityDay(startAt);
  const endDay = endAt ? formatActivityDay(endAt) : startDay;
  return `${name} [${startDay === endDay ? startDay : `${startDay} - ${endDay}`}]`;
}

export const isStudentRole = (role: WorkspaceData['user']['role']) => role === 'user' || role === 'sinh_vien';
export const isOfficerRole = (role: WorkspaceData['user']['role']) => role === 'can_bo_khoa' || role === 'can_bo_chuc_nang';
export const officerWorkspaceUrl = '/system?view=officer';
export const officerReviewsUrl = `${officerWorkspaceUrl}&section=reviews`;
export const isReviewOfficer = (user: WorkspaceData['user']) =>
  (user.role === 'can_bo_khoa' && !!user.facultyId && (user.type === 'truong_khoa' || user.type === 'pho_khoa')) ||
  (user.role === 'can_bo_chuc_nang' && user.departmentId === 'CTSV' && (user.type === 'truong_phong' || user.type === 'pho_phong'));

export const canAccessDepartmentReviewHistory = (user: WorkspaceData['user']) =>
  user.role === 'can_bo_chuc_nang' && user.departmentId !== 'CTSV';

export const workspaceViews = {
  accounts: 'Danh mục',
  activities: 'Hoạt động',
  registrations: 'Kết quả tham gia',
  published: 'Lịch sử hoạt động',
  evidenceReview: 'Duyệt kê khai',
  attendance: 'Điểm danh',
  statistics: 'Thống kê của tôi',
  evidence: 'Kê khai hoạt động bên ngoài',
  tasks: 'Nhiệm vụ hoạt động',
  profile: 'Hồ sơ cá nhân',
} as const;

export type WorkspaceView = keyof typeof workspaceViews;

export function isActivityPublicationExpired(startAt: string | null | undefined, now: number) {
  return Date.parse(startAt ?? '') <= now;
}

export function canRegisterLate(activity: SystemActivity, now: number, testing?: boolean) {
  return !!testing && ['published', 'pending', 'progress'].includes(activity.status) && now < Date.parse(activity.endAt ?? '');
}

export function activityStartDay(activity: SystemActivity) {
  const day = 86400000;
  const offset = 7 * 3600000;
  const start = Date.parse(activity.startAt ?? '');
  return Math.floor((start + offset) / day) * day - offset;
}

export function registrationDeadline(activity: SystemActivity) {
  return activityStartDay(activity) - 86400000;
}

export function canRegisterByDeadline(activity: SystemActivity, now: number) {
  return activity.status === 'published' && now < registrationDeadline(activity);
}

export function canRegisterForActivity(activity: SystemActivity, now: number, lateRegistration = false) {
  return !activity.registrationStatus && !activity.tasks.length &&
    (activity.capacity === null || activity.registrations < activity.capacity) &&
    (lateRegistration || canRegisterByDeadline(activity, now));
}

export function userActivityGroup(activity: SystemActivity, now: number, lateRegistration = false) {
  if (activity.registrationStatus === 'registered') {
    if (hasOpenAttendanceSession(activity, now)) return 'attendance';
    if (activity.status === 'pending' || canRegisterByDeadline(activity, now) ||
      (activity.status === 'published' && lateRegistration)) return 'registration';
  }
  if (activity.status !== 'pending' && canRegisterForActivity(activity, now, lateRegistration)) return 'registration';
  if (activity.reviewedInternal && ['published', 'pending', 'progress'].includes(activity.status)) return 'registration';
  return null;
}

export function isStaffAttendanceActivity(activity: SystemActivity, now: number) {
  return activity.status === 'progress' || activity.status === 'pending_issues' ||
    (['published', 'pending'].includes(activity.status) && now >= activityStartDay(activity) &&
      now < Date.parse(activity.endAt ?? ''));
}

export function hasOpenAttendanceSession(activity: SystemActivity, now: number) {
  return ['published', 'pending', 'progress', 'pending_completed'].includes(activity.status) &&
    activity.sessions.some((session) => session.status === 'open' &&
    (activity.status !== 'pending_completed' || session.type === 'check_out') &&
    Date.parse(session.startAt) <= now && now < Date.parse(session.endAt));
}

export function pointDeadline(endAt: string) {
  const day = 86400000;
  const offset = 7 * 3600000;
  return (Math.floor((Date.parse(endAt) + offset) / day) + 2) * day - offset;
}

const activityStatuses: Record<string, string> = {
  draft: 'Khởi tạo', published: 'Mở tiếp nhận đăng ký', pending: 'Ngừng tiếp nhận đăng ký',
  progress: 'Đang diễn ra', pending_issues: 'Tạm ngưng do sự cố', issues: 'Kết thúc do sự cố',
  pending_completed: 'Chờ chốt kết quả',
  completed: 'Hoàn thành', cancelled: 'Đã hủy bỏ',
};

export const activityStatusLabel = (status: string) => activityStatuses[status] ?? 'Chưa xác định';
