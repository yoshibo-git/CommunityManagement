import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService, type TransactionContext } from '../../prisma/prisma.service';
import { AuthService, Principal } from '../auth/auth.service';

export type SessionConfiguration = {
  type: 'check_in' | 'check_out'; startAt: string; endAt: string; radius: number;
};
export type AttendanceLocation = { latitude: number; longitude: number; accuracy: number; timestamp: number };
export const sessionConfigurationRevision = (session: {
  id_phien_diem_danh: number; thoi_gian_bat_dau: Date; thoi_gian_ket_thuc: Date; ban_kinh_cho_phep: number | null;
}) => createHash('sha256').update(JSON.stringify([
  session.id_phien_diem_danh, session.thoi_gian_bat_dau, session.thoi_gian_ket_thuc, session.ban_kinh_cho_phep,
])).digest('hex');

@Injectable()
export class AttendanceService {
  constructor(private readonly prisma: PrismaService, private readonly auth: AuthService) {}

  private async readAttendanceTestActivity(user: Principal, id: number) {
    if (process.env.NODE_ENV !== 'development' || user.role !== 'user' || user.type !== 'student') throw new ForbiddenException();
    if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) throw new BadRequestException();
    const activity = await this.prisma.hoat_dong.findFirst({
      where: {
        id_hoat_dong: id, trang_thai: { in: ['published', 'pending', 'progress'] },
        dang_ky_hoat_dong: { some: { id_nguoi_dung: user.id, trang_thai: 'registered' } },
      },
      select: { chi_tiet_hoat_dong: { select: {
        vi_do: true, kinh_do: true,
        phien_diem_danh: { select: { loai_diem_danh: true, trang_thai: true, ban_kinh_cho_phep: true } },
      } } },
    });
    if (!activity) throw new NotFoundException();
    return activity.chi_tiet_hoat_dong;
  }

  async verifyTestFace(user: Principal, id: number, image: Buffer) {
    await this.readAttendanceTestActivity(user, id);
    return this.auth.verifyAttendanceTestFace(user, image);
  }

  async verifyTestLocation(user: Principal, id: number, location: AttendanceLocation) {
    const detail = await this.readAttendanceTestActivity(user, id);
    if (detail?.vi_do == null || detail.kinh_do == null) {
      throw new BadRequestException({ code: 'LOCATION_NOT_SET', message: 'Hoạt động chưa có vị trí ghim trên bản đồ.' });
    }
    const elapsed = Date.now() - location.timestamp;
    if (elapsed < 0 || elapsed > 120000 || location.accuracy > 100) {
      throw new BadRequestException({ code: 'GPS_INVALID', message: 'Vị trí đã hết hạn hoặc độ chính xác GPS vượt quá 100 m. Vui lòng quét lại.' });
    }
    const session = detail.phien_diem_danh.find((item) => item.trang_thai === 'open') ??
      detail.phien_diem_danh.find((item) => item.loai_diem_danh === 'check_in');
    const radius = session?.ban_kinh_cho_phep ?? 100;
    const radians = (angle: number) => angle * Math.PI / 180;
    const lat = Number(detail.vi_do);
    const lng = Number(detail.kinh_do);
    const halfChord = Math.sin(radians(location.latitude - lat) / 2) ** 2 +
      Math.cos(radians(lat)) * Math.cos(radians(location.latitude)) * Math.sin(radians(location.longitude - lng) / 2) ** 2;
    const distance = 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(halfChord)));
    if (distance > radius) {
      throw new BadRequestException({ code: 'GPS_OUT_OF_RANGE', message: `Bạn đang ở ngoài bán kính điểm danh ${radius} m.` });
    }
    return { verified: true };
  }

  async readResults(user: Principal, id: number) {
    if (user.role !== 'staff') throw new ForbiddenException();
    if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) throw new BadRequestException();

    const activity = await this.prisma.hoat_dong.findFirst({
      where: { id_hoat_dong: id, trang_thai: { in: ['progress', 'pending_issues', 'issues', 'pending_completed', 'completed', 'cancelled'] } },
      select: { dang_ky_hoat_dong: {
        orderBy: { nguoi_dung: { ten_dang_nhap: 'asc' } },
        select: {
          nguoi_dung: { select: { ten_dang_nhap: true, ho_ten: true, khoa: { select: { ten_khoa: true } } } },
          ket_qua_diem_danh: {
            where: { phien_diem_danh: { chi_tiet_hoat_dong: { id_hoat_dong: id } } },
            select: { phien_diem_danh: { select: { loai_diem_danh: true } } },
          },
        },
      } },
    });
    if (!activity) throw new NotFoundException();
    return { items: activity.dang_ky_hoat_dong.map(({ nguoi_dung: student, ket_qua_diem_danh: results }) => ({
      username: student.ten_dang_nhap,
      name: student.ho_ten,
      faculty: student.khoa?.ten_khoa ?? null,
      checkIn: results.some(({ phien_diem_danh }) => phien_diem_danh.loai_diem_danh === 'check_in'),
      checkOut: results.some(({ phien_diem_danh }) => phien_diem_danh.loai_diem_danh === 'check_out'),
    })) };
  }

  private async lockConfigurableActivity(tx: TransactionContext, user: Principal, id: number) {
    if (user.role !== 'staff') throw new ForbiddenException();
    if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) throw new BadRequestException();
    await this.auth.lockForWrite(tx, user, 'staff');
    await tx.$queryRaw`SELECT id_hoat_dong FROM hoat_dong WHERE id_hoat_dong = ${id} FOR UPDATE`;
    const activity = await tx.hoat_dong.findUnique({
      where: { id_hoat_dong: id },
      select: { trang_thai: true, id_nguoi_tao: true, chi_tiet_hoat_dong: { select: {
        id_chi_tiet_hoat_dong: true, thoi_gian_bat_dau: true, thoi_gian_ket_thuc: true, vi_do: true, kinh_do: true,
      } } },
    });
    if (!activity) throw new NotFoundException();
    const detail = activity.chi_tiet_hoat_dong;
    const now = Date.now();
    const upcoming = activity.trang_thai === 'published' || activity.trang_thai === 'pending';
    if (upcoming && activity.id_nguoi_tao !== user.id) throw new ForbiddenException();
    const inAllowedWindow = detail && (upcoming
      ? now < detail.thoi_gian_bat_dau.getTime()
      : activity.trang_thai === 'progress' && now >= detail.thoi_gian_bat_dau.getTime() && now < detail.thoi_gian_ket_thuc.getTime());
    if (!detail || !inAllowedWindow) {
      throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Chỉ cấu hình phiên cho hoạt động sắp diễn ra hoặc đang diễn ra.' });
    }
    await tx.$queryRaw`SELECT id_chi_tiet_hoat_dong FROM chi_tiet_hoat_dong WHERE id_chi_tiet_hoat_dong = ${detail.id_chi_tiet_hoat_dong} FOR UPDATE`;
    return detail;
  }

  async configure(user: Principal, id: number, config: SessionConfiguration, revision?: string) {
    const start = new Date(config.startAt);
    const end = new Date(config.endAt);
    return this.prisma.runInTransaction(async (tx) => {
      const detail = await this.lockConfigurableActivity(tx, user, id);
      if (detail.vi_do == null || detail.kinh_do == null) {
        throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Hoạt động chưa có vị trí ghim trên bản đồ.' });
      }
      const checkIn = config.type === 'check_in';
      const hours = 2 * 60 * 60 * 1000;
      const minStart = detail.thoi_gian_bat_dau.getTime() - (checkIn ? hours : 0);
      const maxEnd = detail.thoi_gian_ket_thuc.getTime() + (checkIn ? 0 : hours);
      if (!(end.getTime() - start.getTime() >= 5 * 60 * 1000 && start.getTime() >= minStart && end.getTime() <= maxEnd)) {
        throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Phiên phải dài ít nhất 5 phút và đúng khung giờ của hoạt động.' });
      }
      const where = { id_chi_tiet_hoat_dong: detail.id_chi_tiet_hoat_dong };
      const existing = await tx.phien_diem_danh.findMany({ where });
      const current = existing.find((session) => session.loai_diem_danh === config.type);
      if (revision !== undefined && (!current || current.trang_thai !== 'scheduled' ||
        current.thoi_gian_bat_dau.getTime() <= Date.now() || sessionConfigurationRevision(current) !== revision)) {
        throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Phiên đã thay đổi hoặc không thể chỉnh sửa. Vui lòng tải lại.' });
      }
      if (revision === undefined && current) {
        throw new ConflictException({ code: 'DUPLICATE', message: 'Loại phiên này đã được cấu hình.' });
      }
      if (existing.some((session) => session !== current && session.thoi_gian_bat_dau < end && start < session.thoi_gian_ket_thuc)) {
        throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Khung giờ Check-in và Check-out không được trùng nhau.' });
      }
      if (start.getTime() <= Date.now()) {
        throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Giờ bắt đầu phiên phải nằm trong tương lai.' });
      }
      const data = {
        thoi_gian_bat_dau: start, thoi_gian_ket_thuc: end, yeu_cau_gps: true,
        vi_do: detail.vi_do, kinh_do: detail.kinh_do, ban_kinh_cho_phep: config.radius,
      };
      const select = { id_phien_diem_danh: true, trang_thai: true } as const;
      const session = current
        ? await tx.phien_diem_danh.update({ where: { id_phien_diem_danh: current.id_phien_diem_danh }, data, select })
        : await tx.phien_diem_danh.create({ data: { ...where, ...data, loai_diem_danh: config.type, trang_thai: 'scheduled' }, select });
      return { id: session.id_phien_diem_danh, status: session.trang_thai };
    });
  }

  async cancelConfiguration(user: Principal, id: number, type: SessionConfiguration['type'], revision: string) {
    return this.prisma.runInTransaction(async (tx) => {
      const detail = await this.lockConfigurableActivity(tx, user, id);
      const session = await tx.phien_diem_danh.findFirst({
        where: { id_chi_tiet_hoat_dong: detail.id_chi_tiet_hoat_dong, loai_diem_danh: type },
      });
      const conflict = () => new ConflictException({ code: 'STATE_CONFLICT', message: 'Chỉ hủy được phiên chưa bắt đầu và chưa có kết quả điểm danh. Vui lòng tải lại nếu phiên đã thay đổi.' });
      if (!session || sessionConfigurationRevision(session) !== revision) throw conflict();
      const result = await tx.phien_diem_danh.deleteMany({
        where: {
          id_phien_diem_danh: session.id_phien_diem_danh, trang_thai: 'scheduled',
          thoi_gian_bat_dau: { gt: new Date() }, ket_qua_diem_danh: { none: {} },
        },
      });
      if (result.count !== 1) throw conflict();
      return { success: true };
    });
  }
}
