import { hasPublicActivityEvidence, publicCardEligibility, publicActivityEvidence } from '../activities/public-activity-policy';
import { BadRequestException, Injectable } from '@nestjs/common';
import { activityImageUrl } from '../activities/activity-image';
import { activeAssignment, latestTaskRequest, taskDeadline, taskTiming } from '../../common/task-deadline';
import sanitize from 'sanitize-html';
import { PrismaService } from '../../prisma/prisma.service';

function audienceLabel(scope: string | null, faculty: string | undefined, cohorts: string[]) {
  if (scope === 'toan_truong') return 'Toàn trường';
  const department = faculty && (/^khoa\b/iu.test(faculty) ? faculty : `Khoa ${faculty}`);
  const classes = cohorts.map(name => /^kh(?:óa|oá)\b/iu.test(name) ? name : `Khóa ${name}`);
  return [department, ...classes].filter(Boolean).join(' · ');
}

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
    const items: {
      id: number; name: string; status: string; imageUrl: string | null; scopeLabel: string;
      location: string | null; locationNote: string | null; startAt: string; endAt: string;
      registrations: number; capacity: number | null; points: number;
    }[] = [];
    let cursor: number | undefined;
    do {
      const records = await this.prisma.hoat_dong.findMany({
        where: publicCardEligibility,
        include: {
          ...publicActivityEvidence,
          khoa: { select: { ten_khoa: true } },
          hoat_dong_khoa_hoc: {
            orderBy: { id_khoa_hoc: 'asc' },
            select: { id_khoa_hoc: true, khoa_hoc: { select: { ten_khoa_hoc: true } } },
          },
          _count: { select: { dang_ky_hoat_dong: true } },
        },
        orderBy: [{ chi_tiet_hoat_dong: { thoi_gian_bat_dau: 'desc' } }, { id_hoat_dong: 'desc' }],
        take: 25, ...(cursor !== undefined && { cursor: { id_hoat_dong: cursor }, skip: 1 }),
      });
      for (const { khoa, _count, ...row } of records) {
        const detail = row.chi_tiet_hoat_dong;
        if (!detail || !hasPublicActivityEvidence(row)) continue;
        const cohorts = row.hoat_dong_khoa_hoc.map(link => link.khoa_hoc.ten_khoa_hoc);
        const scopeLabel = audienceLabel(row.pham_vi, khoa?.ten_khoa, cohorts);
        if (!scopeLabel) continue;
        items.push({
          id: row.id_hoat_dong, name: row.ten_hoat_dong, status: row.trang_thai, scopeLabel,
          imageUrl: activityImageUrl(row.id_hoat_dong, row.hinh_anh),
          location: detail.dia_diem, locationNote: detail.ghi_chu_dia_diem,
          startAt: detail.thoi_gian_bat_dau.toISOString(), endAt: detail.thoi_gian_ket_thuc.toISOString(),
          registrations: _count.dang_ky_hoat_dong, capacity: row.gioi_han_dang_ky, points: row.diem_hoat_dong,
        });
        if (items.length === 10) break;
      }
      cursor = records.length === 25 ? records.at(-1)?.id_hoat_dong : undefined;
    } while (items.length < 10 && cursor !== undefined);
    return { items };
  }

  async officerActivities(userId: number, activityId?: number) {
    const where = activityId === undefined ? visibleActivities : {
      id_hoat_dong: activityId,
      OR: [visibleActivities, {
        trang_thai: { notIn: ['draft', 'pending_approve'] },
        chi_tiet_hoat_dong: { phan_cong_nhiem_vu: { some: { ...activeAssignment, id_nguoi_dung: userId } } },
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
      where: { ...activeAssignment, chi_tiet_hoat_dong: { hoat_dong: where },
        OR: [{ id_nguoi_dung: userId }, { chi_tiet_hoat_dong: { hoat_dong: visibleActivities } }] },
      orderBy: [{ loai_nhiem_vu: 'asc' }, { id_phan_cong: 'asc' }],
      select: {
        id_phan_cong: true, id_nguoi_dung: true, ten_nhiem_vu: true, mo_ta_nhiem_vu: true, loai_nhiem_vu: true, trang_thai: true,
        han_nop_minh_chung: true, yeu_cau_nhiem_vu: latestTaskRequest,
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
        ...(row.chi_tiet_hoat_dong && (task.id_nguoi_dung === userId
          ? taskTiming(row.chi_tiet_hoat_dong, row.trang_thai, task, userId)
          : { deadlineAt: taskDeadline(row.chi_tiet_hoat_dong, task.loai_nhiem_vu, task.han_nop_minh_chung) })),
        startAt: task.thoi_gian_bat_dau, endAt: task.thoi_gian_ket_thuc,
      })) }),
    })) };
  }
}
