const assert = require('node:assert/strict');
const { test } = require('node:test');
const { AttendanceService } = require('../dist/modules/attendance/attendance.service');

const owner = { id: 1, role: 'staff' };

function fixture(actor = { trang_thai: 'active', vai_tro: { ten_vai_tro: 'staff' } }) {
  const session = {
    id_phien_diem_danh: 4, loai_diem_danh: 'check_in', trang_thai: 'closed',
    thoi_gian_bat_dau: new Date(Date.now() - 60000), thoi_gian_ket_thuc: new Date(Date.now() - 1000),
  };
  const row = {
    id_dang_ky: 8, trang_thai: 'registered', ket_qua_diem_danh: [],
    nguoi_dung: { ten_dang_nhap: 'SV01', ho_ten: 'Nguyễn An', khoa: null },
  };
  const activity = {
    id_nguoi_tao: owner.id, trang_thai: 'pending_completed', dang_ky_hoat_dong: [row],
    chi_tiet_hoat_dong: { thoi_gian_ket_thuc: new Date(), phien_diem_danh: [session] },
  };
  const writes = [];
  const tx = {
    $queryRaw: async () => [{ id_chi_tiet_hoat_dong: 2 }],
    nguoi_dung: { findUnique: async () => actor },
    hoat_dong: { findFirst: async () => activity },
    ket_qua_diem_danh: { create: async ({ data }) => {
      writes.push(data);
      row.ket_qua_diem_danh.push({ id_ket_qua: 1, phien_diem_danh: session });
    } },
    runInTransaction: fn => fn(tx),
  };
  const auth = { lockForWrite: async (context, user, role) => {
    assert.equal(context, tx);
    assert.equal(role, 'staff');
    if (user.disabled) throw new Error('inactive');
  } };
  const service = new AttendanceService(tx, auth);
  const read = (user = owner) => service.readResults(user, 3);
  const add = (revision, extra = {}, user = owner) =>
    service.addResult(user, 3, { registrationId: 8, type: 'check_in', revision, ...extra });
  return { activity, row, session, writes, read, add };
}

test('school-wide results are read-only for active officers and non-owner staff', async () => {
  for (const role of ['staff', 'can_bo_khoa', 'can_bo_chuc_nang']) {
    const user = { id: 2, role };
    const { activity, read, add, writes } = fixture({ trang_thai: 'active', vai_tro: { ten_vai_tro: role } });
    activity.pham_vi = 'toan_truong';
    for (const status of ['pending_completed', 'completed']) {
      activity.trang_thai = status;
      const result = await read(user);
      assert.equal(result.items.length, 1);
      assert.equal(result.items[0].checkIn, false);
      assert.ok(!('revision' in result) && !('availableTypes' in result) && !('registrationId' in result.items[0]));
    }
    activity.trang_thai = 'pending_completed';
    await assert.rejects(add('invalid', {}, user), { status: 403 });
    assert.equal(writes.length, 0);
    for (const scope of ['khoa', 'khoa_hoc', null]) {
      activity.pham_vi = scope;
      await assert.rejects(read(user), { status: 403 });
    }
  }
});

test('school-wide results exclude students, administrators, locked accounts and stale roles', async () => {
  for (const [role, currentRole, status] of [
    ['sinh_vien', 'sinh_vien', 'active'], ['admin', 'admin', 'active'],
    ['can_bo_khoa', 'can_bo_khoa', 'locked'], ['staff', 'sinh_vien', 'active'],
  ]) {
    const { activity, read } = fixture({ trang_thai: status, vai_tro: { ten_vai_tro: currentRole } });
    activity.pham_vi = 'toan_truong';
    await assert.rejects(read({ id: 2, role }), { status: 403 });
  }
});

test('manual review adds only a missing result, without fabricated proof or timestamps', async () => {
  const { read, add, writes } = fixture();
  const { revision, availableTypes } = await read();
  assert.deepEqual(availableTypes, ['check_in']);
  await add(revision);
  assert.equal((await read()).items[0].checkIn, true);
  await assert.rejects(add(revision), e => e.getResponse().code === 'REVIEW_STALE');
  await assert.rejects(add((await read()).revision), e => e.getStatus() === 409);
  assert.deepEqual(writes, [{ id_phien_diem_danh: 4, id_dang_ky: 8 }]);
});

test('only the active creator can add a result for a registered participant and an existing session', async () => {
  const { read, add, writes, row } = fixture();
  const { revision } = await read();
  for (const user of [{ id: 2, role: 'staff' }, { id: 1, role: 'sinh_vien' }]) {
    await assert.rejects(add(revision, {}, user), e => e.getStatus() === 403);
  }
  await assert.rejects(add(revision, {}, { ...owner, disabled: true }), /inactive/);
  await assert.rejects(add(revision, { registrationId: 9 }), e => e.getStatus() === 409);
  await assert.rejects(add(revision, { type: 'check_out' }), e => e.getStatus() === 409);
  row.trang_thai = 'missed';
  await assert.rejects(add((await read()).revision), e => e.getStatus() === 409);
  assert.equal(writes.length, 0);
});

test('no manual review during attendance, after finalization or past the automatic deadline', async () => {
  const { read, add, writes, activity, session } = fixture();
  const { revision } = await read();
  for (const status of ['progress', 'completed', 'cancelled', 'pending_issues']) {
    activity.trang_thai = status;
    assert.equal((await read()).revision, undefined);
    await assert.rejects(add(revision), e => e.getStatus() === 409);
  }
  activity.trang_thai = 'pending_completed';
  session.trang_thai = 'open';
  session.thoi_gian_ket_thuc = new Date(Date.now() + 60000);
  assert.equal((await read()).revision, undefined);
  session.trang_thai = 'closed';
  activity.chi_tiet_hoat_dong.thoi_gian_ket_thuc = new Date(Date.now() - 3 * 86400000);
  assert.equal((await read()).revision, undefined);
  await assert.rejects(add(revision), e => e.getStatus() === 409);
  assert.equal(writes.length, 0);
});
