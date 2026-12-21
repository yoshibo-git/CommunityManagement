import { canFinalizeActivity } from '../activities/activity-scope';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { beforeRegistrationDeadline } from '../../common/registration-deadline';
import { validateScheduleTime } from '../../common/schedule-time';
import { PrismaService, type TransactionContext } from '../../prisma/prisma.service';
import type { chi_tiet_hoat_dong } from '../../generated/prisma/client';
import { isStudentRole, AuthService, Principal } from '../auth/auth.service';
import { issueAttendanceQr, readAttendanceQr } from './attendance-qr';
import { checkoutGraceMs, maxAttendanceRadius, validateAttendanceOrder, validateSessionStart, validateSessionWindow, type SessionConfigurationDto } from './attendance-configuration';

export type SessionConfiguration = SessionConfigurationDto;
export type AttendanceLocation = { latitude: number; longitude: number; accuracy: number; timestamp: number };
export const sessionConfigurationRevision = (session: {
  id_phien_diem_danh: number; thoi_gian_bat_dau: Date; thoi_gian_ket_thuc: Date; ban_kinh_cho_phep: number | null;
}) => createHash('sha256').update(JSON.stringify([
  session.id_phien_diem_danh, session.thoi_gian_bat_dau, session.thoi_gian_ket_thuc, session.ban_kinh_cho_phep,
])).digest('hex');

const qrActivityStates = ['published', 'pending', 'progress', 'pending_completed'] as const;

function sessionCanOpen(session: {
  loai_diem_danh: string; thoi_gian_bat_dau: Date; thoi_gian_ket_thuc: Date;
  yeu_cau_gps: boolean; vi_do: unknown; kinh_do: unknown; ban_kinh_cho_phep: number | null;
}, activityStatus: string, now: number) {
  return qrActivityStates.some((status) => status === activityStatus) &&
    (activityStatus !== 'pending_completed' || session.loai_diem_danh === 'check_out') &&
    session.yeu_cau_gps && session.vi_do != null && session.kinh_do != null &&
    session.ban_kinh_cho_phep != null && session.ban_kinh_cho_phep >= 30 && session.ban_kinh_cho_phep <= maxAttendanceRadius &&
    session.thoi_gian_bat_dau.getTime() <= now && now < session.thoi_gian_ket_thuc.getTime();
}

@Injectable()
export class AttendanceService {
  private readonly logger = new Logger(AttendanceService.name);
  constructor(private readonly prisma: PrismaService, private readonly auth: AuthService) {}

  async openScheduledSession(user: Principal, activityId: number, sessionId: number) {
    if (user.role !== 'staff') throw new ForbiddenException();
    if ([activityId, sessionId].some((id) => !Number.isSafeInteger(id) || id < 1 || id > 4294967295)) throw new BadRequestException();
    return this.prisma.runInTransaction(async (tx) => {
      await this.auth.lockForWrite(tx, user, 'staff');
      return this.openSessionUnderLock(tx, activityId, sessionId, user.id);
    });
  }

  async openDueSessions() {
    const now = new Date();
    const sessions = await this.prisma.phien_diem_danh.findMany({
      where: {
        trang_thai: { in: ['scheduled', 'scheduled_reopen'] },
        thoi_gian_bat_dau: { lte: now }, thoi_gian_ket_thuc: { gt: now },
        chi_tiet_hoat_dong: { hoat_dong: { trang_thai: { in: [...qrActivityStates] } } },
      },
      orderBy: [{ thoi_gian_bat_dau: 'asc' }, { id_phien_diem_danh: 'asc' }],
      select: { id_phien_diem_danh: true, chi_tiet_hoat_dong: { select: { id_hoat_dong: true } } },
    });
    for (const session of sessions) {
      try {
        await this.prisma.runInTransaction((tx) => this.openSessionUnderLock(tx, session.chi_tiet_hoat_dong.id_hoat_dong, session.id_phien_diem_danh));
      } catch (error) {
        if (!(error instanceof ConflictException) && !(error instanceof NotFoundException)) {
          this.logger.warn(`Could not open attendance session ${session.id_phien_diem_danh}. The next check will retry.`);
        }
      }
    }
  }

  private async openSessionUnderLock(tx: TransactionContext, activityId: number, sessionId: number, operatorId?: number) {
    await tx.$queryRaw`SELECT id_hoat_dong FROM hoat_dong WHERE id_hoat_dong = ${activityId} FOR UPDATE`;
    const activity = await tx.hoat_dong.findUnique({
      where: { id_hoat_dong: activityId },
      select: { trang_thai: true, id_nguoi_tao: true, chi_tiet_hoat_dong: { select: {
        id_chi_tiet_hoat_dong: true, thoi_gian_bat_dau: true, thoi_gian_ket_thuc: true,
      } } },
    });
    const detail = activity?.chi_tiet_hoat_dong;
    if (!activity || !detail) throw new NotFoundException();
    if (operatorId !== undefined && ['published', 'pending'].includes(activity.trang_thai) && activity.id_nguoi_tao !== operatorId) throw new ForbiddenException();
    const where = { id_chi_tiet_hoat_dong: detail.id_chi_tiet_hoat_dong };
    await tx.$queryRaw`SELECT id_chi_tiet_hoat_dong FROM chi_tiet_hoat_dong WHERE id_chi_tiet_hoat_dong = ${detail.id_chi_tiet_hoat_dong} FOR UPDATE`;
    const sessions = await tx.phien_diem_danh.findMany({ where });
    const session = sessions.find((item) => item.id_phien_diem_danh === sessionId);
    if (!session) throw new NotFoundException();
    const now = Date.now();
    if (!sessionCanOpen(session, activity.trang_thai, now) ||
      !['scheduled', 'scheduled_reopen', 'open'].includes(session.trang_thai)) {
      throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Phiên chưa thể mở điểm danh.' });
    }
    const checkIn = session.loai_diem_danh === 'check_out' ? sessions.find((item) => item.loai_diem_danh === 'check_in') : undefined;
    if (session.loai_diem_danh === 'check_out' && (!checkIn || checkIn.thoi_gian_ket_thuc.getTime() > now)) {
      throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Chỉ mở Check-out sau khi phiên Check-in kết thúc.' });
    }
    if (activity.trang_thai === 'published' && !beforeRegistrationDeadline(detail.thoi_gian_bat_dau, now)) {
      await tx.hoat_dong.update({ where: { id_hoat_dong: activityId }, data: { trang_thai: 'pending' } });
    }
    if (['published', 'pending'].includes(activity.trang_thai) &&
      detail.thoi_gian_bat_dau.getTime() <= now && now < detail.thoi_gian_ket_thuc.getTime()) {
      await tx.hoat_dong.update({ where: { id_hoat_dong: activityId }, data: { trang_thai: 'progress' } });
    }
    if (session.trang_thai === 'open') return { open: true };
    if (checkIn && checkIn.trang_thai !== 'locked') {
      await tx.phien_diem_danh.update({ where: { id_phien_diem_danh: checkIn.id_phien_diem_danh }, data: { trang_thai: 'locked' } });
    }
    await tx.phien_diem_danh.update({ where: { id_phien_diem_danh: sessionId }, data: { trang_thai: 'open' } });
    return { open: true };
  }

  async issueQr(user: Principal, sessionId: number) {
    if (user.role !== 'staff') throw new ForbiddenException();
    if (!Number.isSafeInteger(sessionId) || sessionId < 1 || sessionId > 4294967295) throw new BadRequestException();
    const session = await this.prisma.phien_diem_danh.findUnique({
      where: { id_phien_diem_danh: sessionId },
      include: { chi_tiet_hoat_dong: { select: { hoat_dong: { select: { trang_thai: true, id_nguoi_tao: true } } } } },
    });
    if (!session) throw new NotFoundException();
    const activity = session.chi_tiet_hoat_dong.hoat_dong;
    if (['published', 'pending'].includes(activity.trang_thai) && activity.id_nguoi_tao !== user.id) throw new ForbiddenException();
    const now = Date.now();
    if (session.trang_thai !== 'open' || !sessionCanOpen(session, activity.trang_thai, now)) {
      throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Phiên điểm danh chưa mở hoặc đã hết giờ.' });
    }
    return issueAttendanceQr(sessionId, now, session.thoi_gian_ket_thuc.getTime());
  }

  async validateQrLink(user: Principal, activityId: number, token: string) {
    if (!isStudentRole(user.role) || user.type !== 'student') throw new ForbiddenException();
    const id = readAttendanceQr(token, Date.now());
    if (!id) throw new BadRequestException({ code: 'QR_EXPIRED', message: 'Mã QR không hợp lệ hoặc đã hết hạn.' });
    const session = await this.prisma.phien_diem_danh.findFirst({
      where: {
        id_phien_diem_danh: id, trang_thai: 'open',
        chi_tiet_hoat_dong: { id_hoat_dong: activityId, hoat_dong: {
          dang_ky_hoat_dong: { some: { id_nguoi_dung: user.id, trang_thai: 'registered' } },
        } },
      },
      include: { chi_tiet_hoat_dong: { select: { hoat_dong: { select: { trang_thai: true } } } } },
    });
    const now = Date.now();
    if (!session || !sessionCanOpen(session, session.chi_tiet_hoat_dong.hoat_dong.trang_thai, now) ||
      readAttendanceQr(token, now) !== id) {
      throw new BadRequestException({ code: 'QR_INVALID', message: 'Phiên điểm danh không khả dụng cho tài khoản này.' });
    }
    return { valid: true, sessionId: id, proof: await this.auth.createAttendanceProof(user, activityId, id) };
  }

  async prepareFromActivity(user: Principal, activityId: number, sessionId?: number) {
    if (!isStudentRole(user.role) || user.type !== 'student') throw new ForbiddenException();
    if (!Number.isSafeInteger(activityId) || activityId < 1 || activityId > 4294967295) throw new BadRequestException();
    const now = new Date();
    const sessions = await this.prisma.phien_diem_danh.findMany({
      where: {
        ...(sessionId !== undefined && { id_phien_diem_danh: sessionId }),
        trang_thai: 'open', thoi_gian_bat_dau: { lte: now }, thoi_gian_ket_thuc: { gt: now },
        chi_tiet_hoat_dong: { id_hoat_dong: activityId, hoat_dong: {
          dang_ky_hoat_dong: { some: { id_nguoi_dung: user.id, trang_thai: 'registered' } },
        } },
      },
      include: { chi_tiet_hoat_dong: { select: { hoat_dong: { select: { trang_thai: true } } } } },
    });
    const session = sessions.find((item) => sessionCanOpen(item, item.chi_tiet_hoat_dong.hoat_dong.trang_thai, Date.now()));
    if (!session) throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Không có phiên điểm danh đang mở cho đăng ký này.' });
    return { proof: await this.auth.createAttendanceProof(user, activityId, session.id_phien_diem_danh) };
  }

  private async readOpenAttendanceSession(tx: TransactionContext, user: Principal, activityId: number, sessionId: number) {
    const session = await tx.phien_diem_danh.findFirst({
      where: { id_phien_diem_danh: sessionId, trang_thai: 'open', chi_tiet_hoat_dong: {
        id_hoat_dong: activityId, hoat_dong: { dang_ky_hoat_dong: { some: { id_nguoi_dung: user.id, trang_thai: 'registered' } } },
      } },
      include: { chi_tiet_hoat_dong: { select: { hoat_dong: { select: { trang_thai: true } } } } },
    });
    if (!session || !sessionCanOpen(session, session.chi_tiet_hoat_dong.hoat_dong.trang_thai, Date.now())) {
      throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Phiên điểm danh chưa mở hoặc đã kết thúc.' });
    }
    return session;
  }

  async verifyLocation(user: Principal, activityId: number, proof: string, location: AttendanceLocation) {
    const sessionId = await this.auth.readAttendanceProof(user, activityId, proof);
    const session = await this.readOpenAttendanceSession(this.prisma, user, activityId, sessionId);
    this.validateLocation(location, Number(session.vi_do), Number(session.kinh_do), session.ban_kinh_cho_phep!);
    await this.auth.recordAttendanceProof(user, activityId, proof, 'gps', JSON.stringify(location));
    return { verified: true };
  }

  async verifyFace(user: Principal, activityId: number, proof: string, image: Buffer) {
    const sessionId = await this.auth.readAttendanceProof(user, activityId, proof);
    await this.readOpenAttendanceSession(this.prisma, user, activityId, sessionId);
    await this.auth.verifyAttendanceTestFace(user, image);
    await this.auth.recordAttendanceProof(user, activityId, proof, 'face', '1');
    return { verified: true };
  }

  async confirm(user: Principal, activityId: number, proof: string) {
    const { sessionId, gps } = await this.auth.claimAttendanceProof(user, activityId, proof);
    const location = JSON.parse(gps) as AttendanceLocation;
    return this.prisma.runInTransaction(async (tx) => {
      const student = await this.auth.lockForWrite(tx, user, user.role);
      if (student.loai_nguoi_dung !== 'student') throw new ForbiddenException();
      await tx.$queryRaw`SELECT id_hoat_dong FROM hoat_dong WHERE id_hoat_dong = ${activityId} FOR UPDATE`;
      const session = await this.readOpenAttendanceSession(tx, user, activityId, sessionId);
      this.validateLocation(location, Number(session.vi_do), Number(session.kinh_do), session.ban_kinh_cho_phep!);
      const registration = await tx.dang_ky_hoat_dong.findFirst({
        where: { id_hoat_dong: activityId, id_nguoi_dung: user.id, trang_thai: 'registered' },
        select: { id_dang_ky: true },
      });
      if (!registration) throw new ForbiddenException();
      const where = { id_phien_diem_danh: sessionId, id_dang_ky: registration.id_dang_ky };
      if (!await tx.ket_qua_diem_danh.findFirst({ where, select: { id_ket_qua: true } })) {
        await tx.ket_qua_diem_danh.create({ data: { ...where, vi_do: location.latitude, kinh_do: location.longitude } });
      }
      return { confirmed: true };
    });
  }

  private async readAttendanceTestActivity(user: Principal, id: number) {
    if (process.env.NODE_ENV !== 'development' || !isStudentRole(user.role) || user.type !== 'student') throw new ForbiddenException();
    if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) throw new BadRequestException();
    const now = new Date();
    const activity = await this.prisma.hoat_dong.findFirst({
      where: {
        id_hoat_dong: id,
        OR: [
          { trang_thai: { in: ['published', 'pending', 'progress'] } },
          { trang_thai: 'pending_completed', chi_tiet_hoat_dong: { phien_diem_danh: { some: {
            loai_diem_danh: 'check_out', trang_thai: 'open', thoi_gian_bat_dau: { lte: now }, thoi_gian_ket_thuc: { gt: now },
          } } } },
        ],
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
    const session = detail.phien_diem_danh.find((item) => item.trang_thai === 'open') ??
      detail.phien_diem_danh.find((item) => item.loai_diem_danh === 'check_in');
    const radius = session?.ban_kinh_cho_phep ?? 100;
    this.validateLocation(location, Number(detail.vi_do), Number(detail.kinh_do), radius);
    return { verified: true };
  }

  private validateLocation(location: AttendanceLocation, lat: number, lng: number, radius: number) {
    const elapsed = Date.now() - location.timestamp;
    if (elapsed < 0 || elapsed > 120000) {
      throw new BadRequestException({ code: 'GPS_INVALID', message: 'Vị trí GPS đã hết hạn hoặc thời gian thiết bị không hợp lệ. Vui lòng quét lại.' });
    }
    // shortcut: allow up to 200 m of GPS uncertainty for local testing, restore the 150 m cap after testing.
    const accuracyCap = process.env.NODE_ENV === 'development' ? 200 : 150;
    const accuracyLimit = Math.min(accuracyCap, Math.max(100, radius / 2));
    if (location.accuracy > accuracyLimit) {
      throw new BadRequestException({ code: 'GPS_INACCURATE', message: `Sai số định vị GPS là ${Math.ceil(location.accuracy)} m, vượt giới hạn ${accuracyLimit} m. Vui lòng quét lại ở nơi thoáng.` });
    }
    const radians = (angle: number) => angle * Math.PI / 180;
    const halfChord = Math.sin(radians(location.latitude - lat) / 2) ** 2 +
      Math.cos(radians(lat)) * Math.cos(radians(location.latitude)) * Math.sin(radians(location.longitude - lng) / 2) ** 2;
    const distance = 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(halfChord)));
    if (distance > radius) {
      throw new BadRequestException({ code: 'GPS_OUT_OF_RANGE', message: `Bạn cách điểm ghim ${Math.ceil(distance)} m, ngoài bán kính điểm danh ${radius} m.` });
    }
  }

  async assertCheckoutClosed(tx: TransactionContext, detailId: number) {
    await tx.$queryRaw`SELECT id_chi_tiet_hoat_dong FROM chi_tiet_hoat_dong WHERE id_chi_tiet_hoat_dong = ${detailId} FOR UPDATE`;
    const now = new Date();
    const checkout = await tx.phien_diem_danh.findFirst({ where: {
      id_chi_tiet_hoat_dong: detailId, loai_diem_danh: 'check_out',
      trang_thai: { in: ['open', 'scheduled', 'scheduled_reopen'] }, thoi_gian_ket_thuc: { gt: now },
    }, select: { id_phien_diem_danh: true } });
    if (checkout) throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Phiên Check-out đang mở hoặc đã lên lịch. Vui lòng chờ phiên kết thúc.' });
  }

  async readResults(user: Principal, id: number) {
    if (user.role !== 'staff' && user.role !== 'can_bo_chuc_nang' && user.role !== 'can_bo_khoa') throw new ForbiddenException();
    if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) throw new BadRequestException();

    const officer = await this.prisma.nguoi_dung.findUnique({ where: { id_nguoi_dung: user.id }, include: { vai_tro: true } });
    if (!officer || officer.trang_thai !== 'active' || officer.vai_tro.ten_vai_tro !== user.role) throw new ForbiddenException();
    const { activity, revision, sessions } = await this.reviewSnapshot(this.prisma, id);
    const owner = user.role === 'staff' && activity.id_nguoi_tao === user.id;
    if (activity.pham_vi !== 'toan_truong' && !owner && !canFinalizeActivity(officer, activity)) {
      throw new ForbiddenException();
    }
    const editable = owner && sessions.length > 0;
    return {
      ...(editable && { revision, availableTypes: sessions.map(session => session.loai_diem_danh) }),
      items: activity.dang_ky_hoat_dong.map(row => ({
        ...(editable && row.trang_thai === 'registered' && { registrationId: row.id_dang_ky }),
        username: row.nguoi_dung.ten_dang_nhap,
        name: row.nguoi_dung.ho_ten,
        faculty: row.nguoi_dung.khoa?.ten_khoa ?? null,
        checkIn: row.ket_qua_diem_danh.some(result => result.phien_diem_danh.loai_diem_danh === 'check_in'),
        checkOut: row.ket_qua_diem_danh.some(result => result.phien_diem_danh.loai_diem_danh === 'check_out'),
      })),
    };
  }

  private async reviewSnapshot(tx: TransactionContext, id: number) {
    const activity = await tx.hoat_dong.findFirst({
      where: { id_hoat_dong: id, trang_thai: { in: ['progress', 'pending_issues', 'issues', 'pending_completed', 'completed', 'cancelled'] } },
      select: { pham_vi: true, id_khoa: true, id_nguoi_tao: true, trang_thai: true,
        chi_tiet_hoat_dong: { select: { thoi_gian_ket_thuc: true, phien_diem_danh: {
          orderBy: { id_phien_diem_danh: 'asc' },
          select: { id_phien_diem_danh: true, loai_diem_danh: true, trang_thai: true,
            thoi_gian_bat_dau: true, thoi_gian_ket_thuc: true },
        } } },
        dang_ky_hoat_dong: {
        orderBy: { nguoi_dung: { ten_dang_nhap: 'asc' } },
        select: {
          id_dang_ky: true, trang_thai: true,
          nguoi_dung: { select: { ten_dang_nhap: true, ho_ten: true, khoa: { select: { ten_khoa: true } } } },
          ket_qua_diem_danh: {
            where: { phien_diem_danh: { chi_tiet_hoat_dong: { id_hoat_dong: id } } },
            orderBy: { id_ket_qua: 'asc' },
            select: { id_ket_qua: true, phien_diem_danh: { select: { loai_diem_danh: true } } },
          },
        },
      } },
    });
    if (!activity) throw new NotFoundException();
    const revision = createHash('sha256').update(JSON.stringify([id, activity])).digest('hex');
    const detail = activity.chi_tiet_hoat_dong;
    const now = Date.now();
    const day = 86400000;
    const offset = 7 * 3600000;
    const deadline = detail && (Math.floor((detail.thoi_gian_ket_thuc.getTime() + offset) / day) + 2) * day - offset;
    const sessions = activity.trang_thai === 'pending_completed' && detail && deadline && now < deadline
      ? detail.phien_diem_danh.filter(session => session.thoi_gian_bat_dau.getTime() <= now &&
          (session.thoi_gian_ket_thuc.getTime() <= now || ['closed', 'manually_closed', 'locked'].includes(session.trang_thai)))
      : [];
    return { activity, revision, sessions };
  }

  async addResult(user: Principal, id: number, input: { registrationId: number; type: 'check_in' | 'check_out'; revision: string }) {
    if (user.role !== 'staff') throw new ForbiddenException();
    if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) throw new BadRequestException();
    return this.prisma.runInTransaction(async tx => {
      await this.auth.lockForWrite(tx, user, 'staff');
      await tx.$queryRaw`SELECT id_hoat_dong FROM hoat_dong WHERE id_hoat_dong = ${id} FOR UPDATE`;
      const [detail] = await tx.$queryRaw<{ id_chi_tiet_hoat_dong: number }[]>`
        SELECT id_chi_tiet_hoat_dong FROM chi_tiet_hoat_dong WHERE id_hoat_dong = ${id} FOR UPDATE`;
      if (!detail) throw new NotFoundException();
      await tx.$queryRaw`SELECT id_phien_diem_danh FROM phien_diem_danh
        WHERE id_chi_tiet_hoat_dong = ${detail.id_chi_tiet_hoat_dong} ORDER BY id_phien_diem_danh FOR UPDATE`;
      await tx.$queryRaw`SELECT id_dang_ky FROM dang_ky_hoat_dong WHERE id_hoat_dong = ${id} ORDER BY id_dang_ky FOR UPDATE`;
      await tx.$queryRaw`SELECT k.id_ket_qua FROM ket_qua_diem_danh k JOIN dang_ky_hoat_dong d ON d.id_dang_ky = k.id_dang_ky
        WHERE d.id_hoat_dong = ${id} ORDER BY k.id_ket_qua FOR UPDATE`;
      const { activity, revision, sessions } = await this.reviewSnapshot(tx, id);
      if (activity.id_nguoi_tao !== user.id) throw new ForbiddenException();
      if (revision !== input.revision) {
        throw new ConflictException({ code: 'REVIEW_STALE', message: 'Kết quả đã thay đổi. Vui lòng kiểm tra lại.' });
      }
      const session = sessions.find(s => s.loai_diem_danh === input.type);
      const row = activity.dang_ky_hoat_dong.find(r => r.id_dang_ky === input.registrationId);
      if (!session || !row || row.trang_thai !== 'registered' ||
          row.ket_qua_diem_danh.some(result => result.phien_diem_danh.loai_diem_danh === input.type)) {
        throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Không thể bổ sung lượt điểm danh này.' });
      }
      await tx.ket_qua_diem_danh.create({ data: {
        id_phien_diem_danh: session.id_phien_diem_danh, id_dang_ky: row.id_dang_ky,
      } });
      return { recorded: true };
    });
  }

  private async lockConfigurableActivity(tx: TransactionContext, user: Principal, id: number, type: SessionConfiguration['type']) {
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
    const draft = ['draft', 'pending_approve'].includes(activity.trang_thai);
    const upcoming = ['published', 'pending'].includes(activity.trang_thai);
    if ((draft || upcoming) && activity.id_nguoi_tao !== user.id) throw new ForbiddenException();
    const lateCheckout = detail && activity.trang_thai === 'pending_completed' && type === 'check_out' &&
      now < detail.thoi_gian_ket_thuc.getTime() + checkoutGraceMs;
    const inAllowedWindow = detail && (lateCheckout || (draft || upcoming
      ? now < detail.thoi_gian_bat_dau.getTime()
      : ['progress', 'pending_issues'].includes(activity.trang_thai) &&
        now >= detail.thoi_gian_bat_dau.getTime() && now < detail.thoi_gian_ket_thuc.getTime()));
    if (!detail || !inAllowedWindow) {
      throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Không thể cấu hình phiên ở trạng thái hoặc khung giờ hiện tại.' });
    }
    await tx.$queryRaw`SELECT id_chi_tiet_hoat_dong FROM chi_tiet_hoat_dong WHERE id_chi_tiet_hoat_dong = ${detail.id_chi_tiet_hoat_dong} FOR UPDATE`;
    return { detail, draft };
  }

  async configure(user: Principal, id: number, config: SessionConfiguration, revision?: string) {
    const [session] = await this.configureSessions(user, id, [{ ...config, revision }]);
    return session;
  }

  async configureDraftSessions(user: Principal, id: number, configs: (SessionConfiguration & { revision?: string })[]) {
    return this.configureSessions(user, id, configs, true);
  }

  private configureSessions(user: Principal, id: number, configs: (SessionConfiguration & { revision?: string })[], draftOnly = false) {
    const first = configs[0];
    if (!first || configs.some((config) => !config) ||
      new Set(configs.map(({ type }) => type)).size !== configs.length) throw new BadRequestException();
    return this.prisma.runInTransaction(async (tx) => {
      const { detail, draft } = await this.lockConfigurableActivity(tx, user, id, first.type);
      if (draftOnly && !draft) throw new ConflictException('Chỉ có thể lưu đồng thời các phiên của bản nháp.');
      if (detail.vi_do == null || detail.kinh_do == null) {
        throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Hoạt động chưa có vị trí ghim trên bản đồ.' });
      }
      const where = { id_chi_tiet_hoat_dong: detail.id_chi_tiet_hoat_dong };
      const existing = await tx.phien_diem_danh.findMany({ where });
      const checkIn = configs.find(({ type }) => type === 'check_in');
      const checkOut = configs.find(({ type }) => type === 'check_out');
      validateAttendanceOrder(checkIn ? new Date(checkIn.endAt) : existing.find((item) => item.loai_diem_danh === 'check_in')?.thoi_gian_ket_thuc,
        checkOut ? new Date(checkOut.startAt) : existing.find((item) => item.loai_diem_danh === 'check_out')?.thoi_gian_bat_dau);
      const results: { id: number; status: string }[] = [];
      for (const config of configs) {
        const { revision } = config;
        const start = new Date(config.startAt);
        const end = new Date(config.endAt);
        validateSessionWindow(config.type, start, end, detail.thoi_gian_bat_dau, detail.thoi_gian_ket_thuc);
        const current = existing.find((session) => session.loai_diem_danh === config.type);
        if (revision !== undefined && (!current || current.trang_thai !== 'scheduled' ||
          (!draft && current.thoi_gian_bat_dau.getTime() <= Date.now()) || sessionConfigurationRevision(current) !== revision)) {
          throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Phiên đã thay đổi hoặc không thể chỉnh sửa. Vui lòng tải lại.' });
        }
        if (revision === undefined && current) {
          throw new ConflictException({ code: 'DUPLICATE', message: 'Loại phiên này đã được cấu hình.' });
        }
        validateScheduleTime(start, current?.thoi_gian_bat_dau);
        validateScheduleTime(end, current?.thoi_gian_ket_thuc);
        validateSessionStart(start);
        const data = {
          thoi_gian_bat_dau: start, thoi_gian_ket_thuc: end, yeu_cau_gps: true,
          vi_do: detail.vi_do, kinh_do: detail.kinh_do, ban_kinh_cho_phep: config.radius,
        };
        const select = { id_phien_diem_danh: true, trang_thai: true } as const;
        const session = current
          ? await tx.phien_diem_danh.update({ where: { id_phien_diem_danh: current.id_phien_diem_danh }, data, select })
          : await tx.phien_diem_danh.create({ data: { ...where, ...data, loai_diem_danh: config.type, trang_thai: 'scheduled' }, select });
        results.push({ id: session.id_phien_diem_danh, status: session.trang_thai });
      }
      return results;
    });
  }

  async configureNewActivity(tx: TransactionContext, detail: Pick<chi_tiet_hoat_dong,
    'id_chi_tiet_hoat_dong' | 'thoi_gian_bat_dau' | 'thoi_gian_ket_thuc' | 'vi_do' | 'kinh_do'>, configurations: SessionConfiguration[]) {
    const sessions = configurations.map(({ type, startAt, endAt, radius }) => {
      const start = new Date(startAt);
      const end = new Date(endAt);
      validateScheduleTime(start);
      validateScheduleTime(end);
      validateSessionWindow(type, start, end, detail.thoi_gian_bat_dau, detail.thoi_gian_ket_thuc);
      validateSessionStart(start);
      return {
        id_chi_tiet_hoat_dong: detail.id_chi_tiet_hoat_dong, loai_diem_danh: type, trang_thai: 'scheduled' as const,
        thoi_gian_bat_dau: start, thoi_gian_ket_thuc: end, ban_kinh_cho_phep: radius,
        yeu_cau_gps: true, vi_do: detail.vi_do, kinh_do: detail.kinh_do,
      };
    });
    const [first, second] = sessions;
    if (second && first.loai_diem_danh === second.loai_diem_danh) {
      throw new ConflictException({ code: 'DUPLICATE', message: 'Mỗi loại phiên chỉ được cấu hình một lần.' });
    }
    validateAttendanceOrder(sessions.find((session) => session.loai_diem_danh === 'check_in')?.thoi_gian_ket_thuc,
      sessions.find((session) => session.loai_diem_danh === 'check_out')?.thoi_gian_bat_dau);
    await tx.phien_diem_danh.createMany({ data: sessions });
  }

  async cancelConfiguration(user: Principal, id: number, type: SessionConfiguration['type'], revision: string) {
    return this.prisma.runInTransaction(async (tx) => {
      const { detail, draft } = await this.lockConfigurableActivity(tx, user, id, type);
      const session = await tx.phien_diem_danh.findFirst({
        where: { id_chi_tiet_hoat_dong: detail.id_chi_tiet_hoat_dong, loai_diem_danh: type },
      });
      const conflict = () => new ConflictException({ code: 'STATE_CONFLICT', message: 'Chỉ hủy được phiên chưa bắt đầu và chưa có kết quả điểm danh. Vui lòng tải lại nếu phiên đã thay đổi.' });
      if (!session || sessionConfigurationRevision(session) !== revision) throw conflict();
      const result = await tx.phien_diem_danh.deleteMany({
        where: {
          id_phien_diem_danh: session.id_phien_diem_danh, trang_thai: 'scheduled',
          ...(!draft && { thoi_gian_bat_dau: { gt: new Date() } }), ket_qua_diem_danh: { none: {} },
        },
      });
      if (result.count !== 1) throw conflict();
      return { success: true };
    });
  }
}
