import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService, isStudentRole, Principal } from '../auth/auth.service';
import { discardEvidence, EvidenceFile, readEvidence, storeEvidence } from './evidence-file';

const clean = (text: string) => text.normalize('NFC').trim().replace(/\s+/gu, ' ');
const normalized = (text: string) => clean(text).toLocaleLowerCase('vi');
const student = (user: Principal) => isStudentRole(user.role) && user.type === 'student';

@Injectable()
export class EvidenceService {
  constructor(private readonly prisma: PrismaService, private readonly auth: AuthService) {}

  async submit(user: Principal, input: { name: string; organization: string; date: string; description: string; proposedPoints?: string }, file?: EvidenceFile) {
    if (!student(user)) throw new ForbiddenException();
    const name = clean(input.name);
    const organization = clean(input.organization);
    const description = input.description.trim();
    const proposedPoints = input.proposedPoints || null;
    if (proposedPoints !== null && (!/^[1-9]\d{0,9}$/.test(proposedPoints) || Number(proposedPoints) > 2147483647)) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Điểm đề xuất phải là số nguyên dương.' });
    }
    if (!name || !organization || !description || !file) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Nhập đủ thông tin và chọn tệp minh chứng.' });
    }
    const date = new Date(input.date + 'T00:00:00Z');
    const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
    if (!Number.isFinite(date.getTime()) || input.date < '1000-01-01' || input.date > today ||
        date.toISOString().slice(0, 10) !== input.date) {
      throw new BadRequestException({ code: 'INVALID_EVIDENCE_DATE', message: 'Ngày tham gia không hợp lệ hoặc ở tương lai.' });
    }
    const key = await storeEvidence(file);
    try {
      return await this.prisma.runInTransaction(async tx => {
        const actor = await this.auth.lockForWrite(tx, user, user.role);
        if (actor.loai_nguoi_dung !== 'student') throw new ForbiddenException();
        const rows = await tx.minh_chung_hoat_dong.findMany({
          where: { id_nguoi_nop: user.id, ngay_tham_gia: date, trang_thai: { in: ['pending', 'approved'] } },
          select: { ten_hoat_dong: true, don_vi_to_chuc: true },
        });
        if (rows.some(row => normalized(row.ten_hoat_dong) === normalized(name) &&
            normalized(row.don_vi_to_chuc ?? '') === normalized(organization))) {
          throw new ConflictException({ code: 'DUPLICATE_EVIDENCE', message: 'Minh chứng cho hoạt động này đã được gửi hoặc đã được duyệt.' });
        }
        const created = await tx.minh_chung_hoat_dong.create({
          data: { id_nguoi_nop: user.id, ten_hoat_dong: name, don_vi_to_chuc: organization, ngay_tham_gia: date,
            mo_ta: description, diem_de_xuat: proposedPoints === null ? null : Number(proposedPoints), tep_minh_chung: key, trang_thai: 'pending' },
          select: { id_minh_chung: true, trang_thai: true },
        });
        return { id: created.id_minh_chung, status: created.trang_thai };
      });
    } catch (error) {
      // A failed commit acknowledgement does not prove rollback.
      await this.prisma.minh_chung_hoat_dong.findFirst({ where: { tep_minh_chung: key }, select: { id_minh_chung: true } })
        .then(row => row ? undefined : discardEvidence(key)).catch(() => undefined);
      throw error;
    }
  }

  async list(user: Principal) {
    const manager = user.role === 'staff';
    if (!manager && !student(user)) throw new ForbiddenException();
    const rows = await this.prisma.minh_chung_hoat_dong.findMany({
      where: { id_nguoi_nop: manager ? { not: user.id } : user.id },
      orderBy: { id_minh_chung: 'desc' },
      select: { id_minh_chung: true, ten_hoat_dong: true, don_vi_to_chuc: true, ngay_tham_gia: true, mo_ta: true,
        diem_de_xuat: true, trang_thai: true, ly_do_tu_choi: true, diem_minh_chung: { select: { so_diem: true } },
        nguoi_dung_minh_chung_hoat_dong_id_nguoi_nopTonguoi_dung: { select: { ten_dang_nhap: true, ho_ten: true } } },
    });
    return rows.map(row => {
      const sender = row.nguoi_dung_minh_chung_hoat_dong_id_nguoi_nopTonguoi_dung;
      return { id: row.id_minh_chung, name: row.ten_hoat_dong, organization: row.don_vi_to_chuc,
        date: row.ngay_tham_gia?.toISOString().slice(0, 10) ?? null, description: row.mo_ta, status: row.trang_thai,
        reason: row.ly_do_tu_choi, proposedPoints: row.diem_de_xuat, points: row.trang_thai === 'approved' ? row.diem_minh_chung?.so_diem ?? 0 : 0,
        ...(manager && { sender: sender.ten_dang_nhap + ' - ' + sender.ho_ten }) };
    });
  }

  async review(user: Principal, id: number, decision: { status: 'approved'; points: number } | { status: 'rejected'; reason: string }) {
    if (user.role !== 'staff') throw new ForbiddenException();
    if (!Number.isInteger(id) || id < 1 || id > 4294967295) throw new NotFoundException();
    const reason = decision.status === 'rejected' ? decision.reason.trim() : null;
    if (decision.status === 'approved' && (!Number.isInteger(decision.points) || decision.points < 1 || decision.points > 2147483647)) {
      throw new BadRequestException({ code: 'INVALID_POINTS', message: 'Nhập số điểm nguyên dương.' });
    }
    if (decision.status === 'rejected' && !reason) {
      throw new BadRequestException({ code: 'MISSING_REASON', message: 'Vui lòng nhập lý do từ chối.' });
    }
    const where = { id_minh_chung: id };
    const select = { id_nguoi_nop: true, trang_thai: true, tep_minh_chung: true, ten_hoat_dong: true };
    const initial = await this.prisma.minh_chung_hoat_dong.findUnique({ where, select });
    if (!initial) throw new NotFoundException();
    if (initial.id_nguoi_nop === user.id) throw new ForbiddenException();
    if (decision.status === 'approved') await readEvidence(initial.tep_minh_chung);

    return this.prisma.runInTransaction(async tx => {
      await tx.$queryRaw`SELECT id_nguoi_dung FROM nguoi_dung WHERE id_nguoi_dung IN (${user.id}, ${initial.id_nguoi_nop}) ORDER BY id_nguoi_dung FOR UPDATE`;
      await this.auth.lockForWrite(tx, user, 'staff');
      await tx.$queryRaw`SELECT id_minh_chung FROM minh_chung_hoat_dong WHERE id_minh_chung = ${id} FOR UPDATE`;
      const row = await tx.minh_chung_hoat_dong.findUnique({ where, select });
      if (!row) throw new NotFoundException();
      if (row.id_nguoi_nop !== initial.id_nguoi_nop || row.id_nguoi_nop === user.id) throw new ForbiddenException();
      if (row.trang_thai !== 'pending' || row.tep_minh_chung !== initial.tep_minh_chung) {
        throw new ConflictException({ code: 'EVIDENCE_CHANGED', message: 'Hồ sơ đã thay đổi hoặc đã được xử lý. Vui lòng tải lại danh sách.' });
      }
      await tx.minh_chung_hoat_dong.update({ where, data: {
        trang_thai: decision.status, id_nguoi_duyet: user.id, ly_do_tu_choi: reason,
      } });
      if (decision.status === 'approved') {
        await tx.diem_minh_chung.create({ data: { id_minh_chung: id, so_diem: decision.points } });
      }
      await tx.thong_bao.create({ data: {
        loai_thong_bao: decision.status === 'approved' ? 'NOTI-04' : 'NOTI-05',
        tieu_de: decision.status === 'approved' ? 'Minh chứng đã được duyệt' : 'Minh chứng bị từ chối',
        noi_dung: decision.status === 'approved' ? `${row.ten_hoat_dong} · +${decision.points} điểm` : `${row.ten_hoat_dong} · ${reason}`,
        nguoi_nhan_thong_bao: { create: { id_nguoi_dung: row.id_nguoi_nop } },
      } });
      return { id, status: decision.status };
    });
  }

  async file(user: Principal, id: number) {
    if (!student(user) && user.role !== 'staff') throw new ForbiddenException();
    if (id < 1 || id > 4294967295) throw new NotFoundException();
    const row = await this.prisma.minh_chung_hoat_dong.findFirst({
      where: { id_minh_chung: id, id_nguoi_nop: user.role === 'staff' ? { not: user.id } : user.id },
      select: { tep_minh_chung: true },
    });
    if (!row) throw new NotFoundException();
    return readEvidence(row.tep_minh_chung);
  }
}
