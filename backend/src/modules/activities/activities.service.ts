import { ProposalsService } from '../proposals/proposals.service';
import { hasPublicActivityEvidence, publicActivityEligibility, publicActivityEvidence } from './public-activity-policy';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, UnauthorizedException, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { beforeRegistrationDeadline, canPublishBeforeStart } from '../../common/registration-deadline';
import { taskDeadline } from '../../common/task-deadline';
import { validateScheduleTime } from '../../common/schedule-time';
import type { IncomingMessage } from 'node:http';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import { AuthService, isStudentRole, Principal } from '../auth/auth.service';
import { AttendanceService } from '../attendance/attendance.service';
import type { DraftDto } from './activities.controller';
import { activityImageName, activityImageUrl, discardActivityImage, readActivityImage, readTaskEvidence, storeActivityImage, storeTaskEvidence, taskEvidenceLimit, type ActivityImageUpload } from './activity-image';
import { activityPlanName, activityPlanUrl, readActivityPlan, storeActivityPlan } from './activity-image';
import { canReviewActivity, ctsvDepartmentCode, departmentReviewPositions, facultyReviewPositions, studentActivityScope, usesFacultyReview } from './activity-scope';
import { planLookupKey, readActivityPlanFields, readActivitySpreadsheet } from './activity-plan-import';

const revision = (row: unknown) => createHash('sha256').update(JSON.stringify(row)).digest('hex');
const departmentalReviewScopes = ['khoa_hoc', 'toan_truong'];

function linkedReviewHistory(userId: number): Prisma.yeu_cau_duyet_hoat_dongWhereInput {
  return { OR: [
    { id_nguoi_duyet: userId },
    { thong_bao: { some: { loai_thong_bao: 'ACTIVITY_REVIEW_SUBMITTED', nguoi_nhan_thong_bao: { some: { id_nguoi_dung: userId } } } } },
  ] };
}
const leaderRoles = ['can_bo_khoa', 'can_bo_chuc_nang'];
const assigneeRoles = [...leaderRoles, 'user', 'sinh_vien'];
const eligibleAssignee = {
  trang_thai: 'active',
  OR: [
    { vai_tro: { ten_vai_tro: { in: leaderRoles } } },
    { vai_tro: { ten_vai_tro: { in: ['user', 'sinh_vien'] } }, loai_nguoi_dung: 'student' },
  ],
};
const editorDetail = { include: { phan_cong_nhiem_vu: {
  orderBy: { id_phan_cong: 'asc' }, include: { nguoi_dung: { select: { ho_ten: true } } },
} } } satisfies Prisma.chi_tiet_hoat_dongDefaultArgs;

async function replaceDraftAssignments(tx: Prisma.TransactionClient, detailId: number, assignments: NonNullable<DraftDto['assignments']>) {
  await tx.phan_cong_nhiem_vu.deleteMany({ where: { id_chi_tiet_hoat_dong: detailId } });
  if (assignments.length) await tx.phan_cong_nhiem_vu.createMany({ data: assignments.map((task) => ({
    id_chi_tiet_hoat_dong: detailId, id_nguoi_dung: task.userId,
    ten_nhiem_vu: task.name.trim(), mo_ta_nhiem_vu: task.description?.trim() || null, loai_nhiem_vu: task.type, trang_thai: 'assigned',
  })) });
}
function dueCompletion(now: Date): Prisma.hoat_dongWhereInput {
  const day = 86400000;
  const offset = 7 * 3600000;
  // At midnight D+2 in Vietnam, include all activities ending before midnight D+1.
  const cutoff = new Date((Math.floor((now.getTime() + offset) / day) - 1) * day - offset);
  return {
    trang_thai: 'pending_completed',
    chi_tiet_hoat_dong: { thoi_gian_ket_thuc: { lt: cutoff } },
  };
}

@Injectable()
export class ActivitiesService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ActivitiesService.name);
  private activityStatusTimer?: NodeJS.Timeout;
  private checkingActivityStatuses = false;

  constructor(private readonly prisma: PrismaService, private readonly auth: AuthService, private readonly attendance: AttendanceService, private readonly proposals: ProposalsService) {}

  onApplicationBootstrap() {
    void this.updateDueActivityStatuses();
    this.activityStatusTimer = setInterval(() => void this.updateDueActivityStatuses(), 5000).unref();
  }

  onModuleDestroy() {
    clearInterval(this.activityStatusTimer);
  }

  private async updateDueActivityStatuses() {
    if (this.checkingActivityStatuses) return;
    this.checkingActivityStatuses = true;
    try {
      await this.prisma.$executeRaw`
        UPDATE hoat_dong AS activity
        JOIN chi_tiet_hoat_dong AS detail ON detail.id_hoat_dong = activity.id_hoat_dong
        SET activity.trang_thai = CASE
          WHEN detail.thoi_gian_ket_thuc <= UTC_TIMESTAMP() THEN 'pending_completed'
          ELSE 'progress'
        END
        WHERE (activity.trang_thai IN ('published', 'pending') AND detail.thoi_gian_bat_dau <= UTC_TIMESTAMP())
           OR (activity.trang_thai = 'progress' AND detail.thoi_gian_ket_thuc <= UTC_TIMESTAMP())
      `;
      const dueIncidents = await this.prisma.hoat_dong.findMany({
        where: { trang_thai: 'pending_issues', chi_tiet_hoat_dong: { thoi_gian_ket_thuc: { lte: new Date() } } },
        select: { id_hoat_dong: true },
      });
      for (const { id_hoat_dong: id } of dueIncidents) {
        try {
          await this.prisma.runInTransaction((tx) => this.applyOngoingTransition(tx, id, 'issues', undefined, true));
        } catch {
          this.logger.warn(`Could not close expired incident for activity ${id}. The next check will retry.`);
        }
      }
      const dueActivities = await this.prisma.hoat_dong.findMany({
        where: dueCompletion(new Date()), select: { id_hoat_dong: true },
      });
      for (const { id_hoat_dong: id } of dueActivities) {
        try {
          await this.completeActivity(id);
        } catch {
          this.logger.warn(`Could not complete activity ${id}. The next check will retry.`);
        }
      }
      await this.attendance.openDueSessions();
    } catch {
      this.logger.warn('Could not update due activity statuses. The next check will retry.');
    } finally {
      this.checkingActivityStatuses = false;
    }
  }

  async assignees(user: Principal, search = '', role?: 'staff' | 'leader') {
    if (user.role !== 'staff') throw new ForbiddenException();
    const roles = role === 'leader' ? leaderRoles : role === 'staff' ? [] : assigneeRoles;
    return this.prisma.nguoi_dung.findMany({ where: { AND: [eligibleAssignee], vai_tro: { ten_vai_tro: { in: roles } }, OR: [{ ten_dang_nhap: { contains: search } }, { ho_ten: { contains: search } }] }, take: 20, orderBy: { ten_dang_nhap: 'asc' }, select: { id_nguoi_dung: true, ten_dang_nhap: true, ho_ten: true } });
  }
  async read(user: Principal, id: number) {
    if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) throw new BadRequestException();
    if (user.role !== 'staff') throw new ForbiddenException();
    const activity = await this.prisma.hoat_dong.findFirst({ where: { id_hoat_dong: id, id_nguoi_tao: user.id }, include: { chi_tiet_hoat_dong: editorDetail } });
    if (!activity) throw new NotFoundException();
    const { chi_tiet_hoat_dong: detail, ...row } = activity;
    const { phan_cong_nhiem_vu: tasks, ...savedDetail } = detail ?? {};
    const [latest, cohorts] = await Promise.all([
      this.prisma.yeu_cau_duyet_hoat_dong.findFirst({ where: { id_hoat_dong: id }, orderBy: { lan_gui: 'desc' }, select: { id_yeu_cau_duyet: true, trang_thai: true, anh_chup_ho_so: true } }),
      this.prisma.hoat_dong_khoa_hoc.findMany({ where: { id_hoat_dong: id }, orderBy: { id_khoa_hoc: 'asc' }, select: { id_khoa_hoc: true } }),
    ]);
    const cohortIds = cohorts.map(({ id_khoa_hoc }) => id_khoa_hoc);
    const editable = row.trang_thai === 'draft' && latest?.trang_thai !== 'pending' &&
      (!detail || canPublishBeforeStart(detail.thoi_gian_bat_dau));
    const external = row.id_de_xuat !== null;
    const canPublish = editable && (latest?.trang_thai === 'approved' &&
      (latest.anh_chup_ho_so as { version?: string } | null)?.version === revision({ row, savedDetail: detail ? savedDetail : null, cohortIds }));
    return { id, status: row.trang_thai, editable, canPublish, revision: revision(activity), imageUrl: activityImageUrl(id, row.hinh_anh), imageName: activityImageName(row.hinh_anh),
      external,
      assignments: (tasks ?? []).map((task) => ({
        key: String(task.id_phan_cong), name: task.ten_nhiem_vu, userId: String(task.id_nguoi_dung),
        type: task.loai_nhiem_vu === 'leader' || task.loai_nhiem_vu === 'logistics' ? task.loai_nhiem_vu : 'member',
        description: task.mo_ta_nhiem_vu ?? '', assigneeName: task.nguoi_dung.ho_ten,
      })),
      reviewStatus: latest?.trang_thai ?? null, reviewId: latest?.id_yeu_cau_duyet ?? null,
      scope: row.pham_vi, facultyId: row.id_khoa, cohortIds, letterName: activityPlanName(row.cong_van),
      canRemove: editable && !latest && row.id_de_xuat === null && row.ke_hoach_hoat_dong === null && !tasks?.length,
      planUrl: activityPlanUrl(id, row.ke_hoach_hoat_dong), planName: activityPlanName(row.ke_hoach_hoat_dong),
      locationNote: detail?.ghi_chu_dia_diem ?? null,
      name: row.ten_hoat_dong, description: row.mo_ta, capacity: row.gioi_han_dang_ky, points: row.diem_hoat_dong,
      startAt: detail?.thoi_gian_bat_dau.toISOString() ?? null, endAt: detail?.thoi_gian_ket_thuc.toISOString() ?? null,
      location: detail?.dia_diem ?? null, latitude: detail?.vi_do ? Number(detail.vi_do) : null, longitude: detail?.kinh_do ? Number(detail.kinh_do) : null, requiresCheckout: detail?.yeu_cau_check_out ?? false,
    };
  }
  async scopeOptions(user: Principal) {
    if (user.role !== 'staff' && user.role !== 'admin') throw new ForbiddenException();
    const [faculties, cohorts] = await Promise.all([
      this.prisma.khoa.findMany({ orderBy: { ten_khoa: 'asc' } }),
      this.prisma.khoa_hoc.findMany({ orderBy: { ten_khoa_hoc: 'asc' } }),
    ]);
    return { faculties, cohorts };
  }
  async readSpreadsheet(user: Principal, file: ActivityImageUpload | undefined, preview: boolean) {
    if (user.role !== 'staff' && !(preview && assigneeRoles.includes(user.role))) throw new ForbiddenException();
    const sheets = readActivitySpreadsheet(file, preview);
    if (preview) return { sheets };
    const { faculty, cohorts, assignments, ...fields } = readActivityPlanFields(sheets);
    const [{ faculties, cohorts: availableCohorts }, accounts] = await Promise.all([
      this.scopeOptions(user),
      this.prisma.nguoi_dung.findMany({
        where: { ten_dang_nhap: { in: [...new Set(assignments.map(({ username }) => username))] }, ...eligibleAssignee },
        select: { id_nguoi_dung: true, ten_dang_nhap: true, ho_ten: true, vai_tro: { select: { ten_vai_tro: true } } },
      }),
    ]);
    const matchingFaculties = faculties.filter(({ id_khoa, ten_khoa }) => [id_khoa, ten_khoa].some((value) => planLookupKey(value) === faculty));
    if (faculty && matchingFaculties.length !== 1) throw new BadRequestException('Khoa trong tệp không xác định được. Kiểm tra tên hoặc mã khoa.');
    const cohortIds = cohorts.map((label) => {
      const matches = availableCohorts.filter(({ id_khoa_hoc, ten_khoa_hoc }) => [String(id_khoa_hoc), planLookupKey(ten_khoa_hoc)].includes(label));
      if (matches.length !== 1) throw new BadRequestException(`Không xác định được khóa học ${label}.`);
      return matches[0].id_khoa_hoc;
    });
    return { ...fields, facultyId: matchingFaculties[0]?.id_khoa ?? null, cohortIds: [...new Set(cohortIds)],
      assignments: assignments.map(({ username, type, name, description }) => {
        const account = accounts.find(({ ten_dang_nhap }) => planLookupKey(ten_dang_nhap) === planLookupKey(username));
        if (!account || (type === 'leader' && !leaderRoles.includes(account.vai_tro.ten_vai_tro))) {
          throw new BadRequestException(`Tài khoản ${username} không đủ điều kiện nhận nhiệm vụ ${type === 'leader' ? 'Chủ toạ' : type === 'logistics' ? 'Hậu cần' : 'Thành viên'}.`);
        }
        return { name, description, type, userId: String(account.id_nguoi_dung), assigneeName: account.ho_ten };
      }),
    };
  }
  previewEvidenceSpreadsheet(user: Principal, file?: ActivityImageUpload) {
    if (user.role !== 'staff' && !assigneeRoles.includes(user.role)) throw new ForbiddenException();
    return { sheets: readActivitySpreadsheet(file, true, taskEvidenceLimit) };
  }
  async plan(user: Principal, id: number) {
    if (user.role !== 'staff') throw new ForbiddenException();
    if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) throw new NotFoundException();
    const row = await this.prisma.hoat_dong.findFirst({ where: { id_hoat_dong: id, id_nguoi_tao: user.id }, select: { ke_hoach_hoat_dong: true } });
    return readActivityPlan(row?.ke_hoach_hoat_dong ?? null);
  }
  private async accessibleReview(db: Prisma.TransactionClient, user: Principal, id: number, forDecision = false) {
    if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) throw new NotFoundException();
    const review = await db.yeu_cau_duyet_hoat_dong.findUnique({
      where: { id_yeu_cau_duyet: id }, include: { hoat_dong: true },
    });
    if (!review) throw new NotFoundException();
    if (!forDecision && user.role === 'staff' && review.id_nguoi_gui === user.id) return review;
    if (review.id_nguoi_gui === user.id) throw new NotFoundException();
    const officer = await db.nguoi_dung.findUnique({ where: { id_nguoi_dung: user.id }, include: { vai_tro: true } });
    const submitted = (review.anh_chup_ho_so as { row: { pham_vi: string | null; id_khoa: string | null } }).row;
    if (!officer || officer.trang_thai !== 'active' || officer.vai_tro.ten_vai_tro !== user.role) throw new NotFoundException();
    const canReview = canReviewActivity(officer, submitted);
    if (forDecision && !canReview) throw new NotFoundException();
    if (review.trang_thai === 'pending' && canReview && ['draft', 'pending_approve'].includes(review.hoat_dong.trang_thai)) return review;
    const historicalDepartment = !forDecision && user.role === 'can_bo_chuc_nang' &&
      (officer.id_phong_ban !== ctsvDepartmentCode || canReviewActivity(officer, { pham_vi: 'toan_truong', id_khoa: null })) &&
      departmentalReviewScopes.includes(submitted.pham_vi ?? '') && review.thoi_gian_xu_ly !== null;
    const historicalFaculty = !forDecision && user.role === 'can_bo_khoa' && submitted.pham_vi === 'khoa_hoc' &&
      canReviewActivity(officer, { pham_vi: 'khoa', id_khoa: submitted.id_khoa });
    if ((canReview || historicalDepartment || historicalFaculty) && ['approved', 'rejected'].includes(review.trang_thai) &&
      await db.yeu_cau_duyet_hoat_dong.findFirst({
        where: { id_yeu_cau_duyet: id, ...linkedReviewHistory(user.id) }, select: { id_yeu_cau_duyet: true },
      })) return review;
    throw new NotFoundException();
  }
  async reviews(user: Principal) {
    if (user.role !== 'staff' && user.role !== 'can_bo_chuc_nang' && user.role !== 'can_bo_khoa') throw new ForbiddenException();
    const where: Prisma.yeu_cau_duyet_hoat_dongWhereInput = user.role === 'staff' ? { id_nguoi_gui: user.id } : { id_nguoi_gui: { not: user.id } };
    let canReview = false;
    if (user.role !== 'staff') {
      const officer = await this.prisma.nguoi_dung.findUnique({ where: { id_nguoi_dung: user.id }, include: { vai_tro: true } });
      if (!officer || officer.trang_thai !== 'active' || officer.vai_tro.ten_vai_tro !== user.role) throw new ForbiddenException();
      canReview = canReviewActivity(officer, { pham_vi: user.role === 'can_bo_khoa' ? 'khoa' : 'toan_truong', id_khoa: officer.id_khoa });
      if (!canReview && (user.role === 'can_bo_khoa' || officer.id_phong_ban === ctsvDepartmentCode)) throw new ForbiddenException();
      const history = { trang_thai: { in: ['approved', 'rejected'] }, ...(!canReview && { thoi_gian_xu_ly: { not: null } }), ...linkedReviewHistory(user.id) };
      if (user.role === 'can_bo_khoa') {
        where.AND = [
          { OR: ['khoa', 'khoa_hoc'].map((scope) => ({ anh_chup_ho_so: { path: '$.row.pham_vi', equals: scope } })) },
          { anh_chup_ho_so: { path: '$.row.id_khoa', equals: officer.id_khoa! } },
        ];
        where.OR = [{
          trang_thai: 'pending', hoat_dong: { trang_thai: { in: ['draft', 'pending_approve'] } },
          anh_chup_ho_so: { path: '$.row.pham_vi', equals: 'khoa' },
        }, history];
      } else {
        where.AND = [{ OR: departmentalReviewScopes.map((scope) => ({ anh_chup_ho_so: { path: '$.row.pham_vi', equals: scope } })) }];
        where.OR = [history];
        if (canReview) where.OR.unshift({
          trang_thai: 'pending',
          hoat_dong: { trang_thai: { in: ['draft', 'pending_approve'] } },
          OR: [
            { anh_chup_ho_so: { path: '$.row.pham_vi', equals: 'toan_truong' } },
            { anh_chup_ho_so: { path: '$.row.pham_vi', equals: 'khoa_hoc' } },
          ],
        });
      }
    }
    const reviews = await this.prisma.yeu_cau_duyet_hoat_dong.findMany({
      where, orderBy: { id_yeu_cau_duyet: 'desc' },
      select: { id_yeu_cau_duyet: true, id_hoat_dong: true, lan_gui: true, trang_thai: true, thoi_gian_gui: true, anh_chup_ho_so: true,
        hoat_dong: canReview && { select: { trang_thai: true } } },
    });
    return reviews.map(({ anh_chup_ho_so, hoat_dong, ...review }) => {
      const { row, savedDetail } = anh_chup_ho_so as {
        row: { ten_hoat_dong: string; id_de_xuat?: number | null; pham_vi: string };
        savedDetail?: { thoi_gian_bat_dau: string; thoi_gian_ket_thuc: string; dia_diem: string } | null;
      };
      const unitApproval = canReview && review.trang_thai === 'approved' &&
        (user.role === 'can_bo_khoa' ? row.pham_vi === 'khoa' : departmentalReviewScopes.includes(row.pham_vi));
      return { ...review, external: row.id_de_xuat != null, name: row.ten_hoat_dong,
        startAt: savedDetail?.thoi_gian_bat_dau ?? null, endAt: savedDetail?.thoi_gian_ket_thuc ?? null,
        ...(unitApproval && { approvedActivity: { status: hoat_dong.trang_thai, location: savedDetail?.dia_diem ?? null } }) };
    });
  }
  async review(user: Principal, id: number) {
    const { anh_chup_ho_so, hoat_dong, ...review } = await this.accessibleReview(this.prisma, user, id);
    const { row, savedDetail, cohortIds } = anh_chup_ho_so as {
      row: { ten_hoat_dong: string; mo_ta: string | null; pham_vi: string; id_khoa: string | null; ke_hoach_hoat_dong: string; cong_van: string | null; diem_hoat_dong: number; gioi_han_dang_ky: number | null };
      savedDetail: { thoi_gian_bat_dau: string; thoi_gian_ket_thuc: string; dia_diem: string; ghi_chu_dia_diem: string | null };
      cohortIds: number[];
    };
    const [faculty, cohorts] = await Promise.all([
      row.id_khoa ? this.prisma.khoa.findUnique({ where: { id_khoa: row.id_khoa }, select: { ten_khoa: true } }) : null,
      cohortIds.length ? this.prisma.khoa_hoc.findMany({ where: { id_khoa_hoc: { in: cohortIds } }, select: { id_khoa_hoc: true, ten_khoa_hoc: true } }) : [],
    ]);
    return { ...review, external: hoat_dong.id_de_xuat !== null, activityStatus: hoat_dong.trang_thai, name: row.ten_hoat_dong, description: row.mo_ta, scope: row.pham_vi,
      facultyId: row.id_khoa, cohortIds, detail: savedDetail, points: row.diem_hoat_dong, capacity: row.gioi_han_dang_ky,
      audience: [
        row.id_khoa && (faculty?.ten_khoa ?? row.id_khoa),
        cohortIds.map((cohortId) => cohorts.find(({ id_khoa_hoc }) => id_khoa_hoc === cohortId)?.ten_khoa_hoc ?? String(cohortId)).join(', '),
      ].filter(Boolean).join(' · '),
      planName: activityPlanName(row.ke_hoach_hoat_dong), letterName: activityPlanName(row.cong_van) };
  }
  async reviewDocument(user: Principal, id: number, kind: 'plan' | 'letter') {
    const review = await this.accessibleReview(this.prisma, user, id);
    const { row } = review.anh_chup_ho_so as { row: { cong_van: string | null; ke_hoach_hoat_dong: string } };
    return readActivityPlan(kind === 'plan' ? row.ke_hoach_hoat_dong : row.cong_van);
  }
  async decideReview(user: Principal, id: number, decision: 'approved' | 'rejected', reason?: string) {
    if (user.role !== 'can_bo_chuc_nang' && user.role !== 'can_bo_khoa') throw new ForbiddenException();
    if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) throw new NotFoundException();
    if (decision === 'rejected' && !reason?.trim()) throw new BadRequestException('Nhập lý do từ chối.');
    return this.prisma.runInTransaction(async (tx) => {
      await this.auth.lockForWrite(tx, user, user.role);
      const target = await tx.yeu_cau_duyet_hoat_dong.findUnique({ where: { id_yeu_cau_duyet: id }, select: { id_hoat_dong: true } });
      if (!target) throw new NotFoundException();
      await tx.$queryRaw`SELECT id_hoat_dong FROM hoat_dong WHERE id_hoat_dong = ${target.id_hoat_dong} FOR UPDATE`;
      const review = await this.accessibleReview(tx, user, id, true);
      const rejectionReason = decision === 'rejected' ? reason!.trim() : null;
      if (review.id_nguoi_duyet === user.id && review.trang_thai === decision && review.ly_do_tu_choi === rejectionReason) {
        return { id, status: decision, thoi_gian_xu_ly: review.thoi_gian_xu_ly };
      }
      if (review.trang_thai !== 'pending' || !['draft', 'pending_approve'].includes(review.hoat_dong.trang_thai)) throw new ConflictException('Hồ sơ đã được xử lý.');
      const { thoi_gian_xu_ly } = await tx.yeu_cau_duyet_hoat_dong.update({ where: { id_yeu_cau_duyet: id }, data: {
        id_nguoi_duyet: user.id, trang_thai: decision, ly_do_tu_choi: rejectionReason, thoi_gian_xu_ly: new Date(),
      }, select: { thoi_gian_xu_ly: true } });
      await tx.hoat_dong.update({ where: { id_hoat_dong: target.id_hoat_dong }, data: { trang_thai: 'draft' } });
      await tx.thong_bao.create({ data: {
        id_hoat_dong: target.id_hoat_dong, id_yeu_cau_duyet: id, loai_thong_bao: 'ACTIVITY_REVIEW_DECIDED',
        tieu_de: decision === 'approved' ? 'Hồ sơ hoạt động đã được duyệt' : 'Hồ sơ hoạt động bị từ chối',
        noi_dung: review.hoat_dong.ten_hoat_dong, nguoi_nhan_thong_bao: { create: { id_nguoi_dung: review.id_nguoi_gui } },
      } });
      return { id, status: decision, thoi_gian_xu_ly };
    });
  }
  async withdrawReview(user: Principal, id: number, reviewId: number) {
    if (user.role !== 'staff') throw new ForbiddenException();
    return this.prisma.runInTransaction(async (tx) => {
      await this.auth.lockForWrite(tx, user, 'staff');
      await tx.$queryRaw`SELECT id_hoat_dong FROM hoat_dong WHERE id_hoat_dong = ${id} FOR UPDATE`;
      const activity = await tx.hoat_dong.findFirst({ where: { id_hoat_dong: id, id_nguoi_tao: user.id }, include: {
        yeu_cau_duyet_hoat_dong: { orderBy: { lan_gui: 'desc' }, take: 1 },
      } });
      if (!activity) throw new NotFoundException();
      const review = activity.yeu_cau_duyet_hoat_dong[0];
      if (review?.id_yeu_cau_duyet !== reviewId) throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Hồ sơ đã thay đổi.' });
      if (review.trang_thai === 'withdrawn' && activity.trang_thai === 'draft') return { id, status: 'draft' };
      if (review.trang_thai !== 'pending' || !['draft', 'pending_approve'].includes(activity.trang_thai)) {
        throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Hồ sơ đã được xử lý.' });
      }
      await tx.yeu_cau_duyet_hoat_dong.update({ where: { id_yeu_cau_duyet: review.id_yeu_cau_duyet }, data: { trang_thai: 'withdrawn', thoi_gian_xu_ly: new Date() } });
      await tx.hoat_dong.update({ where: { id_hoat_dong: id }, data: { trang_thai: 'draft' } });
      return { id, status: 'draft' };
    });
  }

  async image(request: IncomingMessage, id: number) {
    if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) throw new NotFoundException();
    const row = await this.prisma.hoat_dong.findUnique({ where: { id_hoat_dong: id }, select: {
      hinh_anh: true, trang_thai: true, id_nguoi_tao: true, pham_vi: true, id_khoa: true,
    } });
    if (!row?.hinh_anh) throw new NotFoundException();
    const restricted = row.pham_vi === 'khoa' || row.pham_vi === 'khoa_hoc';
    const published = await this.prisma.hoat_dong.findFirst({
      where: { id_hoat_dong: id, hinh_anh: row.hinh_anh, ...publicActivityEligibility }, include: publicActivityEvidence,
    });
    if (!published || !hasPublicActivityEvidence(published)) {
      let user: Principal;
      try { user = await this.auth.current(request); }
      catch (error) { if (error instanceof UnauthorizedException) throw new NotFoundException(); throw error; }
      if (!['published', 'pending', 'progress', 'pending_completed', 'completed', 'issues', 'cancelled', 'pending_issues'].includes(row.trang_thai) && !(user.role === 'staff' && row.id_nguoi_tao === user.id)) {
        if (!restricted || ['draft', 'pending_approve'].includes(row.trang_thai)) throw new NotFoundException();
      }
      if (restricted && user.role !== 'staff' && user.role !== 'admin') {
        const actor = await this.prisma.nguoi_dung.findUniqueOrThrow({ where: { id_nguoi_dung: user.id }, include: { vai_tro: true } });
        if (isStudentRole(user.role) && user.type === 'student') {
          if (!await this.prisma.hoat_dong.findFirst({ where: { id_hoat_dong: id, OR: studentActivityScope(actor) }, select: { id_hoat_dong: true } })) throw new NotFoundException();
        } else {
          if (!canReviewActivity(actor, row)) throw new NotFoundException();
        }
      }
    }
    return readActivityImage(row.hinh_anh);
  }
  async removeDraft(user: Principal, id: number) {
    if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) throw new BadRequestException();
    if (user.role !== 'staff') throw new ForbiddenException();
    const result = await this.prisma.runInTransaction(async (tx) => {
      await this.auth.lockForWrite(tx, user, 'staff');
      await tx.$queryRaw`SELECT id_hoat_dong FROM hoat_dong WHERE id_hoat_dong = ${id} FOR UPDATE`;
      const where = { id_hoat_dong: id };
      const draft = await tx.hoat_dong.findFirst({
        where: { ...where, id_nguoi_tao: user.id },
        select: {
          trang_thai: true, id_de_xuat: true, ke_hoach_hoat_dong: true, hinh_anh: true,
          yeu_cau_duyet_hoat_dong: { orderBy: { lan_gui: 'desc' }, take: 1, select: { trang_thai: true } },
          chi_tiet_hoat_dong: { select: { id_chi_tiet_hoat_dong: true, thoi_gian_bat_dau: true } },
        },
      });
      if (!draft) throw new NotFoundException();
      const review = draft.yeu_cau_duyet_hoat_dong[0];
      const start = draft.chi_tiet_hoat_dong?.thoi_gian_bat_dau;
      const expired = !!start && !canPublishBeforeStart(start);
      if (draft.trang_thai === 'cancelled' && expired) return { removed: true };
      if (draft.trang_thai !== 'draft') throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Chỉ có thể xóa bản nháp.' });
      if (expired) {
        await tx.hoat_dong.update({ where, data: { trang_thai: 'cancelled' } });
        return { removed: true };
      }
      if (review) throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Chỉ có thể gỡ hồ sơ đã hết hạn công bố.' });
      if (draft.id_de_xuat !== null || draft.ke_hoach_hoat_dong !== null) throw new ConflictException({
        code: 'STATE_CONFLICT', message: draft.id_de_xuat !== null ? 'Bản nháp liên kết với đề xuất nên không thể xóa.' : 'Bản nháp có tệp kế hoạch đã lưu nên không thể xóa.',
      });
      const detailId = draft.chi_tiet_hoat_dong?.id_chi_tiet_hoat_dong;
      if (detailId !== undefined) {
        await tx.$queryRaw`SELECT id_chi_tiet_hoat_dong FROM chi_tiet_hoat_dong WHERE id_chi_tiet_hoat_dong = ${detailId} FOR UPDATE`;
      }
      const linked = await tx.hoat_dong.findUniqueOrThrow({ where, select: {
        _count: { select: { dang_ky_hoat_dong: true, thong_bao: true } },
        chi_tiet_hoat_dong: { select: { _count: { select: {
          phan_cong_nhiem_vu: true,
          phien_diem_danh: { where: { OR: [
            { trang_thai: { not: 'scheduled' } },
            { ket_qua_diem_danh: { some: {} } },
          ] } },
        } } } },
      } });
      if (linked.chi_tiet_hoat_dong?._count.phien_diem_danh) {
        throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Bản nháp có phiên đã mở hoặc có kết quả điểm danh nên không thể xóa.' });
      }
      if (linked._count.dang_ky_hoat_dong || linked._count.thong_bao ||
        linked.chi_tiet_hoat_dong?._count.phan_cong_nhiem_vu) {
        throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Bản nháp đã có dữ liệu liên quan nên không thể xóa.' });
      }
      await tx.hoat_dong.delete({ where });
      return { image: draft.hinh_anh };
    });
    if (result.removed) return { removed: true };
    await discardActivityImage(result.image);
    return { deleted: true };
  }

  async taskEvidence(user: Principal, id: number, taskId: number) {
    if (user.role !== 'staff' && !assigneeRoles.includes(user.role)) throw new ForbiddenException();
    if ([id, taskId].some((value) => !Number.isSafeInteger(value) || value < 1 || value > 4294967295)) throw new BadRequestException();
    const task = await this.prisma.phan_cong_nhiem_vu.findFirst({
      where: {
        id_phan_cong: taskId, trang_thai: { in: ['pending_review', 'completed'] }, chi_tiet_hoat_dong: { id_hoat_dong: id },
        OR: [{ id_nguoi_dung: user.id }, ...(user.role === 'staff' ? [{
          chi_tiet_hoat_dong: { hoat_dong: { id_nguoi_tao: user.id } },
        }] : [])],
      },
      select: { id_phan_cong: true },
    });
    if (!task) throw new NotFoundException();
    return readTaskEvidence(task.id_phan_cong);
  }

  async completeTask(user: Principal, id: number, taskId: number, evidence?: ActivityImageUpload, approve = false) {
    if (user.role !== 'staff' && !assigneeRoles.includes(user.role)) throw new ForbiddenException();
    if ([id, taskId].some((value) => !Number.isSafeInteger(value) || value < 1 || value > 4294967295)) throw new BadRequestException();
    return this.prisma.runInTransaction(async (tx) => {
      await this.auth.lockForWrite(tx, user, user.role);
      await tx.$queryRaw`SELECT id_hoat_dong FROM hoat_dong WHERE id_hoat_dong = ${id} FOR UPDATE`;
      const row = await tx.hoat_dong.findUnique({ where: { id_hoat_dong: id }, include: { chi_tiet_hoat_dong: true } });
      if (!row?.chi_tiet_hoat_dong) throw new NotFoundException();
      const owner = user.role === 'staff' && row.id_nguoi_tao === user.id;
      if (approve && !owner) throw new ForbiddenException();
      if (isStudentRole(user.role) && user.type !== 'student') throw new ForbiddenException();
      const task = await tx.phan_cong_nhiem_vu.findFirst({
        where: { id_phan_cong: taskId, id_chi_tiet_hoat_dong: row.chi_tiet_hoat_dong.id_chi_tiet_hoat_dong,
          ...(!owner && { id_nguoi_dung: user.id }), trang_thai: { in: ['assigned', 'in_progress', 'pending_review', 'completed'] } },
        select: { trang_thai: true, id_nguoi_dung: true, loai_nhiem_vu: true },
      });
      if (!task) throw new NotFoundException();
      if (['draft', 'pending_approve', 'cancelled', 'issues'].includes(row.trang_thai)) throw new ConflictException();
      if (user.role === 'staff' && (!owner || task.id_nguoi_dung === user.id)) throw new ForbiddenException();
      if (task.trang_thai === 'completed') return { id: taskId, status: 'completed' };
      if (approve) {
        if (task.trang_thai !== 'pending_review' || evidence) throw new ConflictException();
        await readTaskEvidence(taskId);
      } else {
        if (task.trang_thai === 'pending_review') return { id: taskId, status: 'pending_review' };
        if (!owner && Date.now() > taskDeadline(row.chi_tiet_hoat_dong, task.loai_nhiem_vu).getTime()) {
          throw new ConflictException({ code: 'DEADLINE_PASSED', message: 'Đã hết hạn nộp minh chứng. Vui lòng liên hệ nhân viên phụ trách hoạt động.' });
        }
        if (!evidence) throw new BadRequestException('Tải lên minh chứng hoàn thành trước khi xác nhận.');
        await storeTaskEvidence(taskId, evidence);
      }
      const status = approve ? 'completed' : 'pending_review';
      await tx.phan_cong_nhiem_vu.update({ where: { id_phan_cong: taskId }, data: { trang_thai: status } });
      return { id: taskId, status };
    });
  }

  async cancel(user: Principal, id: number, reason: string) {
    if (user.role !== 'staff') throw new ForbiddenException();
    if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) throw new BadRequestException();
    return this.prisma.runInTransaction(async (tx) => {
      await this.auth.lockForWrite(tx, user, 'staff');
      await tx.$queryRaw`SELECT id_hoat_dong FROM hoat_dong WHERE id_hoat_dong = ${id} FOR UPDATE`;
      const where = { id_hoat_dong: id };
      const activity = await tx.hoat_dong.findFirst({ where: { ...where, id_nguoi_tao: user.id }, include: {
        dang_ky_hoat_dong: { where: { trang_thai: 'registered' }, select: { id_nguoi_dung: true } },
        chi_tiet_hoat_dong: { include: { phan_cong_nhiem_vu: { select: { id_nguoi_dung: true } } } },
      } });
      if (!activity) throw new NotFoundException();
      const detail = activity.chi_tiet_hoat_dong;
      if (activity.trang_thai !== 'published' || !detail || !beforeRegistrationDeadline(detail.thoi_gian_bat_dau)) {
        throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Chỉ có thể hủy hoạt động còn mở đăng ký.' });
      }
      await tx.hoat_dong.update({ where, data: { trang_thai: 'cancelled' } });
      const recipients = new Set([...activity.dang_ky_hoat_dong, ...(detail?.phan_cong_nhiem_vu ?? [])].map((row) => row.id_nguoi_dung));
      if (recipients.size) {
        await tx.thong_bao.create({ data: {
          id_hoat_dong: id, loai_thong_bao: 'NOTI-01', tieu_de: 'Hoạt động đã hủy bỏ',
          noi_dung: `${activity.ten_hoat_dong}. Lý do: ${reason}`,
          nguoi_nhan_thong_bao: { create: [...recipients].map((id_nguoi_dung) => ({ id_nguoi_dung })) },
        } });
      }
      return { id, status: 'cancelled' };
    });
  }

  async transitionOngoing(user: Principal, id: number, status: 'pending_completed' | 'pending_issues' | 'progress' | 'issues', reason?: string) {
    if (user.role !== 'staff') throw new ForbiddenException();
    if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) throw new BadRequestException();
    if (status === 'pending_issues' && !reason?.trim()) throw new BadRequestException();
    return this.prisma.runInTransaction(async (tx) => {
      await this.auth.lockForWrite(tx, user, 'staff');
      return this.applyOngoingTransition(tx, id, status, reason);
    });
  }

  async finalize(user: Principal, id: number) {
    if (user.role !== 'staff') throw new ForbiddenException();
    if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) throw new BadRequestException();
    return this.completeActivity(id, user);
  }

  private completeActivity(id: number, user?: Principal) {
    return this.prisma.runInTransaction(async (tx) => {
      if (user) await this.auth.lockForWrite(tx, user, 'staff');
      await tx.$queryRaw`SELECT id_hoat_dong FROM hoat_dong WHERE id_hoat_dong = ${id} FOR UPDATE`;
      const where = { id_hoat_dong: id };
      const activity = await tx.hoat_dong.findFirst({
        where: user ? where : { ...where, ...dueCompletion(new Date()) },
        select: { trang_thai: true, ten_hoat_dong: true, id_nguoi_tao: true, chi_tiet_hoat_dong: {
          select: { id_chi_tiet_hoat_dong: true },
        } },
      });
      if (!activity) {
        if (user) throw new NotFoundException();
        return;
      }
      if (user && activity.id_nguoi_tao !== user.id) throw new ForbiddenException();
      if (activity.trang_thai === 'completed') return { id, status: 'completed' };
      const detail = activity.chi_tiet_hoat_dong;
      if (activity.trang_thai !== 'pending_completed' || !detail) {
        throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Hoạt động chưa ở trạng thái chờ chốt kết quả.' });
      }
      await this.attendance.assertCheckoutClosed(tx, detail.id_chi_tiet_hoat_dong);
      const registrations = await tx.dang_ky_hoat_dong.findMany({
        where: { ...where, trang_thai: 'registered' },
        select: { id_dang_ky: true, id_nguoi_dung: true, ket_qua_diem_danh: {
          where: { phien_diem_danh: { id_chi_tiet_hoat_dong: detail.id_chi_tiet_hoat_dong } },
          select: { id_phien_diem_danh: true },
        } },
      });
      const completed = registrations.filter(({ ket_qua_diem_danh: results }) => results.length > 0);
      const completedIds = new Set(completed.map(({ id_dang_ky }) => id_dang_ky));
      const groups = [
        { status: 'completed', rows: completed, code: 'NOTI-13', title: 'Bạn đã hoàn thành hoạt động' },
        { status: 'missed', rows: registrations.filter(({ id_dang_ky }) => !completedIds.has(id_dang_ky)), code: 'NOTI-14', title: 'Bạn chưa đủ lượt điểm danh' },
      ] as const;
      for (const { status, rows, code, title } of groups) {
        if (!rows.length) continue;
        await tx.dang_ky_hoat_dong.updateMany({
          where: { ...where, id_dang_ky: { in: rows.map(({ id_dang_ky }) => id_dang_ky) }, trang_thai: 'registered' },
          data: { trang_thai: status },
        });
        await tx.thong_bao.create({ data: {
          ...where, loai_thong_bao: code, tieu_de: title, noi_dung: activity.ten_hoat_dong,
          nguoi_nhan_thong_bao: { create: rows.map(({ id_nguoi_dung }) => ({ id_nguoi_dung })) },
        } });
      }
      await tx.hoat_dong.update({ where, data: { trang_thai: 'completed' } });
      return { id, status: 'completed' };
    });
  }

  private async applyOngoingTransition(tx: Prisma.TransactionClient, id: number,
    status: 'pending_completed' | 'pending_issues' | 'progress' | 'issues', reason?: string, onlyExpired = false) {
    await tx.$queryRaw`SELECT id_hoat_dong FROM hoat_dong WHERE id_hoat_dong = ${id} FOR UPDATE`;
    const where = { id_hoat_dong: id };
    const activity = await tx.hoat_dong.findUnique({
      where,
      select: {
        ten_hoat_dong: true, trang_thai: true,
        chi_tiet_hoat_dong: { select: { thoi_gian_bat_dau: true, thoi_gian_ket_thuc: true } },
        dang_ky_hoat_dong: { where: { trang_thai: 'registered' }, select: { id_nguoi_dung: true } },
      },
    });
    const now = Date.now();
    if (onlyExpired && (activity?.trang_thai !== 'pending_issues' ||
      !activity.chi_tiet_hoat_dong || activity.chi_tiet_hoat_dong.thoi_gian_ket_thuc.getTime() > now)) return;
    if (!activity) throw new NotFoundException();
    const detail = activity.chi_tiet_hoat_dong;
    const fromIncident = status === 'progress' || status === 'issues';
    if (activity.trang_thai !== (fromIncident ? 'pending_issues' : 'progress') || !detail ||
      now < detail.thoi_gian_bat_dau.getTime() ||
      ((status === 'pending_issues' || status === 'progress') && now >= detail.thoi_gian_ket_thuc.getTime())) {
      throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Không thể thực hiện thao tác ở trạng thái hoặc khung giờ hiện tại.' });
    }
    await tx.hoat_dong.update({ where, data: { trang_thai: status } });
    const notification = status === 'pending_issues'
      ? { loai_thong_bao: 'NOTI-10', tieu_de: 'Hoạt động đang xử lý sự cố', noi_dung: `${activity.ten_hoat_dong}. Lý do: ${reason}` }
      : status === 'progress'
        ? { loai_thong_bao: 'NOTI-11', tieu_de: 'Hoạt động đã tiếp tục', noi_dung: activity.ten_hoat_dong }
        : status === 'issues'
          ? { loai_thong_bao: 'NOTI-12', tieu_de: 'Hoạt động kết thúc do sự cố', noi_dung: activity.ten_hoat_dong }
          : null;
    if (notification && activity.dang_ky_hoat_dong.length) {
      await tx.thong_bao.create({ data: {
        id_hoat_dong: id, ...notification,
        nguoi_nhan_thong_bao: { create: activity.dang_ky_hoat_dong },
      } });
    }
    return { id, status };
  }

  async save(user: Principal, body: DraftDto, id?: number, expectedRevision?: string, image?: ActivityImageUpload, plan?: ActivityImageUpload, letter?: ActivityImageUpload) {
    if (body.proposalId !== undefined && (id !== undefined || !body.submitReview)) throw new BadRequestException();
    if (id !== undefined && (!Number.isSafeInteger(id) || id < 1 || id > 4294967295)) throw new BadRequestException();
    if (user.role !== 'staff') throw new ForbiddenException();
    if ((id === undefined && !body.submitReview) || (body.submitReview && body.publish)) {
      throw new BadRequestException({ code: 'REVIEW_REQUIRED', message: 'Hoạt động mới phải được gửi xét duyệt trước khi công bố.' });
    }
    if (body.submitReview && !body.submissionId) throw new BadRequestException('Thiếu mã gửi hồ sơ.');
    if (body.attendanceSessions && (id !== undefined || body.attendanceSessions.some((session) => !session))) {
      throw new BadRequestException();
    }
    if (body.assignments?.some((row) => !row)) throw new BadRequestException();
    if (body.saveAssignments && (id === undefined || !body.assignments || body.publish || body.submitReview ||
      image || plan || letter || body.removeImage || body.removePlan || body.removeLetter)) throw new BadRequestException();
    if ((body.assignments?.map(({ type }) => type) ?? body.assignmentTypes ?? []).filter((type) => type === 'leader').length > 1) {
      throw new BadRequestException({ code: 'DUPLICATE_LEADER', message: 'Mỗi hoạt động chỉ có thể có một nhiệm vụ Chủ toạ.' });
    }
    if (body.publish && body.assignments?.filter(({ type }) => type === 'leader').length !== 1) {
      throw new BadRequestException({ code: 'LEADER_REQUIRED', message: 'Chọn đúng một nhiệm vụ Chủ toạ trước khi công bố.' });
    }
    if ((image && body.removeImage) || (plan && body.removePlan) || (letter && body.removeLetter)) throw new BadRequestException();
    let imageKey: string | null | undefined;
    let planKey: string | null | undefined;
    let letterKey: string | null | undefined;
    try {
      imageKey = image ? await storeActivityImage(image) : body.removeImage ? null : undefined;
      planKey = plan ? await storeActivityPlan(plan) : body.removePlan ? null : undefined;
      letterKey = letter ? await storeActivityPlan(letter) : body.removeLetter ? null : undefined;
      const result = await this.saveDraft(user, body, id, expectedRevision, imageKey, planKey, letterKey);
      await Promise.all((result.replayed ? [imageKey, planKey, letterKey] : [result.previousImage, result.previousPlan]).map(discardActivityImage));
      return { id: result.id, status: body.publish ? 'published' : body.submitReview ? 'pending_approve' : 'draft', reviewId: result.reviewId };
    } catch (error) {
      for (const key of [imageKey, planKey, letterKey]) {
        if (!key) continue;
        const referenced = await this.prisma.hoat_dong.findFirst({ where: { OR: [{ hinh_anh: key }, { ke_hoach_hoat_dong: key }, { cong_van: key }] }, select: { id_hoat_dong: true } }).catch(() => undefined);
        if (referenced === null) await discardActivityImage(key);
      }
      throw error;
    }
  }

  private saveDraft(user: Principal, body: DraftDto, id?: number, expectedRevision?: string, imageKey?: string | null, planKey?: string | null, letterKey?: string | null) {
    return this.prisma.runInTransaction(async (tx) => {
      let previousImage: string | null = null;
      let previousPlan: string | null = null;
      let scope: string | null = body.scope ?? null;
      let facultyId = body.facultyId ?? null;
      let cohortIds = [...new Set(body.cohortIds)].sort((a, b) => a - b);
      let latest: { id_yeu_cau_duyet: number; lan_gui: number; trang_thai: string; anh_chup_ho_so: Prisma.JsonValue } | null = null;
      let hasPlan: boolean;
      let reviewId: number | undefined;

      let requiresCheckout = id === undefined;
      const ids = [...new Set(body.assignments?.map(({ userId }) => userId))];
      if (body.publish) {
        const lockIds = [...new Set([user.id, ...ids])].sort((a, b) => a - b);
        await tx.$queryRaw`SELECT id_nguoi_dung FROM nguoi_dung WHERE id_nguoi_dung IN (${Prisma.join(lockIds)}) ORDER BY id_nguoi_dung FOR UPDATE`;
      }
      await this.auth.lockForWrite(tx, user, 'staff');
      if (body.submitReview && body.submissionId) {
        const sent = await tx.yeu_cau_duyet_hoat_dong.findUnique({
          where: { id_nguoi_gui_ma_gui: { id_nguoi_gui: user.id, ma_gui: body.submissionId } },
          select: { id_hoat_dong: true, id_yeu_cau_duyet: true, hoat_dong: { select: { id_de_xuat: true } } },
        });
        if (sent) {
          if ((id !== undefined && id !== sent.id_hoat_dong) || (id === undefined && (body.proposalId ?? null) !== sent.hoat_dong.id_de_xuat)) throw new ConflictException('Mã gửi đã được dùng cho hoạt động khác.');
          return { id: sent.id_hoat_dong, reviewId: sent.id_yeu_cau_duyet, replayed: true };
        }
      }
      if (body.submitReview) {
        // Lock before the activity so leadership changes and decisions can finish without a lock cycle.
        await tx.$queryRaw`SELECT id_vai_tro FROM vai_tro WHERE ten_vai_tro IN ('can_bo_chuc_nang', 'can_bo_khoa') ORDER BY id_vai_tro FOR UPDATE`;
      }
      const proposal = body.proposalId === undefined ? null : await this.proposals.lockForSubmission(tx, body.proposalId);
      if (proposal && planKey === undefined) planKey = proposal.tep_ke_hoach;
      hasPlan = Boolean(planKey);
      const people = ids.length ? await tx.nguoi_dung.findMany({ where: {
        id_nguoi_dung: { in: ids }, ...eligibleAssignee,
      }, select: { id_nguoi_dung: true, vai_tro: { select: { ten_vai_tro: true } } } }) : [];
      if (ids.length !== people.length) throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Người phụ trách đã chọn không còn khả dụng.' });
      const leader = body.assignments?.find(({ type }) => type === 'leader');
      if (leader && !people.some((person) => person.id_nguoi_dung === leader.userId && leaderRoles.includes(person.vai_tro.ten_vai_tro))) {
        throw new BadRequestException({ code: 'INVALID_LEADER_ROLE', message: 'Chủ toạ phải là cán bộ khoa hoặc cán bộ chức năng đang hoạt động.' });
      }
      if (id !== undefined) {
        await tx.$queryRaw`SELECT id_hoat_dong FROM hoat_dong WHERE id_hoat_dong = ${id} FOR UPDATE`;
        const current = await tx.hoat_dong.findFirst({ where: { id_hoat_dong: id, id_nguoi_tao: user.id }, include: { chi_tiet_hoat_dong: editorDetail } });
        if (!current) throw new NotFoundException();
        if (current.trang_thai !== 'draft' || revision(current) !== expectedRevision) throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Hoạt động đã thay đổi hoặc không còn là bản nháp. Vui lòng tải lại.' });
        if (current.chi_tiet_hoat_dong && !canPublishBeforeStart(current.chi_tiet_hoat_dong.thoi_gian_bat_dau)) {
          throw new ConflictException({ code: 'DEADLINE_PASSED', message: 'Hoạt động đã hết hạn chỉnh sửa.' });
        }
        latest = await tx.yeu_cau_duyet_hoat_dong.findFirst({ where: { id_hoat_dong: id }, orderBy: { lan_gui: 'desc' } });
        if (latest?.trang_thai === 'pending') throw new ConflictException('Hồ sơ đang chờ xét duyệt.');
        if (body.saveAssignments) {
          if (!current.chi_tiet_hoat_dong) throw new BadRequestException('Nhập lịch hoạt động trước khi lưu phân công.');
          await replaceDraftAssignments(tx, current.chi_tiet_hoat_dong.id_chi_tiet_hoat_dong, body.assignments!);
          return { id, previousImage, previousPlan };
        }
        if (latest && !body.submitReview && !body.publish) throw new ConflictException('Gửi xét duyệt để lưu thay đổi cho hồ sơ.');
        if (body.publish && latest?.trang_thai !== 'approved') {
          throw new ConflictException({ code: 'REVIEW_REQUIRED', message: 'Hồ sơ cần được duyệt trước khi công bố.' });
        }
        if (!body.scope) {
          scope = current.pham_vi;
          facultyId = current.id_khoa;
          cohortIds = (await tx.hoat_dong_khoa_hoc.findMany({
            where: { id_hoat_dong: id }, orderBy: { id_khoa_hoc: 'asc' },
          })).map(({ id_khoa_hoc }) => id_khoa_hoc);
        }
        hasPlan = Boolean(planKey === undefined ? current.ke_hoach_hoat_dong : planKey);
        if (!latest && imageKey !== undefined) previousImage = current.hinh_anh;
        if (!latest && planKey !== undefined) previousPlan = current.ke_hoach_hoat_dong;
        const detail = current.chi_tiet_hoat_dong;
        requiresCheckout = detail?.yeu_cau_check_out ?? false;
        if (body.startAt) validateScheduleTime(new Date(body.startAt), detail?.thoi_gian_bat_dau);
        if (body.endAt) validateScheduleTime(new Date(body.endAt), detail?.thoi_gian_ket_thuc);
        if (detail) {
          const where = { id_chi_tiet_hoat_dong: detail.id_chi_tiet_hoat_dong };
          const changedSessionInputs =
            (body.startAt !== undefined && (body.startAt ? Date.parse(body.startAt) : null) !== detail.thoi_gian_bat_dau.getTime()) ||
            (body.endAt !== undefined && (body.endAt ? Date.parse(body.endAt) : null) !== detail.thoi_gian_ket_thuc.getTime()) ||
            (body.latitude !== undefined && body.latitude !== (detail.vi_do === null ? null : Number(detail.vi_do))) ||
            (body.longitude !== undefined && body.longitude !== (detail.kinh_do === null ? null : Number(detail.kinh_do)));
          if (changedSessionInputs && await tx.phien_diem_danh.count({ where })) {
            throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Hủy cấu hình phiên điểm danh trước khi đổi lịch hoặc vị trí ghim.' });
          }
        }
        body = { ...body,
          description: body.description === undefined ? current.mo_ta : body.description,
          capacity: body.capacity === undefined ? current.gioi_han_dang_ky : body.capacity,
          points: body.points ?? current.diem_hoat_dong,
          startAt: body.startAt === undefined ? detail?.thoi_gian_bat_dau.toISOString() ?? null : body.startAt,
          endAt: body.endAt === undefined ? detail?.thoi_gian_ket_thuc.toISOString() ?? null : body.endAt,
          location: body.location === undefined ? detail?.dia_diem ?? null : body.location,
          locationNote: body.locationNote === undefined ? detail?.ghi_chu_dia_diem ?? null : body.locationNote,
          latitude: body.latitude === undefined ? detail?.vi_do == null ? null : Number(detail.vi_do) : body.latitude,
          longitude: body.longitude === undefined ? detail?.kinh_do == null ? null : Number(detail.kinh_do) : body.longitude,
        };
      }
      if (body.submitReview) {
        if (!hasPlan) throw new BadRequestException({ code: 'PLAN_REQUIRED', message: 'Đính kèm kế hoạch để gửi xét duyệt.' });
        if (!scope || !['khoa', 'khoa_hoc', 'toan_truong'].includes(scope) || (scope === 'khoa' && !facultyId) || (scope === 'khoa_hoc' && !cohortIds.length) ||
          (scope === 'toan_truong' && (facultyId || cohortIds.length))) {
          throw new BadRequestException({ code: 'INVALID_SCOPE', message: 'Chọn phạm vi và đối tượng tham gia phù hợp.' });
        }
      }
      if (facultyId) {
        const faculty = await tx.khoa.findUnique({ where: { id_khoa: facultyId }, select: { id_khoa: true } });
        if (!faculty) throw new BadRequestException('Khoa không hợp lệ.');
        facultyId = faculty.id_khoa;
      }
      if (cohortIds.length && await tx.khoa_hoc.count({ where: { id_khoa_hoc: { in: cohortIds } } }) !== cohortIds.length) {
        throw new BadRequestException('Khóa học không hợp lệ.');
      }
      const hasDates = !!body.startAt && !!body.endAt;
      if (id === undefined && hasDates) {
        validateScheduleTime(new Date(body.startAt!));
        validateScheduleTime(new Date(body.endAt!));
      }
      if (body.attendanceSessions?.length && (!hasDates || body.latitude == null || body.longitude == null)) {
        throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Nhập lịch và ghim vị trí trước khi lưu phiên điểm danh.' });
      }
      if (hasDates && [body.startAt!, body.endAt!].some((value) => { const year = new Date(value).getUTCFullYear(); return year < 1000 || year > 9999; })) throw new BadRequestException();
      if (!!body.startAt !== !!body.endAt || (hasDates && (new Date(body.endAt!).getTime() <= new Date(body.startAt!).getTime() || !/(Z|[+-]\d\d:\d\d)$/.test(body.startAt!) || !/(Z|[+-]\d\d:\d\d)$/.test(body.endAt!)))) {
        throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Nhập đủ thời gian bắt đầu/kết thúc có múi giờ; thời gian kết thúc phải sau bắt đầu.' });
      }
      if (body.publish || body.submitReview) {
        const missing = [
          ...(!hasDates ? ['Nhập đủ giờ bắt đầu và kết thúc.'] : []),
          ...(!body.location?.trim() ? ['Nhập địa điểm.'] : []),
          ...(body.latitude == null || body.longitude == null ? ['Ghim vị trí trên bản đồ.'] : []),
        ];
        if (missing.length) throw new BadRequestException({ code: 'PUBLISH_INCOMPLETE', message: missing.join(' ') });
        if (!canPublishBeforeStart(new Date(body.startAt!))) {
          throw new BadRequestException({ code: 'DEADLINE_PASSED', message: 'Hoạt động đã đến giờ bắt đầu và hết hạn công bố.' });
        }
      }
      if (body.publish && id !== undefined && await tx.dang_ky_hoat_dong.count({ where: { id_hoat_dong: id, id_nguoi_dung: { in: ids }, trang_thai: 'registered' } })) {
        throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Người phụ trách đã đăng ký tham gia hoạt động này.' });
      }
      if (body.publish && requiresCheckout && id !== undefined) {
        const sessions = await tx.phien_diem_danh.findMany({
          where: { chi_tiet_hoat_dong: { id_hoat_dong: id }, trang_thai: 'scheduled' },
          select: { loai_diem_danh: true },
        });
        if (!sessions.some((session) => session.loai_diem_danh === 'check_in') ||
          !sessions.some((session) => session.loai_diem_danh === 'check_out')) {
          throw new BadRequestException({ code: 'ATTENDANCE_SESSIONS_REQUIRED', message: 'Cấu hình cả phiên Check-in và Check-out trước khi công bố hoạt động.' });
        }
      }
      if (body.publish) {
        const start = new Date(body.startAt!), end = new Date(body.endAt!);
        const clashes = await tx.phan_cong_nhiem_vu.count({ where: {
          id_nguoi_dung: { in: ids }, chi_tiet_hoat_dong: {
            thoi_gian_bat_dau: { lt: end }, thoi_gian_ket_thuc: { gt: start },
            hoat_dong: { trang_thai: { in: ['published', 'pending', 'progress', 'pending_issues', 'pending_completed'] } },
          },
        } });
        if (clashes) {
          throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Người phụ trách có lịch trùng với hoạt động khác.' });
        }
      }
      const data = { pham_vi: scope, id_khoa: facultyId, ...(letterKey !== undefined && { cong_van: letterKey }), ten_hoat_dong: body.name, mo_ta: body.description?.trim() || null, gioi_han_dang_ky: body.capacity ?? null, diem_hoat_dong: body.points ?? 0, ...(imageKey !== undefined && { hinh_anh: imageKey }), ...(planKey !== undefined && { ke_hoach_hoat_dong: planKey }) };
      const row = id === undefined ? await tx.hoat_dong.create({ data: { ...data, id_nguoi_tao: user.id, trang_thai: 'draft', ...(proposal && { id_de_xuat: proposal.id_de_xuat, id_don_vi: proposal.id_don_vi }) } }) : await tx.hoat_dong.update({ where: { id_hoat_dong: id }, data });
      if (body.scope) {
        await tx.hoat_dong_khoa_hoc.deleteMany({ where: { id_hoat_dong: row.id_hoat_dong } });
        if (cohortIds.length) await tx.hoat_dong_khoa_hoc.createMany({
          data: cohortIds.map((id_khoa_hoc) => ({ id_hoat_dong: row.id_hoat_dong, id_khoa_hoc })),
        });
      }
      if (hasDates) {
        const detail = { thoi_gian_bat_dau: new Date(body.startAt!), thoi_gian_ket_thuc: new Date(body.endAt!), dia_diem: body.location ?? null, ghi_chu_dia_diem: body.locationNote?.trim() || null, vi_do: body.latitude ?? null, kinh_do: body.longitude ?? null, yeu_cau_check_out: requiresCheckout };
        const savedDetail = await tx.chi_tiet_hoat_dong.upsert({ where: { id_hoat_dong: row.id_hoat_dong }, create: { ...detail, id_hoat_dong: row.id_hoat_dong }, update: detail });
        if (body.attendanceSessions?.length) await this.attendance.configureNewActivity(tx, savedDetail, body.attendanceSessions);
        if (body.assignments) await replaceDraftAssignments(tx, savedDetail.id_chi_tiet_hoat_dong, body.assignments);
        const version = revision({ row, savedDetail, cohortIds });
        if (body.publish && (latest?.anh_chup_ho_so as { version?: string } | null)?.version !== version) {
          throw new ConflictException({ code: 'REVIEW_REQUIRED', message: 'Nội dung đã thay đổi. Gửi xét duyệt lại trước khi công bố.' });
        }
        if (body.submitReview) {
          const facultyReview = usesFacultyReview({ pham_vi: scope, id_khoa: facultyId });
          const role = facultyReview ? 'can_bo_khoa' : 'can_bo_chuc_nang';
          const positions = facultyReview ? facultyReviewPositions : departmentReviewPositions;
          const reviewers = await tx.nguoi_dung.findMany({
            where: {
              trang_thai: 'active', id_nguoi_dung: { not: user.id },
              loai_nguoi_dung: { in: positions },
              vai_tro: { ten_vai_tro: role },
              ...(facultyReview ? { id_khoa: facultyId } : { phong_ban: { is: { id_phong_ban: ctsvDepartmentCode } } }),
            },
            select: { id_nguoi_dung: true, id_phong_ban: true, loai_nguoi_dung: true }, orderBy: { id_nguoi_dung: 'asc' },
          });
          if (!reviewers.length || new Set(reviewers.map(({ id_phong_ban, loai_nguoi_dung }) => JSON.stringify([facultyReview ? facultyId : id_phong_ban, loai_nguoi_dung]))).size !== reviewers.length) {
            throw new ConflictException({ code: 'REVIEWER_UNAVAILABLE', message: 'Chưa xác định được trưởng hoặc phó hợp lệ cho phạm vi này.' });
          }
          const review = await tx.yeu_cau_duyet_hoat_dong.create({
            data: { id_hoat_dong: row.id_hoat_dong, id_nguoi_gui: user.id, id_nguoi_duyet: reviewers[0].id_nguoi_dung,
              lan_gui: (latest?.lan_gui ?? 0) + 1, ma_gui: body.submissionId,
              anh_chup_ho_so: JSON.parse(JSON.stringify({ version, row, savedDetail, cohortIds })) as Prisma.InputJsonObject },
          });
          reviewId = review.id_yeu_cau_duyet;
          await tx.hoat_dong.update({ where: { id_hoat_dong: row.id_hoat_dong }, data: { trang_thai: 'pending_approve' } });
          if (proposal) await this.proposals.recordSubmission(tx, proposal.id_de_xuat, user.id);
          await tx.thong_bao.create({ data: {
            id_hoat_dong: row.id_hoat_dong, id_yeu_cau_duyet: review.id_yeu_cau_duyet, loai_thong_bao: 'ACTIVITY_REVIEW_SUBMITTED',
            tieu_de: latest ? 'Hồ sơ hoạt động được gửi lại' : 'Có yêu cầu xét duyệt hoạt động',
            noi_dung: row.ten_hoat_dong, nguoi_nhan_thong_bao: { create: reviewers.map(({ id_nguoi_dung }) => ({ id_nguoi_dung })) },
          } });
        }
        if (body.publish) {
          await tx.hoat_dong.update({ where: { id_hoat_dong: row.id_hoat_dong }, data: { trang_thai: 'published' } });
          await tx.thong_bao.create({ data: {
            id_hoat_dong: row.id_hoat_dong, id_yeu_cau_duyet: latest?.id_yeu_cau_duyet, loai_thong_bao: 'NOTI-03', tieu_de: 'Bạn được phân công nhiệm vụ',
            noi_dung: row.ten_hoat_dong, nguoi_nhan_thong_bao: { create: ids.map((id_nguoi_dung) => ({ id_nguoi_dung })) },
          } });
        }
      } else {
        if (body.assignments?.length || (id !== undefined && body.assignments === undefined && await tx.phan_cong_nhiem_vu.count({
          where: { chi_tiet_hoat_dong: { id_hoat_dong: id } },
        }))) throw new BadRequestException('Nhập lịch hoạt động trước khi lưu phân công.');
        if (body.location || body.locationNote || body.latitude != null || body.longitude != null || requiresCheckout) throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Nhập đủ lịch trước khi lưu địa điểm, tọa độ hoặc cấu hình điểm danh.' });
        await tx.chi_tiet_hoat_dong.deleteMany({ where: { id_hoat_dong: row.id_hoat_dong } });
      }
      return { id: row.id_hoat_dong, previousImage, previousPlan, reviewId };
    });
  }
}
