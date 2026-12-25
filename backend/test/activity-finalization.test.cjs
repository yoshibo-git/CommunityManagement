const assert = require('node:assert/strict');
const { test } = require('node:test');
const { ActivitiesService } = require('../dist/modules/activities/activities.service');
const { AttendanceService } = require('../dist/modules/attendance/attendance.service');

const owner = { id: 1, role: 'staff' };

function fixture() {
  const state = { status: 'pending_completed', notifications: [], results: [], checkout: null };
  const tx = {
    $queryRaw: async () => [],
    hoat_dong: {
      findFirst: async ({ where }) => {
        const due = where.chi_tiet_hoat_dong;
        if (due) {
          assert.equal(due.phien_diem_danh, undefined);
          if (where.trang_thai !== state.status || state.end >= due.thoi_gian_ket_thuc.lt) return null;
        }
        return { id_nguoi_tao: owner.id, trang_thai: state.status, ten_hoat_dong: 'A',
          chi_tiet_hoat_dong: { id_chi_tiet_hoat_dong: 41 } };
      },
      update: async ({ data }) => { state.status = data.trang_thai; },
    },
    phan_cong_nhiem_vu: { findFirst: async ({ where }) => {
      assert.equal(where.id_chi_tiet_hoat_dong, 41);
      assert.equal(where.trang_thai.not, 'completed');
      assert.equal(where.OR[0].yeu_cau_nhiem_vu.some.trang_thai, 'pending');
      assert.equal(where.OR[1].yeu_cau_nhiem_vu.some.loai, 'extension');
      return state.blocked ? { id_phan_cong: 1 } : null;
    } },
    phien_diem_danh: {
      findFirst: async ({ where }) => {
        assert.equal(where.id_chi_tiet_hoat_dong, 41);
        assert.equal(where.loai_diem_danh, 'check_out');
        return where.trang_thai.in.includes(state.checkout) && state.until > where.thoi_gian_ket_thuc.gt ? {} : null;
      },
    },
    dang_ky_hoat_dong: {
      findMany: async () => [1, 2].map(id => ({
        id_dang_ky: id, id_nguoi_dung: id, ket_qua_diem_danh: id === 1 ? [{ id_phien_diem_danh: 3 }] : [],
      })),
      updateMany: async ({ data, where }) => state.results.push([data.trang_thai, where.id_dang_ky.in]),
    },
    thong_bao: { create: async ({ data }) => state.notifications.push(data.loai_thong_bao) },
  };
  const prisma = {
    runInTransaction: callback => callback(tx),
    $executeRaw: async () => {},
    hoat_dong: { findMany: async ({ where }) => where.trang_thai === 'pending_completed' ? [{ id_hoat_dong: 4 }] : [] },
  };
  const auth = { lockForWrite: async (_, user, role) => {
    assert.equal(role, 'staff');
    if (user.active === false) throw new Error('inactive');
  } };
  const attendance = new AttendanceService(prisma, auth);
  attendance.openDueSessions = async () => {};
  return { state, service: new ActivitiesService(prisma, auth, attendance, {}) };
}

test('only the active staff creator can finalize a pending activity', async () => {
  const { state, service } = fixture();
  for (const role of ['can_bo_khoa', 'can_bo_chuc_nang', 'admin', 'sinh_vien', 'staff']) {
    await assert.rejects(service.finalize({ role, id: 5 }, 4), { status: 403 });
  }
  await assert.rejects(service.finalize({ ...owner, active: false }, 4), /inactive/);
  for (const status of ['draft', 'progress', 'cancelled', 'issues']) {
    state.status = status;
    await assert.rejects(service.finalize(owner, 4), { status: 409 });
  }
  assert.deepEqual(state.results, []);
});

test('open and scheduled checkouts block finalization; retries do not duplicate results', async () => {
  const { state, service } = fixture();
  state.until = new Date(Date.now() + 60000);
  for (const status of ['open', 'scheduled', 'scheduled_reopen']) {
    state.checkout = status;
    await assert.rejects(service.finalize(owner, 4), { status: 409 });
  }
  state.until = new Date(Date.now() - 1000);
  state.blocked = true;
  await assert.rejects(service.finalize(owner, 4), /Chưa thể chốt điểm/);
  assert.deepEqual(state.results, []);
  state.blocked = false;
  await service.finalize(owner, 4);
  await service.finalize(owner, 4);
  assert.deepEqual(state.results, [['completed', [1]], ['missed', [2]]]);
  assert.deepEqual(state.notifications, ['NOTI-13', 'NOTI-14']);
});

test('scheduler rechecks Vietnam midnight D+2 even without checkout', async t => {
  const { state, service } = fixture();
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-17T16:59:59.999Z') });
  state.end = new Date('2026-12-16T16:59:59.999Z');
  state.blocked = true;
  await service.updateDueActivityStatuses();
  assert.equal(state.status, 'pending_completed');
  t.mock.timers.tick(1);
  await service.updateDueActivityStatuses();
  assert.equal(state.status, 'completed');
  await service.updateDueActivityStatuses();
  assert.deepEqual(state.notifications, ['NOTI-13', 'NOTI-14']);
});
