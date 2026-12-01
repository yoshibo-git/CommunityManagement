const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { applyAccountImportEdits, readAccountImport } = require('../dist/modules/users/account-import');
const { AccountsService } = require('../dist/modules/users/accounts.service');

test('account import resolves faculty IDs and names, including names longer than a code', async () => {
  const faculties = [
    { id_khoa: 'CNTT', ten_khoa: 'Công nghệ thông tin' },
    { id_khoa: 'KT', ten_khoa: 'Kỹ thuật điện và điện tử' },
    { id_khoa: 'A', ten_khoa: 'Khoa trùng' },
    { id_khoa: 'B', ten_khoa: 'Khoa trùng' },
    { id_khoa: 'C', ten_khoa: 'CNTT' },
  ];
  const accounts = new AccountsService({
    khoa: { findMany: async () => faculties },
    phong_ban: { findMany: async () => [] },
    nguoi_dung: { findMany: async () => [] },
  });
  const edits = ['cntt', 'Công nghệ thông tin', 'KỸ THUẬT  ĐIỆN VÀ ĐIỆN TỬ', 'Khoa trùng', 'Khoa lạ'].map((faculty, index) => ({
    line: index + 2, username: `staff${index}`, name: 'Cán bộ', email: `staff${index}@example.com`, role: 'staff', faculty,
  }));
  const rows = applyAccountImportEdits(edits.map(({ line }) => ({ line })), JSON.stringify(edits));
  assert.ok(rows.every(({ errors }) => !errors.length));
  const results = await accounts.inspectImport(rows.map(({ input }) => input));
  assert.deepEqual(results.map(({ matchedFaculty }) => matchedFaculty?.id_khoa), ['CNTT', 'CNTT', 'KT', undefined, undefined]);
  assert.deepEqual(results.map(({ errors }) => errors), [
    [], [], [], ['Tên khoa bị trùng. Vui lòng nhập mã khoa.'], ['Khoa không hợp lệ.'],
  ]);
});

test('the downloadable workbook maps its Đơn vị column according to each account role', async () => {
  const originalname = 'mau_du_lieu_tai_khoan.xlsx';
  const buffer = await readFile(join(__dirname, '../../frontend/templates', originalname));
  const rows = await readAccountImport({ originalname, buffer });
  assert.equal(rows.length, 5);
  assert.ok(rows.every(({ errors }) => errors.length === 0));
  assert.deepEqual(rows.map(({ input }) => [input.role, input.faculty, input.department]), [
    ['sinh_vien', 'Công nghệ số', undefined], ['staff', '', undefined],
    ['can_bo_khoa', 'Cơ khí', undefined], ['can_bo_khoa', 'Cơ khí', undefined],
    ['can_bo_chuc_nang', '', 'CTSV'],
  ]);
  const accounts = new AccountsService({
    khoa: { findMany: async () => [{ id_khoa: 'CK', ten_khoa: 'Cơ khí' }] },
    phong_ban: { findMany: async () => [{ id_phong_ban: 'CTSV', ten_phong_ban: 'Phòng Công tác sinh viên' }] },
    nguoi_dung: { findMany: async () => [] },
  });
  const checked = await accounts.inspectImport([rows[2].input, rows[4].input, { ...rows[4].input, department: 'Phòng Công tác sinh viên' }]
    .map((input, index) => ({ ...input, username: `unit${index}`, email: `unit${index}@example.com` })));
  assert.ok(checked.every(({ errors }) => errors.length === 0));
  assert.equal(checked[0].matchedFaculty.id_khoa, 'CK');
  assert.equal(checked[1].matchedDepartment.id_phong_ban, 'CTSV');
  assert.equal(checked[2].matchedDepartment.id_phong_ban, 'CTSV');
});
