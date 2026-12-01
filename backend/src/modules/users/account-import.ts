import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateAccountDto } from './accounts.dto';

export const accountImportLimit = 5 * 1024 * 1024;
export const accountImportEditsLimit = 512 * 1024;
const maxAccounts = 250;
const maxPdfPages = 50;
const columns = ['username', 'name', 'email', 'faculty', 'role'] as const;
const labels = ['Mã số định danh', 'Họ và tên', 'Email', 'Khoa', 'Vai trò'];
const unitHeader = 'đơn vị';
const departmentHeaders = ['department', 'đơn vị công tác', 'mã đơn vị'];
const legacyLabels = { 0: 'Tên đăng nhập', 3: 'Mã khoa' } as Record<number, string | undefined>;
const roleAliases = new Map<string, CreateAccountDto['role']>([
  ['người dùng', 'sinh_vien'], ['sinh viên', 'sinh_vien'], ['user', 'sinh_vien'],
  ['quản lý', 'staff'], ['cán bộ chức năng', 'can_bo_chuc_nang'], ['cán bộ khoa', 'can_bo_khoa'],
]);
const headerError = () => new BadRequestException({
  code: 'VALIDATION_FAILED', message: 'Tệp phải có đủ các cột theo mẫu. PDF phải chứa bảng có đường kẻ và văn bản chọn được.',
});
const importFieldLabel = (property: string) => property === 'position' ? 'Chức trách' :
  property === 'department' ? 'Đơn vị công tác' : labels[columns.indexOf(property as typeof columns[number])];
// Import accepts unit names. The catalog lookup validates and replaces them with IDs.
const validateImportInput = (input: CreateAccountDto) => validateSync(input, { validationError: { target: false, value: false } })
  .filter(({ property }) => property !== 'faculty' && property !== 'department')
  .map(({ property }) => `${importFieldLabel(property)} không hợp lệ.`);

export async function readAccountImport(file: { originalname: string; buffer: Buffer } | undefined) {
  if (!file?.buffer.length) throw headerError();
  let rows: unknown[][];
  try {
    if (/\.xlsx$/i.test(file.originalname) && file.buffer.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4]))) {
      const { readSheet } = await import('read-excel-file/node');
      rows = await readSheet(file.buffer, { trim: false });
    } else if (/\.pdf$/i.test(file.originalname) && file.buffer.subarray(0, 5).toString() === '%PDF-') {
      const { PDFParse } = await import('pdf-parse');
      const parser = new PDFParse({ data: new Uint8Array(file.buffer), isEvalSupported: false });
      try {
        const result = await parser.getTable({ first: maxPdfPages });
        if (result.total > maxPdfPages) throw new BadRequestException(`Tệp PDF chỉ được có tối đa ${maxPdfPages} trang.`);
        rows = result.pages.flatMap((page) => page.tables.flatMap((table) => table));
      } finally {
        await parser.destroy();
      }
    } else {
      throw headerError();
    }
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    throw headerError();
  }
  const [header, ...data] = rows;
  const offset = typeof header?.[0] === 'string' && header[0].trim().toUpperCase() === 'STT' ? 1 : 0;
  const departmentIndex = columns.length + offset;
  const isDepartmentHeader = (value: unknown) =>
    typeof value === 'string' && departmentHeaders.includes(value.trim().toLocaleLowerCase('vi'));
  const hasDepartment = isDepartmentHeader(header?.[departmentIndex]);
  const isUnitHeader = (value: unknown) => typeof value === 'string' && value.trim().toLocaleLowerCase('vi') === unitHeader;
  const unifiedUnit = isUnitHeader(header?.[offset + 3]);
  const columnCount = departmentIndex + Number(hasDepartment);
  const isHeader = (row: unknown[]) => row.length === columnCount &&
    isUnitHeader(row[offset + 3]) === unifiedUnit &&
    (!offset || (typeof row[0] === 'string' && row[0].trim().toUpperCase() === 'STT')) &&
    (!hasDepartment || isDepartmentHeader(row[departmentIndex])) &&
    row.slice(offset, departmentIndex).every((value, index) =>
    typeof value === 'string' && [columns[index], labels[index], legacyLabels[index], index === 3 ? unitHeader : undefined].some((label) =>
      value.trim().toLocaleLowerCase('vi') === label?.toLocaleLowerCase('vi')));
  if (!header || (unifiedUnit && hasDepartment) || !isHeader(header)) throw headerError();
  const records = data.map((row, index) => ({ row, line: index + 2 })).filter(({ row }) =>
    !isHeader(row) && row.slice(offset).some((value) => value !== null && value !== undefined && value !== ''));
  if (!records.length || records.length > maxAccounts) {
    throw new BadRequestException({ code: 'VALIDATION_FAILED', message: `Tệp phải có từ 1 đến ${maxAccounts} tài khoản.` });
  }
  return records.map(({ row, line }) => {
    const fields = Object.fromEntries(columns.map((column, index) => {
      const value = row[index + offset];
      if (column === 'username' && typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < 1e15) {
        return [column, String(value)];
      }
      return [column, typeof value === 'string' ? value.trim() : ''];
    }));
    const department = hasDepartment ? row[departmentIndex] : undefined;
    const input = plainToInstance(CreateAccountDto, { ...fields, department: typeof department === 'string' ? department.trim() : undefined });
    const role = input.role.normalize('NFC').replace(/\s+/gu, ' ').toLocaleLowerCase('vi');
    input.role = roleAliases.get(role) ?? (role as CreateAccountDto['role']);
    if (unifiedUnit && input.role === 'can_bo_chuc_nang') {
      input.department = input.faculty || undefined;
      input.faculty = '';
    }
    const errors = validateImportInput(input);
    if (row.length !== columnCount && !(hasDepartment && row.length === departmentIndex)) errors.unshift(`Dòng phải có đúng ${columnCount} cột.`);
    return { line, input, errors };
  });
}

export function applyAccountImportEdits(rows: Awaited<ReturnType<typeof readAccountImport>>, raw: unknown) {
  if (raw === undefined) return rows;
  const invalid = () => new BadRequestException('Danh sách chỉnh sửa tài khoản không hợp lệ.');
  if (typeof raw !== 'string') throw invalid();
  let edits: unknown;
  try {
    edits = JSON.parse(raw);
  } catch {
    throw invalid();
  }
  if (!Array.isArray(edits) || edits.length > rows.length) throw invalid();
  const lines = new Set(rows.map(({ line }) => line));
  const replacements = new Map<number, CreateAccountDto>();
  for (const value of edits as unknown[]) {
    if (!value || typeof value !== 'object') throw invalid();
    const edit = value as Record<string, unknown>;
    if (typeof edit.line !== 'number' || !lines.delete(edit.line) ||
        columns.some((column) => typeof edit[column] !== 'string') ||
        (edit.department !== undefined && typeof edit.department !== 'string') ||
        (edit.position !== undefined && edit.position !== 'head' && edit.position !== 'deputy')) throw invalid();
    const fields = Object.fromEntries(columns.map((column) => [column, (edit[column] as string).trim()]));
    replacements.set(edit.line, plainToInstance(CreateAccountDto, { ...fields, department: typeof edit.department === 'string' ? edit.department.trim() : undefined, position: edit.position }));
  }
  return rows.map((row) => {
    const input = replacements.get(row.line);
    if (!input) return row;
    const errors = validateImportInput(input);
    if (input.position && input.role !== 'can_bo_chuc_nang' && input.role !== 'can_bo_khoa') {
      errors.push('Vai trò này không có chức trách.');
    }
    return { line: row.line, input, errors };
  });
}
