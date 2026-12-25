import { activeAssignment } from '../../common/task-deadline';
import { studentActivityScope } from '../activities/activity-scope';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { beforeRegistrationDeadline, lateRegistrationTestingEnabled } from '../../common/registration-deadline';
import { PrismaService } from '../../prisma/prisma.service';
import { isStudentRole, AuthService, Principal } from '../auth/auth.service';

@Injectable()
export class RegistrationsService {
  constructor(private readonly prisma: PrismaService, private readonly auth: AuthService) {}

  async list(principal: Principal, activityId: number, page: number) {
    if (principal.role !== 'staff') throw new ForbiddenException();
    if (!Number.isSafeInteger(activityId) || activityId < 1 || activityId > 4294967295 ||
      !Number.isSafeInteger(page) || page < 1 || page > 10000000) throw new BadRequestException();
    const activity = await this.prisma.hoat_dong.findFirst({
      where: { id_hoat_dong: activityId, id_nguoi_tao: principal.id, trang_thai: { notIn: ['draft', 'pending_approve'] } },
      select: {
        _count: { select: { dang_ky_hoat_dong: true } },
        dang_ky_hoat_dong: {
          orderBy: { id_dang_ky: 'asc' }, skip: (page - 1) * 10, take: 10,
          select: {
            nguoi_dung: { select: { ten_dang_nhap: true, ho_ten: true, khoa: { select: { ten_khoa: true } } } },
            ket_qua_diem_danh: {
              where: { phien_diem_danh: { chi_tiet_hoat_dong: { id_hoat_dong: activityId } } },
              select: { phien_diem_danh: { select: { loai_diem_danh: true } } },
            },
          },
        },
      },
    });
    if (!activity) throw new NotFoundException();
    return {
      total: activity._count.dang_ky_hoat_dong,
      items: activity.dang_ky_hoat_dong.map(({ nguoi_dung, ket_qua_diem_danh: results }) => ({
        username: nguoi_dung.ten_dang_nhap, name: nguoi_dung.ho_ten, faculty: nguoi_dung.khoa?.ten_khoa ?? null,
        checkIn: results.some(({ phien_diem_danh }) => phien_diem_danh.loai_diem_danh === 'check_in'),
        checkOut: results.some(({ phien_diem_danh }) => phien_diem_danh.loai_diem_danh === 'check_out'),
      })),
    };
  }

  async unregister(principal: Principal, activityId: number) {
    if (!isStudentRole(principal.role)) throw new ForbiddenException();
    if (!Number.isSafeInteger(activityId) || activityId < 1 || activityId > 4294967295) throw new BadRequestException();
    return this.prisma.runInTransaction(async (tx) => {
      const user = await this.auth.lockForWrite(tx, principal, principal.role);
      if (user.loai_nguoi_dung !== 'student') throw new ForbiddenException();
      await tx.$queryRaw`SELECT id_hoat_dong FROM hoat_dong WHERE id_hoat_dong = ${activityId} FOR UPDATE`;
      const activity = await tx.hoat_dong.findUnique({
        where: { id_hoat_dong: activityId },
        select: { trang_thai: true, chi_tiet_hoat_dong: { select: { thoi_gian_bat_dau: true } } },
      });
      if (!activity) throw new NotFoundException();
      if (activity.trang_thai !== 'published' || !activity.chi_tiet_hoat_dong ||
        !beforeRegistrationDeadline(activity.chi_tiet_hoat_dong.thoi_gian_bat_dau)) {
        throw new ConflictException({ code: 'DEADLINE_PASSED', message: 'Hoạt động đã qua hạn hủy đăng ký.' });
      }
      const result = await tx.dang_ky_hoat_dong.deleteMany({
        where: {
          id_hoat_dong: activityId, id_nguoi_dung: principal.id, trang_thai: 'registered',
          ket_qua_diem_danh: { none: {} },
        },
      });
      if (result.count !== 1) throw new ConflictException({
        code: 'STATE_CONFLICT', message: 'Không có đăng ký hợp lệ để hủy hoặc bạn đã điểm danh.',
      });
      return { success: true };
    });
  }

  async register(principal: Principal, activityId: number) {
    if (!isStudentRole(principal.role)) throw new ForbiddenException();
    if (!Number.isSafeInteger(activityId) || activityId < 1 || activityId > 4294967295) throw new BadRequestException();

    return this.prisma.runInTransaction(async (tx) => {
      const user = await this.auth.lockForWrite(tx, principal, principal.role);
      if (user.loai_nguoi_dung !== 'student') throw new ForbiddenException();

      await tx.$queryRaw`SELECT id_hoat_dong FROM hoat_dong WHERE id_hoat_dong = ${activityId} FOR UPDATE`;
      const activity = await tx.hoat_dong.findFirst({
        where: { id_hoat_dong: activityId, OR: studentActivityScope(user) },
        select: {
          trang_thai: true, gioi_han_dang_ky: true,
          chi_tiet_hoat_dong: { select: {
            thoi_gian_bat_dau: true,
            thoi_gian_ket_thuc: true,
            phan_cong_nhiem_vu: { where: { ...activeAssignment, id_nguoi_dung: principal.id }, select: { id_phan_cong: true }, take: 1 },
          } },
        },
      });
      if (!activity) throw new NotFoundException();
      const detail = activity.chi_tiet_hoat_dong;
      const now = Date.now();
      const lateRegistration = lateRegistrationTestingEnabled() && !!detail && now < detail.thoi_gian_ket_thuc.getTime() &&
        ['published', 'pending', 'progress'].includes(activity.trang_thai);
      if (!detail || (activity.trang_thai !== 'published' && !lateRegistration)) {
        throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Hoạt động đã đóng đăng ký hoặc chưa mở đăng ký.' });
      }
      if (detail.phan_cong_nhiem_vu.length) throw new ForbiddenException();

      const registration = { id_hoat_dong: activityId, id_nguoi_dung: principal.id };
      if (await tx.dang_ky_hoat_dong.findUnique({ where: { id_nguoi_dung_id_hoat_dong: registration }, select: { id_dang_ky: true } })) {
        throw new ConflictException({ code: 'DUPLICATE', message: 'Bạn đã đăng ký hoạt động này.' });
      }
      if (activity.gioi_han_dang_ky !== null &&
        await tx.dang_ky_hoat_dong.count({ where: { id_hoat_dong: activityId } }) >= activity.gioi_han_dang_ky) {
        throw new ConflictException({ code: 'CAPACITY_FULL', message: 'Hoạt động đã hết chỗ đăng ký.' });
      }
      if (!lateRegistration && !beforeRegistrationDeadline(detail.thoi_gian_bat_dau, now)) {
        throw new ConflictException({ code: 'DEADLINE_PASSED', message: 'Hoạt động đã hết thời gian đăng ký.' });
      }
      const created = await tx.dang_ky_hoat_dong.create({
        data: { ...registration, trang_thai: 'registered' }, select: { id_dang_ky: true },
      });
      return { id: created.id_dang_ky };
    });
  }
}
