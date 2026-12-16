import type { Prisma } from '../../generated/prisma/client';
import { isDeepStrictEqual } from 'node:util';

// Legacy records require independent verification before they can use an exception.
export const publicActivityEligibility = {
  pham_vi: 'toan_truong',
  trang_thai: { in: ['progress', 'completed'] },
  thong_bao: { some: { loai_thong_bao: 'NOTI-03' } },
} satisfies Prisma.hoat_dongWhereInput;

// Listing a card does not grant access to the underlying image file.
export const publicCardEligibility = {
  ...publicActivityEligibility,
  pham_vi: { in: ['toan_truong', 'khoa', 'khoa_hoc'] },
  trang_thai: { in: ['published', 'pending', 'progress'] },
} satisfies Prisma.hoat_dongWhereInput;

export const publicActivityEvidence = {
  chi_tiet_hoat_dong: true,
  hoat_dong_khoa_hoc: { orderBy: { id_khoa_hoc: 'asc' }, select: { id_khoa_hoc: true } },
  thong_bao: { where: { loai_thong_bao: 'NOTI-03' }, select: { id_yeu_cau_duyet: true, thoi_gian_tao: true } },
  yeu_cau_duyet_hoat_dong: { orderBy: { lan_gui: 'desc' }, take: 1, select: {
    id_yeu_cau_duyet: true, trang_thai: true, thoi_gian_xu_ly: true, anh_chup_ho_so: true,
  } },
} satisfies Prisma.hoat_dongInclude;

export function hasPublicActivityEvidence(activity: Prisma.hoat_dongGetPayload<{ include: typeof publicActivityEvidence }>) {
  const { chi_tiet_hoat_dong: savedDetail, hoat_dong_khoa_hoc, thong_bao, yeu_cau_duyet_hoat_dong, ...row } = activity;
  const review = yeu_cau_duyet_hoat_dong[0];
  if (review?.trang_thai !== 'approved' || !review.thoi_gian_xu_ly || !savedDetail) return false;
  const decisionAt = review.thoi_gian_xu_ly;
  if (!thong_bao.some((event) => event.thoi_gian_tao >= decisionAt &&
    (event.id_yeu_cau_duyet === review.id_yeu_cau_duyet || event.id_yeu_cau_duyet === null))) return false;
  const snapshot = review.anh_chup_ho_so as { row?: unknown; savedDetail?: unknown; cohortIds?: unknown } | null;
  const current = JSON.parse(JSON.stringify({
    row: { ...row, trang_thai: 'draft' }, savedDetail,
    cohortIds: hoat_dong_khoa_hoc.map(({ id_khoa_hoc }) => id_khoa_hoc),
  })) as { row: unknown; savedDetail: unknown; cohortIds: unknown };
  return isDeepStrictEqual(snapshot?.row, current.row) &&
    isDeepStrictEqual(snapshot?.savedDetail, current.savedDetail) &&
    isDeepStrictEqual(snapshot?.cohortIds, current.cohortIds);
}
