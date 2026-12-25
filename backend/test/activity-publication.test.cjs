const assert = require('node:assert/strict');
const test = require('node:test');
const { createHash } = require('node:crypto');
const { ActivitiesService } = require('../dist/modules/activities/activities.service');

function fixture(tasks = [], sessions = ['check_in', 'check_out']) {
  const revision = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  const row = { id_hoat_dong: 1, id_nguoi_tao: 2, trang_thai: 'draft', ten_hoat_dong: 'Ngày xanh' };
  const savedDetail = {
    id_chi_tiet_hoat_dong: 4, thoi_gian_bat_dau: new Date('2090-01-01T01:00Z'),
    thoi_gian_ket_thuc: new Date('2090-01-01T03:00Z'), yeu_cau_check_out: true,
    dia_diem: 'UTE', vi_do: 16, kinh_do: 108,
  };
  const current = { ...row, chi_tiet_hoat_dong: { ...savedDetail, phan_cong_nhiem_vu: tasks } };
  const snapshot = { version: revision({ row, savedDetail, cohortIds: [] }) };
  const events = [];
  const tx = {
    $queryRaw: async () => [],
    hoat_dong: {
      findFirst: async () => current,
      update: async ({ data }) => { if (data.trang_thai) events.push(data.trang_thai); return row; },
    },
    yeu_cau_duyet_hoat_dong: {
      findUnique: async () => ({ id_hoat_dong: 1, id_nguoi_gui: 2, hoat_dong: current }),
      findFirst: async () => ({ id_yeu_cau_duyet: 5, trang_thai: 'approved', anh_chup_ho_so: snapshot }),
      update: async () => ({ thoi_gian_xu_ly: new Date() }),
    },
    hoat_dong_khoa_hoc: { findMany: async () => [] },
    chi_tiet_hoat_dong: {
      findUnique: async () => savedDetail, findUniqueOrThrow: async () => savedDetail,
      findMany: async () => [], upsert: async () => savedDetail,
    },
    phien_diem_danh: { findMany: async () => sessions.map(loai_diem_danh => ({ loai_diem_danh })) },
    phan_cong_nhiem_vu: { findMany: async () => tasks, count: async () => 0, updateMany: async () => {}, deleteMany: async () => {} },
    dang_ky_hoat_dong: { count: async () => 0 },
    nguoi_dung: { findFirst: async () => ({ id_nguoi_dung: 2 }), findMany: async () => [{ id_nguoi_dung: 8, vai_tro: { ten_vai_tro: 'sinh_vien' } }] },
    thong_bao: { create: async ({ data }) => {
      if (data.loai_thong_bao === 'NOTI-03') {
        assert.equal(data.id_yeu_cau_duyet, 5);
        assert.deepEqual(data.nguoi_nhan_thong_bao.create, tasks.map(({ id_nguoi_dung }) => ({ id_nguoi_dung })));
      }
      events.push(data.loai_thong_bao);
    } },
  };
  const service = new ActivitiesService({ runInTransaction: fn => fn(tx) }, { lockForWrite: async () => {} });
  service.accessibleReview = async () => ({
    trang_thai: 'pending', id_nguoi_gui: 2, anh_chup_ho_so: snapshot, hoat_dong: row,
  });
  return {
    events,
    approve: () => service.decideReview({ role: 'can_bo_khoa', id: 3 }, 5, 'approved'),
    publish: assignments => service.save({ role: 'staff', id: 2 },
      { name: row.ten_hoat_dong, publish: true, assignments }, 1, revision(current)),
  };
}

test('publication without assignments records evidence with no recipients', async () => {
  const review = fixture();
  await review.approve();
  assert.deepEqual(review.events, ['published', 'NOTI-03', 'ACTIVITY_REVIEW_DECIDED']);
  for (const assignments of [[], undefined]) {
    const direct = fixture();
    await direct.publish(assignments);
    assert.deepEqual(direct.events, ['published', 'NOTI-03']);
  }
});

test('approval and direct publication allow missing attendance sessions and assignments', async () => {
  for (const sessions of [[], ['check_in'], ['check_out']]) {
    const review = fixture([], sessions);
    await review.approve();
    assert.deepEqual(review.events, ['published', 'NOTI-03', 'ACTIVITY_REVIEW_DECIDED']);
    const direct = fixture([], sessions);
    await direct.publish();
    assert.deepEqual(direct.events, ['published', 'NOTI-03']);
  }
});

test('members without a chair are notified, invalid or duplicate chairs still fail', async () => {
  const member = { id_nguoi_dung: 8, loai_nhiem_vu: 'member' };
  const chair = { ...member, loai_nhiem_vu: 'leader' };
  const { approve, events } = fixture([member]);
  await approve();
  assert.deepEqual(events, ['published', 'NOTI-03', 'ACTIVITY_REVIEW_DECIDED']);
  await assert.rejects(fixture([chair]).approve(), error => error.response.code === 'INVALID_LEADER_ROLE');
  await assert.rejects(fixture([chair, chair]).approve(), error => error.response.code === 'DUPLICATE_LEADER');
  await assert.rejects(fixture([member]).publish(), { status: 409 });
});
