import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Header, NotFoundException, Param, Patch, Post, Query, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthRequest, SessionGuard } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { AccountsQuery, CreateAccountDto, CreateDepartmentDto, DeleteDepartmentDto, RenameFacultyDto, UpdateAccountDto, UpdateDepartmentLeadershipDto } from './accounts.dto';
import { AccountsService } from './accounts.service';
import { accountImportEditsLimit, accountImportLimit, applyAccountImportEdits, readAccountImport } from './account-import';

const importFile = FileInterceptor('file', { limits: { fileSize: accountImportLimit, files: 1, fields: 1, fieldSize: accountImportEditsLimit } });
type AccountImportFile = Parameters<typeof readAccountImport>[0];

function assertAdmin(request: AuthRequest) {
  if (request.principal.role !== 'admin') throw new ForbiddenException();
}

function accountId(raw: string) {
  const id = Number(raw);
  if (!/^[1-9]\d{0,9}$/.test(raw) || id > 4294967295) throw new NotFoundException();
  return id;
}

@Controller('users')
@UseGuards(SessionGuard)
export class AccountsController {
  constructor(private readonly accounts: AccountsService, private readonly auth: AuthService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Req() request: AuthRequest, @Query() query: AccountsQuery) {
    assertAdmin(request);
    return this.accounts.list(query);
  }

  @Get('faculties')
  @Header('Cache-Control', 'no-store')
  faculties(@Req() request: AuthRequest) {
    assertAdmin(request);
    return this.accounts.faculties();
  }

  @Get('departments/options')
  @Header('Cache-Control', 'no-store')
  departmentOptions(@Req() request: AuthRequest) {
    assertAdmin(request);
    return this.accounts.departmentOptions();
  }

  @Get('departments')
  @Header('Cache-Control', 'no-store')
  departments(@Req() request: AuthRequest) {
    assertAdmin(request);
    return this.accounts.departments();
  }

  @Post('departments')
  @Header('Cache-Control', 'no-store')
  createDepartment(@Req() request: AuthRequest, @Body() body: CreateDepartmentDto) {
    assertAdmin(request);
    this.auth.assertOrigin(request);
    return this.accounts.createDepartment(request.principal, body);
  }

  @Delete('departments')
  @Header('Cache-Control', 'no-store')
  removeDepartment(@Req() request: AuthRequest, @Body() body: DeleteDepartmentDto) {
    assertAdmin(request);
    this.auth.assertOrigin(request);
    return this.accounts.removeDepartment(request.principal, body);
  }

  @Patch('departments')
  @Header('Cache-Control', 'no-store')
  updateDepartmentLeadership(@Req() request: AuthRequest, @Body() body: UpdateDepartmentLeadershipDto) {
    assertAdmin(request);
    this.auth.assertOrigin(request);
    return this.accounts.updateDepartmentLeadership(request.principal, body);
  }

  @Patch('faculties')
  @Header('Cache-Control', 'no-store')
  async renameFaculty(@Req() request: AuthRequest, @Body() body: RenameFacultyDto) {
    assertAdmin(request);
    this.auth.assertOrigin(request);
    await this.accounts.renameFaculty(body);
    return { name: body.name };
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  create(@Req() request: AuthRequest, @Body() body: CreateAccountDto) {
    assertAdmin(request);
    this.auth.assertOrigin(request);
    return this.accounts.create(request.principal, body);
  }

  @Post('import/preview')
  @UseInterceptors(importFile)
  @Header('Cache-Control', 'no-store')
  async preview(@Req() request: AuthRequest, @UploadedFile() file: AccountImportFile, @Body('edits') edits?: unknown) {
    const rows = await this.validateImport(request, file, edits);
    return { items: rows.map(({ line, input, facultyName, departmentName, cohortName, errors }) => ({
      line, username: input.username, name: input.name, email: input.email, faculty: input.faculty, facultyName,
      department: input.department, departmentName, cohortName, role: input.role, position: input.position, errors,
    })) };
  }

  @Post('import/commit')
  @UseInterceptors(importFile)
  @Header('Cache-Control', 'no-store')
  async commit(@Req() request: AuthRequest, @UploadedFile() file: AccountImportFile, @Body('edits') edits?: unknown) {
    const rows = await this.validateImport(request, file, edits);
    if (rows.some(({ errors }) => errors.length)) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Tệp có dòng lỗi. Vui lòng kiểm tra lại trước khi nhập.' });
    }
    const accounts = await this.accounts.createAccounts(request.principal, rows.map(({ input }) => input));
    return { created: accounts.length };
  }

  private async validateImport(request: AuthRequest, file: AccountImportFile, edits: unknown) {
    assertAdmin(request);
    this.auth.assertOrigin(request, 'multipart/form-data');
    this.accounts.assertLocalProvisioning();
    const rows = applyAccountImportEdits(await readAccountImport(file), edits);
    const checks = await this.accounts.inspectImport(rows.map(({ input }) => input));
    return rows.map((row, index) => {
      const { errors, matchedFaculty, matchedDepartment, cohortName } = checks[index];
      if (matchedFaculty) row.input.faculty = matchedFaculty.id_khoa;
      if (matchedDepartment) row.input.department = matchedDepartment.id_phong_ban;
      return { ...row, facultyName: matchedFaculty?.ten_khoa ?? null, departmentName: matchedDepartment?.ten_phong_ban ?? null, cohortName, errors: [...row.errors, ...errors] };
    });
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  detail(@Req() request: AuthRequest, @Param('id') rawId: string) {
    assertAdmin(request);
    return this.accounts.detail(accountId(rawId));
  }

  @Post(':id/lock')
  @Header('Cache-Control', 'no-store')
  lock(@Req() request: AuthRequest, @Param('id') rawId: string) {
    assertAdmin(request);
    this.auth.assertOrigin(request);
    return this.accounts.setLocked(request.principal, accountId(rawId), true);
  }

  @Post(':id/unlock')
  @Header('Cache-Control', 'no-store')
  unlock(@Req() request: AuthRequest, @Param('id') rawId: string) {
    assertAdmin(request);
    this.auth.assertOrigin(request);
    return this.accounts.setLocked(request.principal, accountId(rawId), false);
  }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  update(@Req() request: AuthRequest, @Param('id') rawId: string, @Body() body: UpdateAccountDto) {
    assertAdmin(request);
    this.auth.assertOrigin(request);
    return this.accounts.update(request.principal, accountId(rawId), body);
  }
}
