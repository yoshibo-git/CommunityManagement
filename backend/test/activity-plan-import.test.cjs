const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const { read, utils, write } = require('xlsx');
const { readActivityPlanFields, readActivitySpreadsheet } = require('../dist/modules/activities/activity-plan-import');
const { ActivitiesService } = require('../dist/modules/activities/activities.service');

function sample(withAssignment = true) {
  const originalname = 'mau_ke_hoach.xlsx';
  const workbook = read(readFileSync(join(__dirname, '../../frontend/templates', originalname)));
  const information = workbook.Sheets['Kế hoạch hoạt động'];
  const values = {
    'Tên hoạt động': 'Hoạt động kiểm thử', 'Giới hạn đăng ký': '40', 'Phạm vi tham gia': 'Toàn trường',
    'Bắt đầu': '18/12/2026 07:30', 'Kết thúc': '18/12/2026 10:30', 'Địa điểm': 'Đà Nẵng',
  };
  utils.sheet_to_json(information, { header: 1, blankrows: true }).forEach(([label], index) => {
    if (Object.hasOwn(values, label)) utils.sheet_add_aoa(information, [[values[label]]], { origin: `B${index + 1}` });
  });
  if (withAssignment) utils.sheet_add_aoa(workbook.Sheets['Phân công nhiệm vụ'], [['Trưởng BTC', 'Điều phối', 'canbo_cns', '']], { origin: 'A5' });
  return { originalname, buffer: write(workbook, { type: 'buffer', bookType: 'xlsx' }) };
}

test('imports a plan without assignments with or without the template leader label', () => {
  const sheets = readActivitySpreadsheet(sample(false), false);
  const tasks = sheets.find(sheet => sheet.name === 'Phân công nhiệm vụ');
  assert.deepEqual(readActivityPlanFields(sheets).assignments, []);
  tasks.rows[4] = [];
  assert.deepEqual(readActivityPlanFields(sheets).assignments, []);
  tasks.rows.length = 4;
  assert.deepEqual(readActivityPlanFields(sheets).assignments, []);
});

test('does not silently discard incomplete assignments', () => {
  const sheets = readActivitySpreadsheet(sample(false), false);
  const tasks = sheets.find(sheet => sheet.name === 'Phân công nhiệm vụ');
  tasks.rows[4] = ['Chủ toạ', 'Điều phối'];
  assert.throws(() => readActivityPlanFields(sheets), /dòng 5/);
  tasks.rows[4] = ['Trưởng BTC'];
  tasks.rows[5] = ['Thành viên', 'Hỗ trợ', 'sv01'];
  assert.throws(() => readActivityPlanFields(sheets), /dòng 5/);
});

test('reads the sample plan and renders its spreadsheet preview as text', () => {
  const file = sample();
  const [information, tasks] = readActivitySpreadsheet(file, true);
  assert.equal(information.name, 'Kế hoạch hoạt động');
  assert.equal(tasks.rows[4][2], 'canbo_cns');
  const plan = readActivityPlanFields(readActivitySpreadsheet(file, false));
  assert.equal(plan.startAt, '2026-12-18T00:30:00.000Z');
  assert.equal(plan.endAt, '2026-12-18T03:30:00.000Z');
  assert.equal(plan.capacity, 40);
  assert.equal(plan.scope, 'toan_truong');
  assert.deepEqual(plan.assignments.map(({ type, username }) => ({ type, username })), [{ type: 'leader', username: 'canbo_cns' }]);
});

test('imports chair and logistics assignments', () => {
  const sheets = readActivitySpreadsheet(sample(), false);
  const { rows } = sheets.find(({ name }) => name === 'Phân công nhiệm vụ');
  rows[4][0] = 'Chủ toạ';
  rows[5] = ['Hậu cần', 'Chuẩn bị', 'sv01', ''];
  assert.deepEqual(readActivityPlanFields(sheets).assignments.map(row => row.type), ['leader', 'logistics']);
});

test('rejects a missing first leader, a non-five-minute time, and a mislabeled file', () => {
  const file = sample();
  const sheets = readActivitySpreadsheet(file, false);
  sheets.find(({ name }) => name === 'Phân công nhiệm vụ').rows[4][0] = 'Thành viên';
  assert.throws(() => readActivityPlanFields(sheets), /đầu tiên bắt buộc là Chủ toạ/);
  const invalidSchedule = readActivitySpreadsheet(file, false);
  invalidSchedule[0].rows.find(([label]) => label === 'Bắt đầu')[1] = '18/12/2026 07:31';
  assert.throws(() => readActivityPlanFields(invalidSchedule), /bước 5 phút/);
  assert.throws(() => readActivitySpreadsheet({ ...file, originalname: 'sample.xls' }, true), /Không thể mở/);
});

test('previews legacy XLS workbooks as text', () => {
  const workbook = utils.book_new();
  utils.book_append_sheet(workbook, utils.aoa_to_sheet([['Tên nhiệm vụ', 'Điều phối']]), 'Nhiệm vụ');
  const file = { originalname: 'legacy.xls', buffer: write(workbook, { bookType: 'biff8', type: 'buffer' }) };
  assert.deepEqual(readActivitySpreadsheet(file, true)[0].rows, [['Tên nhiệm vụ', 'Điều phối']]);
  assert.throws(() => readActivitySpreadsheet(file, false), /Chọn tệp \.xlsx/);
});

test('resolves an active faculty officer as leader for staff and rejects ineligible roles', async () => {
  const account = { id_nguoi_dung: 10, ten_dang_nhap: 'canbo_cns', ho_ten: 'Cán bộ', vai_tro: { ten_vai_tro: 'can_bo_khoa' } };
  const service = new ActivitiesService({
    khoa: { findMany: async () => [] }, khoa_hoc: { findMany: async () => [] },
    nguoi_dung: { findMany: async ({ where }) => {
      assert.deepEqual(where.ten_dang_nhap.in, ['canbo_cns']);
      assert.equal(where.trang_thai, 'active');
      return [account];
    } },
  });
  await assert.rejects(service.readSpreadsheet({ role: 'sinh_vien' }, sample(), false), { status: 403 });
  const plan = await service.readSpreadsheet({ role: 'staff' }, sample(), false);
  assert.equal(plan.assignments[0].userId, '10');
  account.vai_tro.ten_vai_tro = 'sinh_vien';
  await assert.rejects(service.readSpreadsheet({ role: 'staff' }, sample(), false), { status: 400 });
});
