import type { Prisma } from '../../generated/prisma/client';

type Officer = {
  vai_tro: { ten_vai_tro: string };
  loai_nguoi_dung: string | null;
  id_khoa: string | null;
  id_phong_ban: string | null;
  trang_thai: string;
};
type ActivityScope = { pham_vi: string | null; id_khoa: string | null };
export const needsActivityReview = (activity: { id_de_xuat: number | null; id_don_vi: number | null; pham_vi: string | null }) =>
  (activity.id_de_xuat === null && activity.id_don_vi === null) || activity.pham_vi !== null;

export function studentActivityScope(student: { id_khoa: string | null; id_khoa_hoc: number | null }): Prisma.hoat_dongWhereInput[] {
  const cohort = student.id_khoa_hoc === null ? [] : [{ hoat_dong_khoa_hoc: { some: { id_khoa_hoc: student.id_khoa_hoc } } }];
  return [
    { pham_vi: null },
    { pham_vi: 'toan_truong' },
    ...(student.id_khoa === null ? [] : [{ pham_vi: 'khoa', id_khoa: student.id_khoa,
      OR: [{ hoat_dong_khoa_hoc: { none: {} } }, ...cohort] }]),
    ...cohort.map((filter) => ({ ...filter, pham_vi: 'khoa_hoc',
      OR: [{ id_khoa: null }, ...(student.id_khoa === null ? [] : [{ id_khoa: student.id_khoa }])] })),
  ];
}

export const facultyReviewPositions = ['truong_khoa', 'pho_khoa'];
export const ctsvDepartmentCode = 'CTSV';
export const departmentReviewPositions = ['truong_phong', 'pho_phong'];
export const usesFacultyReview = (activity: ActivityScope) =>
  activity.pham_vi === 'khoa' || (activity.pham_vi === 'khoa_hoc' && activity.id_khoa !== null);

export function canReviewActivity(officer: Officer, activity: ActivityScope) {
  if (officer.trang_thai !== 'active') return false;
  if (usesFacultyReview(activity)) {
    return officer.vai_tro.ten_vai_tro === 'can_bo_khoa' && facultyReviewPositions.includes(officer.loai_nguoi_dung ?? '') &&
      activity.id_khoa !== null && activity.id_khoa === officer.id_khoa;
  }
  return (activity.pham_vi === 'khoa_hoc' || activity.pham_vi === 'toan_truong') &&
    officer.vai_tro.ten_vai_tro === 'can_bo_chuc_nang' && officer.id_phong_ban === ctsvDepartmentCode &&
    departmentReviewPositions.includes(officer.loai_nguoi_dung ?? '');
}

export function canFinalizeActivity(officer: Officer, activity: ActivityScope) {
  if (activity.pham_vi === 'khoa') return officer.loai_nguoi_dung === 'truong_khoa' && canReviewActivity(officer, activity);
  return officer.loai_nguoi_dung === 'truong_phong' && canReviewActivity(officer, { ...activity, id_khoa: null });
}
