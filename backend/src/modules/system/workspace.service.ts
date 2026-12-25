import { canFinalizeActivity, ctsvDepartmentCode, studentActivityScope } from '../activities/activity-scope';
import { ForbiddenException, Injectable } from '@nestjs/common';
import { activityImageUrl } from '../activities/activity-image';
import { activeAssignment, latestTaskRequest, taskTiming } from '../../common/task-deadline';
import { PrismaService } from '../../prisma/prisma.service';
import { lateRegistrationTestingEnabled } from '../../common/registration-deadline';
import { isStudentRole, AuthService, Principal } from '../auth/auth.service';
import { sessionConfigurationRevision } from '../attendance/attendance.service';

@Injectable()
export class WorkspaceService {
  constructor(private readonly prisma: PrismaService, private readonly auth: AuthService) {}

  async officerStatistics(user: Principal) {
    const faculty = user.role === 'can_bo_khoa';
    if (!faculty && user.role !== 'can_bo_chuc_nang') throw new ForbiddenException();
    const actor = await this.prisma.nguoi_dung.findUnique({
      where: { id_nguoi_dung: user.id },
      select: { trang_thai: true, id_khoa: true, id_phong_ban: true, vai_tro: { select: { ten_vai_tro: true } } },
    });
    if (!actor || actor.trang_thai !== 'active' || actor.vai_tro.ten_vai_tro !== user.role ||
        !(faculty ? actor.id_khoa : actor.id_phong_ban)) throw new ForbiddenException();
    if (!faculty && actor.id_phong_ban === ctsvDepartmentCode) {
      const rows = await this.prisma.$queryRaw<{
        scope: string | null; facultyName: string | null; total: bigint; completed: bigint; approved: bigint;
      }[]>`
        SELECT a.pham_vi AS scope, k.ten_khoa AS facultyName, COUNT(*) AS total,
               COUNT(CASE WHEN a.trang_thai = 'completed' THEN 1 END) AS completed,
               COUNT(CASE WHEN r.trang_thai = 'approved' THEN 1 END) AS approved
        FROM hoat_dong a
        LEFT JOIN khoa k ON k.id_khoa = a.id_khoa AND a.pham_vi = 'khoa'
        LEFT JOIN yeu_cau_duyet_hoat_dong r ON r.id_yeu_cau_duyet = (
          SELECT MAX(h.id_yeu_cau_duyet) FROM yeu_cau_duyet_hoat_dong h WHERE h.id_hoat_dong = a.id_hoat_dong
        )
        GROUP BY a.pham_vi, k.id_khoa, k.ten_khoa`;
      const groups = new Map<string, number>();
      let total = 0;
      let completed = 0;
      for (const row of rows) {
        total += Number(row.total);
        completed += Number(row.completed);
        const label = row.scope === 'toan_truong' ? 'Toàn trường' : row.facultyName || 'Khác';
        if (Number(row.approved)) groups.set(label, (groups.get(label) ?? 0) + Number(row.approved));
      }
      return { total, completed, groups: Array.from(groups, ([label, count]) => ({ label, count })) };
    }
    const [counts] = await this.prisma.$queryRaw<{ school: bigint; unit: bigint; completed: bigint }[]>`
      SELECT COUNT(*) AS school, COUNT(CASE WHEN in_unit THEN 1 END) AS unit,
             COUNT(CASE WHEN in_unit AND status = 'completed' THEN 1 END) AS completed
      FROM (
        SELECT a.trang_thai AS status,
               (u.id_khoa = ${faculty ? actor.id_khoa : null} OR u.id_phong_ban = ${faculty ? null : actor.id_phong_ban}) AS in_unit
        FROM yeu_cau_duyet_hoat_dong r
        JOIN hoat_dong a ON a.id_hoat_dong = r.id_hoat_dong
        JOIN nguoi_dung u ON u.id_nguoi_dung = r.id_nguoi_duyet
        WHERE r.trang_thai = 'approved' AND NOT EXISTS (
          SELECT 1 FROM yeu_cau_duyet_hoat_dong newer
          WHERE newer.id_hoat_dong = r.id_hoat_dong AND newer.id_yeu_cau_duyet > r.id_yeu_cau_duyet
        )
      ) approved`;
    return { school: Number(counts.school), unit: Number(counts.unit), completed: Number(counts.completed) };
  }

  async officerAssignments(user: Principal) {
    if (user.role !== 'can_bo_khoa' && user.role !== 'can_bo_chuc_nang') throw new ForbiddenException();
    return this.personalAssignments(user);
  }

  async personalAssignments(user: Principal) {
    if (user.role === 'admin') throw new ForbiddenException();
    const activities = await this.prisma.hoat_dong.findMany({
      where: {
        trang_thai: { notIn: ['draft', 'pending_approve'] },
        chi_tiet_hoat_dong: { phan_cong_nhiem_vu: { some: { ...activeAssignment, id_nguoi_dung: user.id } } },
      },
      orderBy: [{ chi_tiet_hoat_dong: { thoi_gian_bat_dau: 'desc' } }, { id_hoat_dong: 'desc' }],
      select: {
        id_hoat_dong: true, ten_hoat_dong: true, trang_thai: true, hinh_anh: true, diem_hoat_dong: true,
        chi_tiet_hoat_dong: { select: {
          thoi_gian_bat_dau: true, thoi_gian_ket_thuc: true, dia_diem: true,
          phan_cong_nhiem_vu: {
            where: { ...activeAssignment, id_nguoi_dung: user.id },
            orderBy: { id_phan_cong: 'asc' },
            select: {
              id_phan_cong: true, ten_nhiem_vu: true, mo_ta_nhiem_vu: true, loai_nhiem_vu: true,
              han_nop_minh_chung: true, yeu_cau_nhiem_vu: latestTaskRequest,
              trang_thai: true, thoi_gian_bat_dau: true, thoi_gian_ket_thuc: true,
            },
          },
        } },
      },
    });
    return activities.map(({ id_hoat_dong, ten_hoat_dong, trang_thai, hinh_anh, diem_hoat_dong, chi_tiet_hoat_dong: detail }) => ({
      id: id_hoat_dong, name: ten_hoat_dong, status: trang_thai,
      imageUrl: activityImageUrl(id_hoat_dong, hinh_anh),
      ...(isStudentRole(user.role) && user.type === 'student' && { points: diem_hoat_dong }),
      startAt: detail?.thoi_gian_bat_dau ?? null, endAt: detail?.thoi_gian_ket_thuc ?? null,
      location: detail?.dia_diem ?? null,
      tasks: detail?.phan_cong_nhiem_vu.map((task) => ({
        id: task.id_phan_cong, name: task.ten_nhiem_vu, description: task.mo_ta_nhiem_vu,
        type: task.loai_nhiem_vu, status: task.trang_thai,
        ...taskTiming(detail, trang_thai, task, user.id),
        startAt: task.thoi_gian_bat_dau, endAt: task.thoi_gian_ket_thuc,
      })) ?? [],
    }));
  }

  async updatePhone(user: Principal, phone: string | null) {
    return this.prisma.runInTransaction(async (tx) => {
      await this.auth.lockForWrite(tx, user, user.role);
      const updated = await tx.nguoi_dung.update({
        where: { id_nguoi_dung: user.id }, data: { so_dien_thoai: phone }, select: { so_dien_thoai: true },
      });
      return { phone: updated.so_dien_thoai };
    });
  }

  async notifications(userId: number) {
    const where = { id_nguoi_dung: userId };
    const [rows, unread] = await Promise.all([
      this.prisma.nguoi_nhan_thong_bao.findMany({ where, orderBy: { id_thong_bao: 'desc' }, take: 10,
        select: { da_doc: true, thong_bao: { select: { id_thong_bao: true, id_hoat_dong: true, id_yeu_cau_duyet: true, loai_thong_bao: true, tieu_de: true, noi_dung: true, thoi_gian_tao: true } } },
      }),
      this.prisma.nguoi_nhan_thong_bao.count({ where: { ...where, da_doc: false } }),
    ]);
    return { items: rows.map((row) => ({ id: row.thong_bao.id_thong_bao, activityId: row.thong_bao.id_hoat_dong, reviewId: row.thong_bao.id_yeu_cau_duyet, type: row.thong_bao.loai_thong_bao, title: row.thong_bao.tieu_de, content: row.thong_bao.noi_dung, createdAt: row.thong_bao.thoi_gian_tao.toISOString(), read: row.da_doc })), unread };
  }

  async markNotificationsRead(user: Principal, notificationId?: number) {
    return this.prisma.runInTransaction(async (tx) => {
      await this.auth.lockForWrite(tx, user, user.role);
      await tx.nguoi_nhan_thong_bao.updateMany({
        where: { id_nguoi_dung: user.id, ...(notificationId !== undefined && { id_thong_bao: notificationId }), da_doc: false },
        data: { da_doc: true, thoi_gian_doc: new Date() },
      });
      return { success: true };
    });
  }

  async read(user: Principal, includeAccounts = true) {
    const actor = await this.prisma.nguoi_dung.findUniqueOrThrow({
      where: { id_nguoi_dung: user.id }, select: {
        id_khoa: true, id_khoa_hoc: true, id_phong_ban: true, loai_nguoi_dung: true, trang_thai: true,
        phong_ban: { select: { ten_phong_ban: true } },
        vai_tro: { select: { ten_vai_tro: true } },
      },
    });
    const officer = user.role === 'can_bo_khoa' || user.role === 'can_bo_chuc_nang';
    const authorizedOfficerScope = user.role === 'can_bo_khoa' && canFinalizeActivity(actor, { pham_vi: 'khoa', id_khoa: actor.id_khoa })
      ? [{ pham_vi: 'khoa', id_khoa: actor.id_khoa }]
      : user.role === 'can_bo_chuc_nang' && canFinalizeActivity(actor, { pham_vi: 'toan_truong', id_khoa: null })
        ? [{ pham_vi: { in: ['khoa_hoc', 'toan_truong'] } }] : [];
    const records = await this.prisma.hoat_dong.findMany({
      where: {
        ...(officer && { AND: [{ trang_thai: { in: ['pending_completed', 'completed'] }, OR: authorizedOfficerScope }] }),
        ...(isStudentRole(user.role) && { AND: [{ OR: [
          ...(user.type === 'student' ? studentActivityScope(actor) : [{ pham_vi: null }]),
          { yeu_cau_duyet_hoat_dong: { none: {} }, dang_ky_hoat_dong: { some: { id_nguoi_dung: user.id } } },
        ] }] }),
        OR: [{ trang_thai: { in: ['published', 'pending', 'progress', 'pending_completed', 'pending_issues', 'completed', 'cancelled', 'issues'] } }, ...(user.role === 'staff' ? [{ id_nguoi_tao: user.id }] : [])],
      },
      orderBy: [{ chi_tiet_hoat_dong: { thoi_gian_bat_dau: 'desc' } }, { id_hoat_dong: 'desc' }],
      select: {
        id_hoat_dong: true, id_nguoi_tao: true, ten_hoat_dong: true, mo_ta: true, trang_thai: true, gioi_han_dang_ky: true, diem_hoat_dong: true, hinh_anh: true,
        id_de_xuat: true, id_don_vi: true, pham_vi: true,
        yeu_cau_duyet_hoat_dong: { orderBy: { lan_gui: 'desc' }, take: 1, select: {
          id_yeu_cau_duyet: true, trang_thai: true, ly_do_tu_choi: true, lan_gui: true, thoi_gian_gui: true,
        } },
        _count: { select: { dang_ky_hoat_dong: true } },
        dang_ky_hoat_dong: { where: { id_nguoi_dung: user.id }, select: {
          trang_thai: true, ket_qua_diem_danh: { select: { id_phien_diem_danh: true } },
        } },
        chi_tiet_hoat_dong: { select: {
          thoi_gian_bat_dau: true, thoi_gian_ket_thuc: true, dia_diem: true, ghi_chu_dia_diem: true, yeu_cau_check_out: true,
          vi_do: true, kinh_do: true,
          phien_diem_danh: { select: { id_phien_diem_danh: true, loai_diem_danh: true, trang_thai: true, thoi_gian_bat_dau: true, thoi_gian_ket_thuc: true, ban_kinh_cho_phep: true } },
          phan_cong_nhiem_vu: { where: { OR: [{ ...activeAssignment, id_nguoi_dung: user.id }, ...(user.role === 'staff' ? [{ chi_tiet_hoat_dong: { hoat_dong: { id_nguoi_tao: user.id } } }] : [])] }, select: {
            id_phan_cong: true, id_nguoi_dung: true, ten_nhiem_vu: true, mo_ta_nhiem_vu: true, loai_nhiem_vu: true, trang_thai: true,
            han_nop_minh_chung: true, yeu_cau_nhiem_vu: latestTaskRequest,
            thoi_gian_bat_dau: true, thoi_gian_ket_thuc: true, nguoi_dung: { select: { ho_ten: true, ten_dang_nhap: true } },
          } },
        } },
      },
    });
    const notifications = await this.prisma.nguoi_nhan_thong_bao.findMany({
      where: { id_nguoi_dung: user.id },
      orderBy: { id_thong_bao: 'desc' },
      select: { da_doc: true, thong_bao: { select: { id_thong_bao: true, id_hoat_dong: true, id_yeu_cau_duyet: true, tieu_de: true, noi_dung: true, thoi_gian_tao: true } } },
    });
    const evidence = await this.prisma.minh_chung_hoat_dong.findMany({
      where: { id_nguoi_nop: user.id }, orderBy: { id_minh_chung: 'desc' },
      select: { id_minh_chung: true, ten_hoat_dong: true, mo_ta: true, diem_de_xuat: true, don_vi_to_chuc: true, ngay_tham_gia: true, trang_thai: true, ly_do_tu_choi: true, diem_minh_chung: { select: { so_diem: true } } },
    });
    return {
      serverTime: new Date().toISOString(),
      lateRegistrationTesting: lateRegistrationTestingEnabled(),
      user: { ...user, departmentName: actor.phong_ban?.ten_phong_ban ?? null },
      accounts: includeAccounts && user.role === 'admin' ? await this.prisma.nguoi_dung.findMany({ where: { vai_tro: { ten_vai_tro: { not: 'admin' } } }, select: { id_nguoi_dung: true, ten_dang_nhap: true, ho_ten: true, email: true, trang_thai: true, vai_tro: { select: { ten_vai_tro: true } } }, orderBy: { id_nguoi_dung: 'asc' } }) : [],
      activities: records.filter((row) => row.trang_thai !== 'cancelled' ||
        row.yeu_cau_duyet_hoat_dong[0]?.trang_thai !== 'rejected').map((row) => ({
        imageUrl: activityImageUrl(row.id_hoat_dong, row.hinh_anh),
        ...(isStudentRole(user.role) && user.type === 'student' && { scope: row.pham_vi }),
        id: row.id_hoat_dong, name: row.ten_hoat_dong, status: row.trang_thai, ownerId: user.role === 'staff' ? row.id_nguoi_tao : undefined, description: row.mo_ta,
        reviewedInternal: row.yeu_cau_duyet_hoat_dong.length > 0,
        ...(officer && row.yeu_cau_duyet_hoat_dong[0]?.trang_thai === 'approved' && {
          reviewSubmission: { attempt: row.yeu_cau_duyet_hoat_dong[0].lan_gui, sentAt: row.yeu_cau_duyet_hoat_dong[0].thoi_gian_gui.toISOString() },
        }),
        ...(user.role === 'staff' && row.id_nguoi_tao === user.id && {
          reviewStatus: row.yeu_cau_duyet_hoat_dong[0]?.trang_thai ?? null,
          reviewId: row.yeu_cau_duyet_hoat_dong[0]?.id_yeu_cau_duyet ?? null,
          reviewReason: row.yeu_cau_duyet_hoat_dong[0]?.ly_do_tu_choi ?? null,
          external: row.id_de_xuat !== null,
        }),
        startAt: row.chi_tiet_hoat_dong?.thoi_gian_bat_dau.toISOString() ?? null,
        endAt: row.chi_tiet_hoat_dong?.thoi_gian_ket_thuc.toISOString() ?? null,
        location: row.chi_tiet_hoat_dong?.dia_diem, locationNote: row.chi_tiet_hoat_dong?.ghi_chu_dia_diem, requiresCheckout: row.chi_tiet_hoat_dong?.yeu_cau_check_out ?? false,
        capacity: row.gioi_han_dang_ky, registrations: row._count.dang_ky_hoat_dong,
        points: row.diem_hoat_dong, registrationStatus: row.dang_ky_hoat_dong[0]?.trang_thai ?? null,
        ...(isStudentRole(user.role) && row.dang_ky_hoat_dong[0]?.trang_thai === 'registered' &&
          row.chi_tiet_hoat_dong?.vi_do != null && row.chi_tiet_hoat_dong.kinh_do != null && {
            attendanceLocation: { latitude: Number(row.chi_tiet_hoat_dong.vi_do), longitude: Number(row.chi_tiet_hoat_dong.kinh_do) },
          }),
        awardedPoints: row.trang_thai === 'completed' && row.dang_ky_hoat_dong[0]?.trang_thai === 'completed' ? row.diem_hoat_dong : 0,
        sessions: row.chi_tiet_hoat_dong?.phien_diem_danh.map((session) => ({
          id: session.id_phien_diem_danh, type: session.loai_diem_danh, status: session.trang_thai,
          startAt: session.thoi_gian_bat_dau.toISOString(), endAt: session.thoi_gian_ket_thuc.toISOString(),
          ...(isStudentRole(user.role) && { attended: row.dang_ky_hoat_dong[0]?.ket_qua_diem_danh.some((result) =>
            result.id_phien_diem_danh === session.id_phien_diem_danh) ?? false }),
          ...((user.role === 'staff' || (isStudentRole(user.role) && row.dang_ky_hoat_dong[0]?.trang_thai === 'registered')) &&
            { radius: session.ban_kinh_cho_phep }),
          ...(user.role === 'staff' && { revision: sessionConfigurationRevision(session) }),
        })) ?? [],
        assignments: row.chi_tiet_hoat_dong?.phan_cong_nhiem_vu.map((task) => ({
          id: task.id_phan_cong, name: task.ten_nhiem_vu, type: task.loai_nhiem_vu, assignee: task.nguoi_dung.ho_ten,
          ...(user.role === 'staff' && row.id_nguoi_tao === user.id && { assigneeCode: task.nguoi_dung.ten_dang_nhap }),
          status: task.trang_thai, mine: task.id_nguoi_dung === user.id,
          ...taskTiming(row.chi_tiet_hoat_dong!, row.trang_thai, task, user.id, user.role === 'staff' && row.id_nguoi_tao === user.id),
          description: task.mo_ta_nhiem_vu, startAt: task.thoi_gian_bat_dau?.toISOString() ?? null, endAt: task.thoi_gian_ket_thuc?.toISOString() ?? null,
        })) ?? [],
        tasks: ['draft', 'pending_approve'].includes(row.trang_thai) ? [] : row.chi_tiet_hoat_dong?.phan_cong_nhiem_vu.filter((task) => task.id_nguoi_dung === user.id).map((task) => ({
          id: task.id_phan_cong, name: task.ten_nhiem_vu, status: task.trang_thai,
          description: task.mo_ta_nhiem_vu, type: task.loai_nhiem_vu,
          ...taskTiming(row.chi_tiet_hoat_dong!, row.trang_thai, task, user.id),
          startAt: task.thoi_gian_bat_dau?.toISOString() ?? null, endAt: task.thoi_gian_ket_thuc?.toISOString() ?? null,
        })) ?? [],
      })),
      notifications: notifications.map((row) => ({ id: row.thong_bao.id_thong_bao, activityId: row.thong_bao.id_hoat_dong, reviewId: row.thong_bao.id_yeu_cau_duyet, title: row.thong_bao.tieu_de, content: row.thong_bao.noi_dung, createdAt: row.thong_bao.thoi_gian_tao.toISOString(), read: row.da_doc })),
      evidence: evidence.map((row) => ({ id: row.id_minh_chung, name: row.ten_hoat_dong, description: row.mo_ta, proposedPoints: row.diem_de_xuat, organization: row.don_vi_to_chuc, date: row.ngay_tham_gia?.toISOString().slice(0, 10) ?? null, status: row.trang_thai, reason: row.ly_do_tu_choi, points: row.trang_thai === 'approved' ? row.diem_minh_chung?.so_diem ?? 0 : 0 })),
    };
  }
}
