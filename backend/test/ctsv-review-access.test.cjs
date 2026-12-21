const assert = require('node:assert/strict');
const test = require('node:test');
const { canReviewActivity, canFinalizeActivity } = require('../dist/modules/activities/activity-scope');
const { ActivitiesService } = require('../dist/modules/activities/activities.service');

const official = {
  vai_tro: { ten_vai_tro: 'can_bo_chuc_nang' },
  id_khoa: null, id_phong_ban: 'CTSV', trang_thai: 'active', loai_nguoi_dung: 'truong_phong',
};

test('cohort and school review require the CTSV department, a canonical leadership position and active status', () => {
  for (const pham_vi of ['khoa_hoc', 'toan_truong']) {
    const scope = { pham_vi, id_khoa: null };
    assert.equal(canReviewActivity(official, scope), true);
    assert.equal(canReviewActivity({ ...official, loai_nguoi_dung: 'pho_phong' }, scope), true);
    for (const variant of [
      { id_phong_ban: 'OTHER' }, { id_phong_ban: null }, { loai_nguoi_dung: 'staff' },
      { loai_nguoi_dung: 'truong_phong_ctsv' }, { trang_thai: 'locked' }, { vai_tro: { ten_vai_tro: 'staff' } },
    ]) assert.equal(canReviewActivity({ ...official, ...variant }, scope), false);
    assert.equal(canFinalizeActivity(official, scope), true);
    assert.equal(canFinalizeActivity({ ...official, loai_nguoi_dung: 'pho_phong' }, scope), false);
  }
});

test('faculty review retains the matching faculty rule', () => {
  const actor = { ...official, vai_tro: { ten_vai_tro: 'can_bo_khoa' }, loai_nguoi_dung: 'pho_khoa', id_khoa: 'A' };
  assert.equal(canReviewActivity(actor, { pham_vi: 'khoa', id_khoa: 'A' }), true);
  assert.equal(canReviewActivity(actor, { pham_vi: 'khoa', id_khoa: 'B' }), false);
  assert.equal(canReviewActivity(actor, { pham_vi: 'khoa_hoc', id_khoa: 'A' }), false);
  assert.equal(canReviewActivity(actor, { pham_vi: 'khoa_hoc', id_khoa: 'B' }), false);
  assert.equal(canReviewActivity(actor, { pham_vi: 'khoa_hoc', id_khoa: null }), false);
  assert.equal(canReviewActivity(official, { pham_vi: 'khoa_hoc', id_khoa: 'A' }), true);
  assert.equal(canReviewActivity(official, { pham_vi: null, id_khoa: null }), false);
  assert.equal(canFinalizeActivity(official, { pham_vi: 'khoa_hoc', id_khoa: 'A' }), true);
});

test('unit overview includes linked approvals by either reviewer, never pending or unrelated history', async () => {
  for (const [role, position, scope] of [
    ['can_bo_khoa', 'truong_khoa', 'khoa'], ['can_bo_khoa', 'pho_khoa', 'khoa'],
    ['can_bo_chuc_nang', 'truong_phong', 'toan_truong'], ['can_bo_chuc_nang', 'pho_phong', 'khoa_hoc'],
  ]) {
    const actor = { ...official, vai_tro: { ten_vai_tro: role }, loai_nguoi_dung: position, id_khoa: 'A' };
    const row = {
      trang_thai: 'approved', hoat_dong: { trang_thai: 'completed' },
      anh_chup_ho_so: { row: { pham_vi: scope, ten_hoat_dong: 'A' }, savedDetail: { dia_diem: 'B' } },
    };
    const service = new ActivitiesService({
      nguoi_dung: { findUnique: async () => actor },
      yeu_cau_duyet_hoat_dong: { findMany: async ({ where, select }) => {
        assert.ok(select.hoat_dong.select.trang_thai);
        assert.equal(where.OR[1].OR[1].thong_bao.some.nguoi_nhan_thong_bao.some.id_nguoi_dung, 7);
        return [row, { ...row, trang_thai: 'pending' }, { ...row, trang_thai: 'rejected' },
          { ...row, anh_chup_ho_so: { row: { pham_vi: scope === 'khoa' ? 'khoa_hoc' : 'khoa' } } }];
      } },
    });
    const [approved, ...others] = await service.reviews({ id: 7, role });
    assert.deepEqual(approved.approvedActivity, { status: 'completed', location: 'B' });
    assert.ok(others.every(item => !item.approvedActivity));
    assert.ok(!('hoat_dong' in approved) && !('anh_chup_ho_so' in approved));
  }
});

test('former department reviewer may only read the linked completed review', async () => {
  const principal = { id: 2, role: 'can_bo_chuc_nang' };
  const review = {
    id_hoat_dong: 5, id_nguoi_gui: 1, trang_thai: 'approved', thoi_gian_xu_ly: new Date(),
    anh_chup_ho_so: { row: { pham_vi: 'toan_truong', id_khoa: null }, cohortIds: [] }, hoat_dong: { trang_thai: 'draft' },
  };
  const tx = {
    nguoi_dung: { findUnique: async () => ({ ...official, id_phong_ban: 'OTHER', loai_nguoi_dung: 'staff' }) },
    yeu_cau_duyet_hoat_dong: {
      findUnique: async () => review,
      findFirst: async ({ where }) => {
        assert.equal(where.OR[0].id_nguoi_duyet, principal.id);
        assert.equal(where.OR[1].thong_bao.some.nguoi_nhan_thong_bao.some.id_nguoi_dung, principal.id);
        return where.id_yeu_cau_duyet === 8 ? { id_yeu_cau_duyet: 8 } : null;
      },
      findMany: async ({ where }) => {
        assert.equal(where.OR.length, 1);
        assert.deepEqual(where.OR[0].trang_thai.in, ['approved', 'rejected']);
        assert.deepEqual(where.OR[0].thoi_gian_xu_ly, { not: null });
        return [];
      },
    },
    $queryRaw: async () => [],
  };
  const service = new ActivitiesService({ ...tx, runInTransaction: (run) => run(tx) }, { lockForWrite: async () => {} });
  assert.equal((await service.review(principal, 8)).trang_thai, 'approved');
  await assert.rejects(service.review(principal, 9), { status: 404 });
  await assert.rejects(service.decideReview(principal, 8, 'approved'), { status: 404 });
  assert.deepEqual(await service.reviews(principal), []);
  review.trang_thai = 'pending';
  await assert.rejects(service.review(principal, 8), { status: 404 });
});
