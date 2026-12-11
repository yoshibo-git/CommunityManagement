import { BadRequestException, Injectable } from '@nestjs/common';
import { activityImageUrl } from '../activities/activity-image';
import sanitize from 'sanitize-html';
import { PrismaService } from '../../prisma/prisma.service';

const visibleActivities = { trang_thai: { in: ['progress', 'completed'] }, OR: [{ pham_vi: null }, { pham_vi: 'toan_truong' }] };

@Injectable()
export class PublicContentService {
  constructor(private readonly prisma: PrismaService) {}
  async feed(search?: string, cursor?: string) {
    let before: { at: Date; id: number } | undefined;
    if (cursor) {
      const [at, rawId, extra] = cursor.split('_');
      const id = Number(rawId);
      if (extra !== undefined || !at || !/^\d+$/.test(rawId ?? '') || !Number.isSafeInteger(id) || id < 1 || id > 4294967295 || Number.isNaN(Date.parse(at))) throw new BadRequestException();
      before = { at: new Date(at), id };
    }
    const records = await this.prisma.bai_dang.findMany({
      where: { trang_thai: 'published', thoi_gian_dang: { not: null }, ...(search ? { tieu_de: { contains: search } } : {}),
        ...(before ? { OR: [{ thoi_gian_dang: { lt: before.at } }, { thoi_gian_dang: before.at, id_bai_dang: { lt: before.id } }] } : {}),
      },
      orderBy: [{ thoi_gian_dang: 'desc' }, { id_bai_dang: 'desc' }], take: 11,
      select: { id_bai_dang: true, tieu_de: true, noi_dung: true, thoi_gian_dang: true, nguoi_dung: { select: { ho_ten: true } } },
    });
    const items = records.slice(0, 10).map((row) => {
      const body = JSON.parse(row.noi_dung) as { v: unknown; html: unknown; lastEditedAt: unknown };
      if (body.v !== 1 || typeof body.html !== 'string' || (body.lastEditedAt !== null && (typeof body.lastEditedAt !== 'string' || Number.isNaN(Date.parse(body.lastEditedAt))))) throw new Error('Invalid post content.');
      return { id: row.id_bai_dang, title: row.tieu_de, html: sanitize(body.html), author: row.nguoi_dung.ho_ten, publishedAt: row.thoi_gian_dang!.toISOString(), editedAt: body.lastEditedAt };
    });
    const last = items.at(-1);
    return { items, nextCursor: records.length > 10 && last ? `${last.publishedAt}_${last.id}` : null };
  }
  async activities() {
    const records = await this.prisma.hoat_dong.findMany({ where: visibleActivities,
      orderBy: [{ chi_tiet_hoat_dong: { thoi_gian_bat_dau: 'desc' } }, { id_hoat_dong: 'desc' }], take: 10,
      select: { id_hoat_dong: true, ten_hoat_dong: true, trang_thai: true, hinh_anh: true, chi_tiet_hoat_dong: { select: { dia_diem: true, thoi_gian_bat_dau: true } } },
    });
    return { items: records.map((row) => ({ id: row.id_hoat_dong, name: row.ten_hoat_dong, status: row.trang_thai, imageUrl: activityImageUrl(row.id_hoat_dong, row.hinh_anh), location: row.chi_tiet_hoat_dong?.dia_diem ?? null, startAt: row.chi_tiet_hoat_dong?.thoi_gian_bat_dau.toISOString() ?? null })) };
  }

  async officerActivities(userId: number, activityId?: number) {
    const where = activityId === undefined ? visibleActivities : {
      id_hoat_dong: activityId,
      OR: [visibleActivities, {
        trang_thai: { not: 'draft' },
        chi_tiet_hoat_dong: { phan_cong_nhiem_vu: { some: { id_nguoi_dung: userId } } },
      }],
    };
    const records = await this.prisma.hoat_dong.findMany({
      where,
      orderBy: [{ chi_tiet_hoat_dong: { thoi_gian_bat_dau: 'desc' } }, { id_hoat_dong: 'desc' }], take: 10,
      select: {
        id_hoat_dong: true, ten_hoat_dong: true, trang_thai: true, hinh_anh: true,
        mo_ta: true, diem_hoat_dong: true, gioi_han_dang_ky: true,
        _count: { select: { dang_ky_hoat_dong: true } },
        chi_tiet_hoat_dong: { select: {
          dia_diem: true, ghi_chu_dia_diem: true, thoi_gian_bat_dau: true, thoi_gian_ket_thuc: true,
        } },
      },
    });
    const assignments = activityId !== undefined && records.length ? await this.prisma.phan_cong_nhiem_vu.findMany({
      where: { chi_tiet_hoat_dong: { hoat_dong: where },
        OR: [{ id_nguoi_dung: userId }, { chi_tiet_hoat_dong: { hoat_dong: visibleActivities } }] },
      orderBy: [{ loai_nhiem_vu: 'asc' }, { id_phan_cong: 'asc' }],
      select: {
        id_phan_cong: true, id_nguoi_dung: true, ten_nhiem_vu: true, mo_ta_nhiem_vu: true, loai_nhiem_vu: true, trang_thai: true,
        thoi_gian_bat_dau: true, thoi_gian_ket_thuc: true,
        nguoi_dung: { select: { ho_ten: true } },
      },
    }) : undefined;
    return { items: records.map((row) => ({
      id: row.id_hoat_dong, name: row.ten_hoat_dong, status: row.trang_thai,
      imageUrl: activityImageUrl(row.id_hoat_dong, row.hinh_anh), description: row.mo_ta,
      points: row.diem_hoat_dong, capacity: row.gioi_han_dang_ky, registrations: row._count.dang_ky_hoat_dong,
      location: row.chi_tiet_hoat_dong?.dia_diem ?? null, locationNote: row.chi_tiet_hoat_dong?.ghi_chu_dia_diem ?? null,
      startAt: row.chi_tiet_hoat_dong?.thoi_gian_bat_dau ?? null, endAt: row.chi_tiet_hoat_dong?.thoi_gian_ket_thuc ?? null,
      ...(assignments && { assignments: assignments.map((task) => ({
        id: task.id_phan_cong, name: task.ten_nhiem_vu, description: task.mo_ta_nhiem_vu,
        type: task.loai_nhiem_vu, status: task.trang_thai, assignee: task.nguoi_dung.ho_ten, mine: task.id_nguoi_dung === userId,
        startAt: task.thoi_gian_bat_dau, endAt: task.thoi_gian_ket_thuc,
      })) }),
    })) };
  }
}
