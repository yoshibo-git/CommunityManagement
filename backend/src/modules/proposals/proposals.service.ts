import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { IsDateString, IsEmail, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import type { Principal } from '../auth/auth.service';
import { activityPlanName, discardActivityImage, readActivityPlan, storeActivityPlan, type ActivityImageUpload } from '../activities/activity-image';
import { readActivitySpreadsheet } from '../activities/activity-plan-import';

export class ProposalIntakeDto {
  @IsUUID('4') submissionId!: string;
  @IsString() @Matches(/\S/) @MaxLength(200) organizationName!: string;
  @IsOptional() @IsString() @MaxLength(100) organizationType?: string;
  @IsOptional() @IsString() @MaxLength(150) contactName?: string;
  @IsOptional() @IsEmail() @MaxLength(150) contactEmail?: string;
  @IsOptional() @Matches(/^[+\d ()-]{6,20}$/) phone?: string;
  @IsString() @Matches(/\S/) @MaxLength(255) activityName!: string;
  @IsOptional() @IsString() @MaxLength(10000) description?: string;
  @IsOptional() @IsString() @MaxLength(2000) location?: string;
  @IsOptional() @IsDateString({ strict: true }) @Matches(/(?:Z|[+-]\d\d:\d\d)$/) proposedAt?: string;
  @IsIn(['on']) confirmation!: string;
}

const proposalSummary = {
  id_de_xuat: true, ten_hoat_dong: true, trang_thai: true,
  don_vi_ben_ngoai: { select: { ten_don_vi: true, loai_don_vi: true } },
  hoat_dong: { select: { id_hoat_dong: true } },
} satisfies Prisma.de_xuat_hoat_dongSelect;

@Injectable()
export class ProposalsService {
  constructor(private readonly prisma: PrismaService) {}

  async submit(body: ProposalIntakeDto, plan: ActivityImageUpload) {
    const now = Date.now();
    const proposedAt = body.proposedAt ? new Date(body.proposedAt) : null;
    if (proposedAt && (proposedAt.getTime() <= now || proposedAt.getUTCFullYear() > 9999)) {
      throw new BadRequestException('Thời gian dự kiến phải nằm trong tương lai.');
    }
    const where = { ma_gui: body.submissionId };
    if (await this.prisma.de_xuat_hoat_dong.findUnique({ where, select: { id_de_xuat: true } })) return { received: true };
    if (/\.xlsx?$/i.test(plan.originalname)) readActivitySpreadsheet(plan, true);
    const key = await storeActivityPlan(plan);
    try {
      await this.prisma.de_xuat_hoat_dong.create({ data: {
        ...where, tep_ke_hoach: key, ten_hoat_dong: body.activityName.trim(),
        ben_lien_he: body.contactName?.trim() || null, email_lien_he: body.contactEmail ?? null,
        so_dien_thoai: body.phone?.trim() || null, mo_ta: body.description?.trim() || null,
        dia_diem: body.location?.trim() || null, thoi_gian_du_kien: proposedAt,
        don_vi_ben_ngoai: { create: { ten_don_vi: body.organizationName.trim(), loai_don_vi: body.organizationType?.trim() || null } },
      } });
    } catch (error) {
      const existing = await this.prisma.de_xuat_hoat_dong.findUnique({ where, select: { tep_ke_hoach: true } }).catch(() => undefined);
      if (existing !== undefined && existing?.tep_ke_hoach !== key) await discardActivityImage(key);
      if (!existing) throw error;
    }
    return { received: true };
  }

  async lockForSubmission(tx: Prisma.TransactionClient, id: number) {
    await tx.$queryRaw`SELECT id_de_xuat FROM de_xuat_hoat_dong WHERE id_de_xuat = ${id} FOR UPDATE`;
    const source = await tx.de_xuat_hoat_dong.findUnique({ where: { id_de_xuat: id }, include: {
      hoat_dong: { select: { id_hoat_dong: true } },
    } });
    if (!source?.tep_ke_hoach) throw new NotFoundException();
    if (source.trang_thai !== 'pending' || source.hoat_dong) {
      throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Đề xuất đã được xử lý.' });
    }
    return source;
  }

  async recordSubmission(tx: Prisma.TransactionClient, id: number, staffId: number) {
    await tx.de_xuat_hoat_dong.update({ where: { id_de_xuat: id }, data: { trang_thai: 'approved', id_nguoi_duyet: staffId } });
  }

  list(user: Principal, before?: number) {
    if (user.role !== 'staff') throw new ForbiddenException();
    return this.prisma.de_xuat_hoat_dong.findMany({ where: {
      tep_ke_hoach: { not: null }, ...this.visibleTo(user),
      ...(before !== undefined && { id_de_xuat: { lt: before } }),
    }, select: proposalSummary,
      orderBy: { id_de_xuat: 'desc' }, take: 50 });
  }

  async read(user: Principal, id: number) {
    if (user.role !== 'staff') throw new ForbiddenException();
    const row = await this.prisma.de_xuat_hoat_dong.findFirst({ where: { id_de_xuat: id, tep_ke_hoach: { not: null }, ...this.visibleTo(user) }, select: {
      ...proposalSummary, ben_lien_he: true, email_lien_he: true, so_dien_thoai: true, mo_ta: true, dia_diem: true,
      thoi_gian_du_kien: true, tep_ke_hoach: true,
    } });
    if (!row) throw new NotFoundException();
    const { tep_ke_hoach, ...details } = row;
    return { ...details, planName: activityPlanName(tep_ke_hoach), planUrl: `/api/backend/proposals/${id}/plan` };
  }

  async plan(user: Principal, id: number) {
    if (user.role !== 'staff') throw new ForbiddenException();
    const row = await this.prisma.de_xuat_hoat_dong.findFirst({ where: { id_de_xuat: id, ...this.visibleTo(user) }, select: { tep_ke_hoach: true } });
    return readActivityPlan(row?.tep_ke_hoach ?? null);
  }

  private visibleTo(user: Principal): Prisma.de_xuat_hoat_dongWhereInput {
    return { OR: [{ hoat_dong: { is: null } }, { hoat_dong: { is: { id_nguoi_tao: user.id } } }] };
  }
}
