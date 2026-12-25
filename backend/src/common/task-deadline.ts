import type { yeu_cau_nhiem_vu } from '../generated/prisma/client';

type Schedule = { thoi_gian_bat_dau: Date; thoi_gian_ket_thuc: Date };

// A pending transfer releases the assignee immediately, including legacy requests.
export const activeAssignment = { yeu_cau_nhiem_vu: { none: { loai: 'transfer', trang_thai: 'pending' } } };

export const latestTaskRequest = { orderBy: { id_yeu_cau: 'desc' }, take: 1 } as const;

export function expiredRequest(request: yeu_cau_nhiem_vu) {
  return request.trang_thai === 'pending' && request.han_de_xuat !== null && request.han_de_xuat.getTime() <= Date.now();
}

function localMidnight(anchor: Date, days: number) {
  const day = 86_400_000;
  const offset = 7 * 3_600_000;
  const localDay = Math.floor((anchor.getTime() + offset) / day);
  return (localDay + days) * day - offset;
}

export function taskRequestLimit(activity: Schedule) {
  return new Date(localMidnight(activity.thoi_gian_ket_thuc, 2));
}

export function newTaskDeadline(activity: Schedule, type: string | null) {
  return new Date((type === 'logistics' ? localMidnight(activity.thoi_gian_bat_dau, -1)
    : localMidnight(activity.thoi_gian_ket_thuc, 1)) - 1);
}

// A null persisted deadline preserves the original rule for previously published tasks.
export function taskDeadline(activity: Schedule, type: string | null, saved?: Date | null) {
  return saved ?? (type === 'logistics' ? newTaskDeadline(activity, type) : new Date(taskRequestLimit(activity).getTime() - 1));
}

export function taskTiming(activity: Schedule, status: string, task: {
  loai_nhiem_vu: string | null; trang_thai: string; han_nop_minh_chung: Date | null; yeu_cau_nhiem_vu: yeu_cau_nhiem_vu[];
}, viewerId: number, manager = false) {
  const deadlineAt = taskDeadline(activity, task.loai_nhiem_vu, task.han_nop_minh_chung);
  const requestLimit = taskRequestLimit(activity);
  const current = task.yeu_cau_nhiem_vu[0];
  const released = current?.loai === 'transfer' && current.trang_thai === 'pending' ? { status: 'reassignment' } : {};
  if (!['published', 'pending', 'progress', 'pending_issues', 'pending_completed'].includes(status) ||
      !['assigned', 'in_progress'].includes(task.trang_thai) || Date.now() >= requestLimit.getTime()) return { deadlineAt, ...released };
  const latest = task.yeu_cau_nhiem_vu[0];
  const change = latest && !expiredRequest(latest) && (manager || latest.id_nguoi_gui === viewerId) ? {
    id: latest.id_yeu_cau, status: latest.trang_thai, kind: latest.loai, reason: latest.ly_do,
    deadlineAt: latest.han_de_xuat, response: latest.phan_hoi,
  } : undefined;
  return { deadlineAt, requestLimit, change, ...released };
}
