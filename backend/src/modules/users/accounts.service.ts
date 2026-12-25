import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { hashPassword } from '../../common/security/password';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService, isStudentRole, type Principal } from '../auth/auth.service';
import type { AccountsQuery, CreateAccountDto, CreateDepartmentDto, DeleteDepartmentDto, RenameFacultyDto, UpdateAccountDto, UpdateDepartmentLeadershipDto } from './accounts.dto';

const accountSelect = {
  id_nguoi_dung: true, ten_dang_nhap: true, ho_ten: true, email: true, so_dien_thoai: true,
  trang_thai: true, loai_nguoi_dung: true, id_khoa: true, id_khoa_hoc: true,
  khoa_hoc: { select: { ten_khoa_hoc: true } },
  khoa: { select: { ten_khoa: true } }, vai_tro: { select: { ten_vai_tro: true } },
  id_phong_ban: true, phong_ban: { select: { ten_phong_ban: true } },
} satisfies Prisma.nguoi_dungSelect;
const pageSize = 10;
const accountStatusLabels = { active: 'dang hoat dong', pending_activation: 'cho kich hoat', pending_faceio: 'cho dang ky khuon mat', locked: 'da khoa' };
const headType = (role: string) => role === 'can_bo_khoa' ? 'truong_khoa' : role === 'can_bo_chuc_nang' ? 'truong_phong' : null;
const leadershipTypes = {
  can_bo_khoa: ['truong_khoa', 'pho_khoa'],
  can_bo_chuc_nang: ['truong_phong', 'pho_phong'],
};
const positionCodes = (type: string) => type === 'truong_phong' || type === 'pho_phong' ? [type, `${type}_ctsv`] : [type];
const leadershipSelect = { id_nguoi_dung: true, ten_dang_nhap: true, ho_ten: true, loai_nguoi_dung: true, trang_thai: true } as const;

function leadershipScope(role: 'can_bo_khoa' | 'can_bo_chuc_nang', code: string) {
  return {
    vai_tro: { ten_vai_tro: role },
    ...(role === 'can_bo_khoa' ? { id_khoa: code } : { id_phong_ban: code }),
  };
}

async function lockLeadership(tx: Prisma.TransactionClient) {
  // Serialize changes from account creation, account edits and the department dialog.
  await tx.$queryRaw`SELECT id_vai_tro FROM vai_tro WHERE ten_vai_tro IN ('can_bo_chuc_nang', 'can_bo_khoa') ORDER BY id_vai_tro FOR UPDATE`;
}

async function assertNoPendingReviews(tx: Prisma.TransactionClient, role: keyof typeof leadershipTypes, code: string) {
  if (role === 'can_bo_chuc_nang' && code !== 'CTSV') return;
  const pending = await tx.yeu_cau_duyet_hoat_dong.findFirst({
    where: { trang_thai: 'pending', hoat_dong: role === 'can_bo_khoa'
      ? { trang_thai: { in: ['draft', 'pending_approve'] }, pham_vi: { in: ['khoa', 'khoa_hoc'] }, id_khoa: code }
      : { trang_thai: { in: ['draft', 'pending_approve'] }, OR: [{ pham_vi: 'toan_truong' }, { pham_vi: 'khoa_hoc', id_khoa: null }] } },
    select: { id_yeu_cau_duyet: true },
  });
  if (pending) throw new ConflictException('Vui lòng xử lý hết hồ sơ đang chờ xét duyệt trước khi thay người giữ chức trách.');
}

async function assertPositionVacant(tx: Prisma.TransactionClient, role: keyof typeof leadershipTypes, code: string, position: string, except?: number) {
  const current = await tx.nguoi_dung.findFirst({
    where: { ...leadershipScope(role, code), loai_nguoi_dung: { in: positionCodes(position) }, ...(except && { id_nguoi_dung: { not: except } }) },
    select: { id_nguoi_dung: true },
  });
  if (current) throw new ConflictException('Chức trách đã có người giữ. Vui lòng cập nhật trong danh mục Phòng ban.');
}

function leadershipDetails(officers: Prisma.nguoi_dungGetPayload<{ select: typeof leadershipSelect }>[], types: string[]) {
  const holders = (type: string) => officers.filter(({ loai_nguoi_dung }) => positionCodes(type).includes(loai_nguoi_dung ?? ''));
  const heads = holders(types[0]);
  const deputies = holders(types[1]);
  return {
    heads: heads.map(({ ho_ten }) => ho_ten),
    deputies: deputies.map(({ ho_ten }) => ho_ten),
    headId: heads.length === 1 ? heads[0].id_nguoi_dung : null,
    deputyId: deputies.length === 1 ? deputies[0].id_nguoi_dung : null,
    candidates: officers.map(({ id_nguoi_dung, ho_ten, ten_dang_nhap, trang_thai }) => ({
      id: id_nguoi_dung, name: ho_ten, username: ten_dang_nhap, active: trang_thai === 'active',
    })),
  };
}

function inferCohort({ role, username }: Pick<CreateAccountDto, 'role' | 'username'>) {
  const prefix = isStudentRole(role) ? /^(\d{2})./.exec(username)?.[1] : undefined;
  return prefix ? `K${prefix}` : null;
}

@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService, private readonly auth: AuthService) {}

  faculties() {
    return this.prisma.khoa.findMany({ select: { id_khoa: true, ten_khoa: true }, orderBy: { ten_khoa: 'asc' } });
  }

  departmentOptions() {
    return this.prisma.phong_ban.findMany({
      select: { id_phong_ban: true, ten_phong_ban: true }, orderBy: { ten_phong_ban: 'asc' },
    });
  }

  async departments() {
    const [faculties, departments] = await Promise.all([
      this.prisma.khoa.findMany({
        orderBy: { ten_khoa: 'asc' },
        select: { id_khoa: true, ten_khoa: true, nguoi_dung: {
          where: { vai_tro: { ten_vai_tro: 'can_bo_khoa' }, OR: [{ trang_thai: 'active' }, { loai_nguoi_dung: { in: leadershipTypes.can_bo_khoa } }] },
          orderBy: [{ ho_ten: 'asc' }, { id_nguoi_dung: 'asc' }],
          select: leadershipSelect,
        } },
      }),
      this.prisma.phong_ban.findMany({
        orderBy: { ten_phong_ban: 'asc' },
        select: { id_phong_ban: true, ten_phong_ban: true, nguoi_dung: {
          where: { vai_tro: { ten_vai_tro: 'can_bo_chuc_nang' }, OR: [{ trang_thai: 'active' }, { loai_nguoi_dung: { in: leadershipTypes.can_bo_chuc_nang.flatMap(positionCodes) } }] },
          orderBy: [{ ho_ten: 'asc' }, { id_nguoi_dung: 'asc' }],
          select: leadershipSelect,
        } },
      }),
    ]);
    return [
      ...faculties.map(({ id_khoa, ten_khoa, nguoi_dung }) => ({
        kind: 'faculty', code: id_khoa, name: ten_khoa,
        ...leadershipDetails(nguoi_dung, leadershipTypes.can_bo_khoa),
      })),
      ...departments.map(({ id_phong_ban, ten_phong_ban, nguoi_dung }) => ({
        kind: 'department', code: id_phong_ban, name: ten_phong_ban,
        ...leadershipDetails(nguoi_dung, leadershipTypes.can_bo_chuc_nang),
      })),
    ];
  }

  async removeDepartment(principal: Principal, { kind, code }: DeleteDepartmentDto) {
    return this.prisma.runInTransaction(async (tx) => {
      await this.auth.lockForWrite(tx, principal, 'admin');
      await lockLeadership(tx);
      const faculty = kind === 'faculty';
      const [unit] = faculty ? await tx.$queryRaw<{ code: string }[]>`SELECT id_khoa AS code FROM khoa WHERE id_khoa = ${code} FOR UPDATE`
        : await tx.$queryRaw<{ code: string }[]>`SELECT id_phong_ban AS code FROM phong_ban WHERE id_phong_ban = ${code} FOR UPDATE`;
      if (!unit) throw new NotFoundException('Không tìm thấy đơn vị.');
      const account = await tx.nguoi_dung.findFirst({
        where: faculty ? { id_khoa: code } : { id_phong_ban: code }, select: { id_nguoi_dung: true },
      });
      const activity = faculty && await tx.hoat_dong.findFirst({ where: { id_khoa: code }, select: { id_hoat_dong: true } });
      const request = faculty && await tx.yeu_cau_duyet_hoat_dong.findFirst({
        where: { anh_chup_ho_so: { path: '$.row.id_khoa', equals: unit.code } }, select: { id_yeu_cau_duyet: true },
      });
      if (account || activity || request) throw new ConflictException('Đơn vị còn dữ liệu liên kết nên không thể xóa.');
      if (faculty) await tx.khoa.delete({ where: { id_khoa: code } });
      else await tx.phong_ban.delete({ where: { id_phong_ban: code } });
      return { success: true };
    });
  }

  async createDepartment(principal: Principal, { kind, code, name }: CreateDepartmentDto) {
    try {
      return await this.prisma.runInTransaction(async (tx) => {
        await this.auth.lockForWrite(tx, principal, 'admin');
        if (kind === 'faculty') await tx.khoa.create({ data: { id_khoa: code, ten_khoa: name } });
        else await tx.phong_ban.create({ data: { id_phong_ban: code, ten_phong_ban: name } });
        return { kind, code, name, ...leadershipDetails([], []) };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Mã đơn vị đã tồn tại trong danh mục này.');
      }
      throw error;
    }
  }

  async updateDepartmentLeadership(principal: Principal, { kind, code, newCode, name, headId, deputyId }: UpdateDepartmentLeadershipDto) {
    if (headId !== null && headId === deputyId) throw new BadRequestException('Mỗi cán bộ chỉ được giữ một chức trách.');
    const role = kind === 'faculty' ? 'can_bo_khoa' : 'can_bo_chuc_nang';
    const types = leadershipTypes[role];
    return this.prisma.runInTransaction(async (tx) => {
      await this.auth.lockForWrite(tx, principal, 'admin');
      await lockLeadership(tx);
      const unit = kind === 'faculty' ? await tx.khoa.findUnique({ where: { id_khoa: code } })
        : await tx.phong_ban.findUnique({ where: { id_phong_ban: code } });
      if (!unit) throw new NotFoundException('Không tìm thấy đơn vị.');
      const unitCode = 'id_khoa' in unit ? unit.id_khoa : unit.id_phong_ban;
      const nextCode = newCode ?? unitCode;
      if (nextCode !== unitCode) {
        if (kind === 'department' && (unitCode.toUpperCase() === 'CTSV' || nextCode.toUpperCase() === 'CTSV')) {
          throw new ConflictException('Mã CTSV được dành riêng cho Phòng Công tác sinh viên.');
        }
        if (kind === 'faculty' && await tx.yeu_cau_duyet_hoat_dong.findFirst({
          where: { anh_chup_ho_so: { path: '$.row.id_khoa', equals: unitCode } }, select: { id_yeu_cau_duyet: true },
        })) {
          throw new ConflictException('Khoa đã có hồ sơ xét duyệt sử dụng mã hiện tại.');
        }
      }
      const scope = leadershipScope(role, unitCode);
      const heldTypes = types.flatMap(positionCodes);
      const ids = [headId, deputyId].filter((id): id is number => id !== null);
      const holders = await tx.nguoi_dung.findMany({ where: { ...scope, loai_nguoi_dung: { in: heldTypes } }, select: leadershipSelect });
      if (holders.some(({ id_nguoi_dung, loai_nguoi_dung }) => id_nguoi_dung !== (positionCodes(types[0]).includes(loai_nguoi_dung ?? '') ? headId : deputyId))) {
        await assertNoPendingReviews(tx, role, unitCode);
      }
      for (const id of ids) {
        await tx.$queryRaw`SELECT id_nguoi_dung FROM nguoi_dung WHERE id_nguoi_dung = ${id} FOR UPDATE`;
        const candidate = await tx.nguoi_dung.findFirst({ where: { ...scope, id_nguoi_dung: id }, select: leadershipSelect });
        if (!candidate || (candidate.trang_thai !== 'active' &&
          !positionCodes(id === headId ? types[0] : types[1]).includes(candidate.loai_nguoi_dung ?? ''))) {
          throw new BadRequestException('Chọn cán bộ đang hoạt động và thuộc đúng đơn vị.');
        }
      }
      await tx.nguoi_dung.updateMany({
        where: { ...scope, loai_nguoi_dung: { in: heldTypes }, id_nguoi_dung: { notIn: ids } },
        data: { loai_nguoi_dung: 'staff' },
      });
      for (const [index, id] of [headId, deputyId].entries()) {
        if (id !== null && !holders.some((holder) => holder.id_nguoi_dung === id &&
          positionCodes(types[index]).includes(holder.loai_nguoi_dung ?? ''))) {
          await tx.nguoi_dung.update({ where: { id_nguoi_dung: id }, data: { loai_nguoi_dung: types[index] } });
        }
      }
      const officers = await tx.nguoi_dung.findMany({
        where: { ...scope, OR: [{ trang_thai: 'active' }, { loai_nguoi_dung: { in: heldTypes } }] },
        orderBy: [{ ho_ten: 'asc' }, { id_nguoi_dung: 'asc' }], select: leadershipSelect,
      });
      if (name !== undefined || nextCode !== unitCode) {
        try {
          if (kind === 'faculty') await tx.khoa.update({ where: { id_khoa: unitCode }, data: { id_khoa: nextCode, ten_khoa: name } });
          else await tx.phong_ban.update({ where: { id_phong_ban: unitCode }, data: { id_phong_ban: nextCode, ten_phong_ban: name } });
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            throw new ConflictException('Mã đơn vị đã tồn tại trong danh mục này.');
          }
          throw error;
        }
      }
      return { kind, code: nextCode, name: name ?? ('ten_khoa' in unit ? unit.ten_khoa : unit.ten_phong_ban), ...leadershipDetails(officers, types) };
    });
  }

  async renameFaculty({ code, name }: RenameFacultyDto) {
    try {
      await this.prisma.khoa.update({ where: { id_khoa: code }, data: { ten_khoa: name } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('Không tìm thấy khoa.');
      }
      throw error;
    }
  }
  async create(principal: Principal, input: CreateAccountDto) {
    const [account] = await this.createAccounts(principal, [input]);
    return account;
  }

  assertLocalProvisioning() {
    if (process.env.NODE_ENV !== 'development' || process.env.AUTH_PASSWORD_ONLY !== 'true') throw new ServiceUnavailableException();
  }

  async createAccounts(principal: Principal, inputs: CreateAccountDto[]) {
    this.assertLocalProvisioning();
    if (inputs.some(({ role }) => isStudentRole(role)) && process.env.FACE_ENROLLMENT_DEMO !== 'true') throw new ServiceUnavailableException();
    const entries: { input: CreateAccountDto; passwordHash: string; cohortName: string | null }[] = [];
    for (const input of inputs) entries.push({ input, passwordHash: await hashPassword('12345678'), cohortName: inferCohort(input) });
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.auth.lockForWrite(tx, principal, 'admin');
        if (entries.some(({ input }) => input.position || input.head)) await lockLeadership(tx);
        const cohortNames = [...new Set(entries.flatMap(({ cohortName }) => cohortName ? [cohortName] : []))].sort();
        if (cohortNames.length) await tx.khoa_hoc.createMany({
          data: cohortNames.map((name) => ({ ten_khoa_hoc: name })), skipDuplicates: true,
        });
        const cohorts = cohortNames.length ? await tx.khoa_hoc.findMany({ where: { ten_khoa_hoc: { in: cohortNames } } }) : [];
        const cohortIds = new Map(cohorts.map(({ ten_khoa_hoc, id_khoa_hoc }) => [ten_khoa_hoc.toUpperCase(), id_khoa_hoc]));
        const accounts: Prisma.nguoi_dungGetPayload<{ select: typeof accountSelect }>[] = [];
        for (const { input, passwordHash, cohortName } of entries) {
          const facultyId = input.faculty?.trim();
          const faculty = facultyId ? await tx.khoa.findUnique({ where: { id_khoa: facultyId }, select: { id_khoa: true } }) : null;
          const departmentId = input.department?.trim();
          const department = departmentId ? await tx.phong_ban.findUnique({ where: { id_phong_ban: departmentId }, select: { id_phong_ban: true } }) : null;
          const roleCode = input.role === 'user' ? 'sinh_vien' : input.role;
          const role = await tx.vai_tro.findUnique({ where: { ten_vai_tro: roleCode }, select: { id_vai_tro: true } });
          if ((facultyId && !faculty) || !role) throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Khoa hoặc vai trò không hợp lệ.' });
          const student = isStudentRole(roleCode);
          const chief = headType(roleCode);
          const position = input.position ?? (input.head ? 'head' : undefined);
          if (roleCode === 'can_bo_chuc_nang' ? !department : !!departmentId) {
            throw new BadRequestException('Đơn vị công tác không hợp lệ với vai trò.');
          }
          if (position && !chief) throw new BadRequestException('Vai trò này không có chức trách.');
          if (input.head !== undefined && input.position !== undefined) throw new BadRequestException('Chỉ gửi một lựa chọn chức trách.');
          if (roleCode === 'can_bo_khoa' && !faculty) throw new BadRequestException('Chọn khoa cho cán bộ khoa.');
          const cohortId = cohortName ? cohortIds.get(cohortName) : null;
          if (cohortId === undefined) throw new ServiceUnavailableException();
          const type = student ? 'student' : position === 'head' ? chief :
            position === 'deputy' ? (roleCode === 'can_bo_khoa' ? 'pho_khoa' : 'pho_phong') : 'staff';
          if (position && type) {
            if (roleCode === 'can_bo_khoa' && faculty) await assertPositionVacant(tx, roleCode, faculty.id_khoa, type);
            if (roleCode === 'can_bo_chuc_nang' && department) await assertPositionVacant(tx, roleCode, department.id_phong_ban, type);
          }
          accounts.push(await tx.nguoi_dung.create({
            select: accountSelect,
            data: {
              ten_dang_nhap: input.username, mat_khau: passwordHash, ho_ten: input.name.trim(), email: input.email,
              id_khoa: faculty?.id_khoa ?? null, id_phong_ban: department?.id_phong_ban ?? null, id_khoa_hoc: cohortId, id_vai_tro: role.id_vai_tro,
              loai_nguoi_dung: type,
              trang_thai: student ? 'pending_faceio' : 'active',
            },
          }));
        }
        return accounts;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, ...(inputs.length > 1 && { timeout: 20000 }) });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({ code: 'DUPLICATE', message: 'Mã số định danh hoặc email đã được sử dụng.' });
      }
      throw error;
    }
  }

  async inspectImport(inputs: CreateAccountDto[]) {
    const [faculties, departments, existing] = await Promise.all([
      this.faculties(),
      this.departmentOptions(),
      this.prisma.nguoi_dung.findMany({
        where: { OR: [{ ten_dang_nhap: { in: inputs.map(({ username }) => username) } }, { email: { in: inputs.map(({ email }) => email) } }] },
        select: { ten_dang_nhap: true, email: true },
      }),
    ]);
    const key = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const unitNameKey = (value: string) => value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('vi');
    const duplicatesInFile = (value: string, index: number, values: string[]) =>
      !!value && values.some((item, position) => position !== index && key(item) === key(value));
    const usernames = inputs.map(({ username }) => username);
    const emails = inputs.map(({ email }) => email);
    return inputs.map((input, index) => {
      const errors: string[] = [];
      const faculty = input.faculty;
      const department = input.department;
      let departmentError = 'Đơn vị công tác không hợp lệ với vai trò.';
      let matchedDepartment = department ? departments.find(({ id_phong_ban }) => id_phong_ban === department) ??
        departments.find(({ id_phong_ban }) => key(id_phong_ban) === key(department)) : undefined;
      if (department && !matchedDepartment && input.role === 'can_bo_chuc_nang') {
        const matches = departments.filter(({ ten_phong_ban }) => unitNameKey(ten_phong_ban) === unitNameKey(department));
        if (matches.length === 1) [matchedDepartment] = matches;
        else if (matches.length > 1) departmentError = 'Tên đơn vị bị trùng. Vui lòng nhập mã đơn vị.';
      }
      let matchedFaculty = faculty ? (faculties.find(({ id_khoa }) => id_khoa === faculty) ??
        faculties.find(({ id_khoa }) => key(id_khoa) === key(faculty))) : undefined;
      if (faculty && !matchedFaculty) {
        const name = unitNameKey(faculty);
        const matches = faculties.filter(({ ten_khoa }) => unitNameKey(ten_khoa) === name);
        if (matches.length === 1) [matchedFaculty] = matches;
        else errors.push(matches.length ? 'Tên khoa bị trùng. Vui lòng nhập mã khoa.' : 'Khoa không hợp lệ.');
      }
      if (existing.some(({ ten_dang_nhap, email }) => key(ten_dang_nhap) === key(input.username) || key(email) === key(input.email))) {
        errors.push('Tài khoản đã có sẵn.');
      }
      if (duplicatesInFile(input.username, index, usernames) || duplicatesInFile(input.email, index, emails)) {
        errors.push('Trùng lặp');
      }
      if (input.role === 'can_bo_khoa' && !faculty) errors.push('Cán bộ khoa phải thuộc một khoa.');
      if (input.role === 'can_bo_chuc_nang' ? !matchedDepartment : !!department) errors.push(departmentError);
      if (isStudentRole(input.role) && process.env.FACE_ENROLLMENT_DEMO !== 'true') errors.push('Chưa bật đăng ký khuôn mặt.');
      return { errors, matchedFaculty, matchedDepartment, cohortName: inferCohort(input) };
    });
  }

  list(query: AccountsQuery) {
    const search = query.search?.trim();
    const id = search && /^\d{1,10}$/.test(search) ? Number(search) : 0;
    const statusSearch = search?.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd').replace(/\s+/g, ' ');
    const matchingStatuses = statusSearch && statusSearch.length >= 3 ? Object.entries(accountStatusLabels)
      .filter(([status, label]) => status === statusSearch || label.includes(statusSearch)).map(([status]) => status) : [];
    const where: Prisma.nguoi_dungWhereInput = {
      ...(search && { OR: [
        { ho_ten: { contains: search } }, { ten_dang_nhap: { contains: search } }, { email: { contains: search } },
        ...(id > 0 && id <= 4294967295 ? [{ id_nguoi_dung: id }] : []),
        ...(matchingStatuses.length ? [{ trang_thai: { in: matchingStatuses } }] : []),
      ] }),
      vai_tro: { ten_vai_tro: { not: 'admin', ...(query.role && { equals: query.role }) } },
      ...(query.status && { trang_thai: query.status }),
      ...(query.type && { loai_nguoi_dung: query.type }),
      ...(query.faculty && { id_khoa: query.faculty }),
      ...(query.department && { id_phong_ban: query.department }),
      ...(query.cohortId && { id_khoa_hoc: query.cohortId }),
    };
    const field = { id: 'id_nguoi_dung', name: 'ho_ten', username: 'ten_dang_nhap', email: 'email' } as const;
    const page = Number(query.page ?? 1);
    return this.prisma.$transaction(async (tx) => {
      const total = await tx.nguoi_dung.count({ where });
      const items = await tx.nguoi_dung.findMany({
        where, select: accountSelect, skip: (page - 1) * pageSize, take: pageSize,
        orderBy: [{ [field[query.sort ?? 'id']]: query.direction ?? 'asc' }, { id_nguoi_dung: 'asc' }],
      });
      return { items, total, page, pageSize };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async detail(id: number) {
    const account = await this.prisma.nguoi_dung.findUnique({ where: { id_nguoi_dung: id }, select: accountSelect });
    if (!account) throw new NotFoundException();
    return account;
  }

  async setLocked(principal: Principal, id: number, locked: boolean) {
    const status = await this.prisma.runInTransaction(async (tx) => {
      await this.auth.lockForWrite(tx, principal, 'admin');
      await tx.$queryRaw`SELECT id_nguoi_dung FROM nguoi_dung WHERE id_nguoi_dung = ${id} FOR UPDATE`;
      const where = { id_nguoi_dung: id };
      const account = await tx.nguoi_dung.findUnique({ where, select: {
        trang_thai: true, thong_tin_khoa: true, loai_nguoi_dung: true, vai_tro: { select: { ten_vai_tro: true } },
        thong_tin_sinh_trac: { select: { mau_khuon_mat: true } },
      } });
      if (!account) throw new NotFoundException('Không tìm thấy tài khoản.');
      const role = account.vai_tro.ten_vai_tro;
      if (role !== 'staff' && !isStudentRole(role)) throw new ForbiddenException('Chỉ có thể khóa hoặc mở tài khoản Quản lý hoặc Người dùng.');
      if (locked) {
        if (account.trang_thai === 'locked') return 'locked';
        if (account.trang_thai !== 'active') throw new ConflictException('Chỉ có thể khóa tài khoản đang hoạt động.');
        await tx.nguoi_dung.update({ where, data: {
          trang_thai: 'locked', thong_tin_khoa: { previousStatus: account.trang_thai, generation: randomUUID() },
        } });
        return 'locked';
      }
      if (account.trang_thai !== 'locked') throw new ConflictException('Chỉ có thể mở tài khoản đang khóa.');
      const lock = account.thong_tin_khoa as { previousStatus?: string; generation?: string } | null;
      if (!lock?.previousStatus || !['active', 'pending_activation', 'pending_faceio'].includes(lock.previousStatus) || !lock.generation) {
        throw new ConflictException('Chưa xác minh được trạng thái trước khi khóa tài khoản.');
      }
      if (lock.previousStatus === 'active' && process.env.FACE_ENROLLMENT_DEMO === 'true' && isStudentRole(role) &&
          (account.loai_nguoi_dung !== 'student' || !account.thong_tin_sinh_trac?.mau_khuon_mat)) {
        throw new ConflictException('Tài khoản chưa đáp ứng điều kiện xác minh khuôn mặt.');
      }
      await tx.nguoi_dung.update({ where, data: { trang_thai: lock.previousStatus } });
      return lock.previousStatus;
    });
    if (locked) await this.auth.revokeAccountAccess(id);
    return { status };
  }

  async update(principal: Principal, id: number, body: UpdateAccountDto) {
    try {
      return await this.prisma.runInTransaction(async (tx) => {
        await this.auth.lockForWrite(tx, principal, 'admin');
        const where = { id_nguoi_dung: id };
        const target = await tx.nguoi_dung.findUnique({ where, select: { vai_tro: { select: { ten_vai_tro: true } } } });
        if (!target) throw new NotFoundException();
        if (headType(target.vai_tro.ten_vai_tro)) await lockLeadership(tx);
        await tx.$queryRaw`SELECT id_nguoi_dung FROM nguoi_dung WHERE id_nguoi_dung = ${id} FOR UPDATE`;
        const account = await tx.nguoi_dung.findUnique({ where, select: { email: true, id_khoa: true, id_phong_ban: true, loai_nguoi_dung: true, trang_thai: true, vai_tro: { select: { ten_vai_tro: true } } } });
        if (!account) throw new NotFoundException();
        if (account.trang_thai === 'pending_activation' && account.email !== body.email) {
          throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Chưa thể đổi email của tài khoản đang chờ kích hoạt.' });
        }
        const faculty = body.faculty === undefined ? undefined : await tx.khoa.findUnique({
          where: { id_khoa: body.faculty.trim() }, select: { id_khoa: true },
        });
        if (faculty === null) throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Khoa không hợp lệ.' });
        const role = account.vai_tro.ten_vai_tro;
        const chief = headType(role);
        const department = body.department === undefined ? undefined : await tx.phong_ban.findUnique({
          where: { id_phong_ban: body.department.trim() }, select: { id_phong_ban: true },
        });
        if (department === null || (department && role !== 'can_bo_chuc_nang' && role !== 'staff')) {
          throw new BadRequestException('Đơn vị công tác không hợp lệ với vai trò.');
        }
        if (role === 'staff' && faculty && department) {
          throw new BadRequestException('Chỉ chọn một đơn vị cho tài khoản Quản lý.');
        }
        const departmentId = department?.id_phong_ban ?? account.id_phong_ban;
        if (body.head && role === 'can_bo_chuc_nang' && !departmentId) {
          throw new BadRequestException('Chọn đơn vị công tác cho cán bộ chức năng.');
        }
        const movesDepartment = departmentId !== account.id_phong_ban &&
          leadershipTypes.can_bo_chuc_nang.flatMap(positionCodes).includes(account.loai_nguoi_dung ?? '');
        if (body.head !== undefined && (!chief || (chief === 'truong_khoa' && !faculty?.id_khoa && !account.id_khoa))) {
          throw new BadRequestException('Chọn khoa và chức trách phù hợp với tài khoản.');
        }
        const nextType = body.head !== undefined || movesDepartment ? (body.head ? chief : 'staff') : account.loai_nguoi_dung;
        if (role === 'can_bo_khoa' || role === 'can_bo_chuc_nang') {
          const types = leadershipTypes[role];
          const oldCode = role === 'can_bo_khoa' ? account.id_khoa : account.id_phong_ban;
          const newCode = role === 'can_bo_khoa' ? (faculty?.id_khoa ?? oldCode) : departmentId;
          if (oldCode && types.flatMap(positionCodes).includes(account.loai_nguoi_dung ?? '') && (oldCode !== newCode || nextType !== account.loai_nguoi_dung)) {
            await assertNoPendingReviews(tx, role, oldCode);
          }
          if (newCode && nextType && types.includes(nextType) && (oldCode !== newCode || nextType !== account.loai_nguoi_dung)) {
            await assertPositionVacant(tx, role, newCode, nextType, id);
          }
        }
        return tx.nguoi_dung.update({
          where, select: accountSelect, data: {
            ho_ten: body.name.trim(), email: body.email, so_dien_thoai: body.phone,
            ...(faculty && { id_khoa: faculty.id_khoa }),
            ...(department && { id_phong_ban: department.id_phong_ban }),
            ...(role === 'staff' && faculty && { id_phong_ban: null }),
            ...(role === 'staff' && department && { id_khoa: null }),
            ...(nextType !== account.loai_nguoi_dung && { loai_nguoi_dung: nextType }),
          },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({ code: 'DUPLICATE', message: 'Email đã được sử dụng.' });
      }
      throw error;
    }
  }
}
