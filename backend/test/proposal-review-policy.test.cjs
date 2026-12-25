const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdtemp, readdir, unlink, rmdir } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { ActivitiesService } = require('../dist/modules/activities/activities.service');
const { hasPublicActivityEvidence, publicActivityEligibility } = require('../dist/modules/activities/public-activity-policy');
const { ProposalsService } = require('../dist/modules/proposals/proposals.service');

test('proposal intake stores one private file for a retried submission and rejects a spoofed file', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'cm-proposal-test-'));
  const oldDirectory = process.env.ACTIVITY_IMAGE_DIR;
  process.env.ACTIVITY_IMAGE_DIR = directory;
  t.after(async () => {
    if (oldDirectory === undefined) delete process.env.ACTIVITY_IMAGE_DIR;
    else process.env.ACTIVITY_IMAGE_DIR = oldDirectory;
    for (const file of await readdir(directory)) await unlink(join(directory, file));
    await rmdir(directory);
  });
  const rows = new Map();
  const service = new ProposalsService({ de_xuat_hoat_dong: {
    findUnique: async ({ where }) => rows.get(where.ma_gui) ?? null,
    create: async ({ data }) => { rows.set(data.ma_gui, data); },
  } });
  const body = { submissionId: randomUUID(), organizationName: 'UTE', activityName: 'Hoạt động' };
  const plan = { originalname: 'plan.pdf', mimetype: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') };
  await assert.rejects(service.submit(body, { ...plan, buffer: Buffer.from('not a PDF') }), { status: 400 });
  assert.equal(rows.size, 0);
  assert.deepEqual(await service.submit(body, plan), { received: true });
  assert.deepEqual(await service.submit(body, plan), { received: true });
  assert.equal(rows.size, 1);
  assert.equal((await readdir(directory)).length, 1);
});

test('withdraw targets one pending review and preserves its snapshot', async () => {
  const review = { id_yeu_cau_duyet: 22, trang_thai: 'pending', anh_chup_ho_so: { version: 'sent' } };
  const activity = { trang_thai: 'pending_approve', yeu_cau_duyet_hoat_dong: [review] };
  const tx = {
    $queryRaw: async () => [],
    hoat_dong: { findFirst: async () => activity, update: async ({ data }) => Object.assign(activity, data) },
    yeu_cau_duyet_hoat_dong: { update: async ({ data }) => Object.assign(review, data) },
  };
  const service = new ActivitiesService({ runInTransaction: (run) => run(tx) }, { lockForWrite: async () => {} });
  const staff = { id: 1, role: 'staff' };
  await assert.rejects(service.withdrawReview(staff, 3, 21), { status: 409 });
  assert.equal(review.trang_thai, 'pending');
  await service.withdrawReview(staff, 3, 22);
  const usedTimestamp = review.thoi_gian_xu_ly;
  await service.withdrawReview(staff, 3, 22);
  assert.equal(review.thoi_gian_xu_ly, usedTimestamp);
  assert.deepEqual(review.anh_chup_ho_so, { version: 'sent' });
  assert.equal(activity.trang_thai, 'draft');
});

test('Public requires whole-campus scope, matching approval and publication evidence', () => {
  assert.equal(publicActivityEligibility.pham_vi, 'toan_truong');
  assert.deepEqual(publicActivityEligibility.trang_thai.in, ['progress', 'completed']);
  const signed = new Date('2026-12-01T01:00:00Z');
  const row = { id_hoat_dong: 1, trang_thai: 'draft', ten_hoat_dong: 'UTE' };
  const savedDetail = { dia_diem: 'UTE' };
  const snapshot = { row, savedDetail, cohortIds: [] };
  const activity = {
    ...row, trang_thai: 'progress', chi_tiet_hoat_dong: savedDetail, hoat_dong_khoa_hoc: [],
    thong_bao: [{ id_yeu_cau_duyet: 5, thoi_gian_tao: signed }],
    yeu_cau_duyet_hoat_dong: [{ id_yeu_cau_duyet: 5, trang_thai: 'approved', thoi_gian_xu_ly: signed, anh_chup_ho_so: snapshot }],
  };
  assert.equal(hasPublicActivityEvidence(activity), true);
  assert.equal(hasPublicActivityEvidence({ ...activity, ten_hoat_dong: 'Đã đổi' }), false);
  assert.equal(hasPublicActivityEvidence({ ...activity, thong_bao: [] }), false);
  assert.equal(hasPublicActivityEvidence({ ...activity, yeu_cau_duyet_hoat_dong: [] }), false);
});

test('approval validates the calendar and publishes once without a chair or checkout', async () => {
  const row = { id_hoat_dong: 3, id_nguoi_tao: 1, trang_thai: 'draft', ten_hoat_dong: 'UTE', pham_vi: 'khoa_hoc', id_khoa: 'CNS' };
  const start = new Date('2090-05-01T12:30:00+07:00');
  const savedDetail = { id_chi_tiet_hoat_dong: 4, thoi_gian_bat_dau: start,
    thoi_gian_ket_thuc: new Date('2090-05-01T14:00:00+07:00'), yeu_cau_check_out: true };
  const version = require('node:crypto').createHash('sha256').update(JSON.stringify({ row, savedDetail, cohortIds: [] })).digest('hex');
  const submitted = { id_hoat_dong: 3, id_nguoi_gui: 1, trang_thai: 'pending',
    anh_chup_ho_so: { row, version }, hoat_dong: { ...row, trang_thai: 'pending_approve' } };
  const emitted = [];
  const sessions = [{ loai_diem_danh: 'check_in' }];
  const tasks = [{ loai_nhiem_vu: 'member', id_nguoi_dung: 2 }];
  const other = { thoi_gian_bat_dau: new Date('2090-05-01T09:00:00+07:00'), thoi_gian_ket_thuc: new Date('2090-05-01T11:00:00+07:00'),
    hoat_dong: { trang_thai: 'pending_approve' } };
  const tx = {
    $queryRaw: async () => [],
    nguoi_dung: {
      findUnique: async () => ({ trang_thai: 'active', id_khoa: 'CNS', loai_nguoi_dung: 'pho_khoa', vai_tro: { ten_vai_tro: 'can_bo_khoa' } }),
      findFirst: async () => ({ id_nguoi_dung: 1 }),
      findMany: async () => [{ id_nguoi_dung: 2, vai_tro: { ten_vai_tro: 'can_bo_chuc_nang' } }],
    },
    hoat_dong_khoa_hoc: { findMany: async () => [] },
    chi_tiet_hoat_dong: {
      findUnique: async () => savedDetail,
      findUniqueOrThrow: async () => savedDetail,
      findMany: async ({ where }) => {
        assert.equal(where.id_hoat_dong.not, 3);
        assert.equal(where.thoi_gian_ket_thuc.gt.toISOString(), '2090-05-01T03:30:00.000Z');
        assert.equal(where.thoi_gian_bat_dau.lt.toISOString(), '2090-05-01T09:00:00.000Z');
        return other.thoi_gian_ket_thuc > where.thoi_gian_ket_thuc.gt ? [other] : [];
      },
    },
    phan_cong_nhiem_vu: { findMany: async () => tasks, count: async () => 0,
      updateMany: async ({ where, data }) => {
        assert.equal(where.han_nop_minh_chung, null);
        assert.equal(data.han_nop_minh_chung.toISOString(), where.loai_nhiem_vu === 'logistics'
          ? '2090-04-29T16:59:59.999Z' : '2090-05-01T16:59:59.999Z');
      } },
    dang_ky_hoat_dong: { count: async () => 0 },
    phien_diem_danh: { findMany: async () => sessions },
    hoat_dong: { update: async ({ data }) => Object.assign(submitted.hoat_dong, data) },
    yeu_cau_duyet_hoat_dong: {
      findUnique: async ({ select }) => select ? { ...submitted, hoat_dong: { chi_tiet_hoat_dong: { phan_cong_nhiem_vu: tasks } } } : submitted,
      findFirst: async () => ({ id_yeu_cau_duyet: 22 }),
      update: async ({ data }) => Object.assign(submitted, data),
    },
    thong_bao: { create: async ({ data }) => emitted.push(data) },
  };
  const service = new ActivitiesService({ runInTransaction: (run) => run(tx) }, { lockForWrite: async () => {} });
  const approve = () => service.decideReview({ id: 2, role: 'can_bo_khoa' }, 22, 'approved');
  await assert.rejects(approve, /2 giờ/);
  other.thoi_gian_ket_thuc = new Date('2090-05-01T10:30:00+07:00');
  assert.equal(submitted.trang_thai, 'pending');
  assert.equal(emitted.length, 0);
  submitted.hoat_dong.ten_hoat_dong = 'Changed';
  await assert.rejects(approve, /Hồ sơ đã thay đổi/);
  submitted.hoat_dong.ten_hoat_dong = row.ten_hoat_dong;
  await approve();
  await approve();
  assert.equal(submitted.trang_thai, 'approved');
  assert.equal(submitted.hoat_dong.trang_thai, 'published');
  assert.deepEqual(emitted.map(n => n.loai_thong_bao), ['NOTI-03', 'ACTIVITY_REVIEW_DECIDED']);
  assert.deepEqual(emitted[0].nguoi_nhan_thong_bao.create, [{ id_nguoi_dung: 2 }]);
  assert.equal(emitted[1].id_yeu_cau_duyet, 22);
  assert.equal(emitted[1].nguoi_nhan_thong_bao.create.id_nguoi_dung, 1);
});

test('first external submission links one draft and persists the pending state with its snapshot', async () => {
  const writes = [];
  const calendar = [];
  const tx = {
    $queryRaw: async () => [],
    hoat_dong: {
      create: async ({ data }) => { writes.push(['activity', data]); return { id_hoat_dong: 10, ...data }; },
      update: async ({ data }) => writes.push(['state', data]),
    },
    hoat_dong_khoa_hoc: { deleteMany: async () => {} },
    chi_tiet_hoat_dong: { findMany: async () => calendar, upsert: async ({ create }) => ({ ...create, id_chi_tiet_hoat_dong: 15 }) },
    nguoi_dung: { findMany: async () => [{ id_nguoi_dung: 2, id_phong_ban: 'CTSV', loai_nguoi_dung: 'pho_phong' }] },
    yeu_cau_duyet_hoat_dong: {
      findUnique: async () => null,
      create: async ({ data }) => { writes.push(['review', data]); return { id_yeu_cau_duyet: 20 }; },
    },
    thong_bao: { create: async ({ data }) => writes.push(['notification', data]) },
  };
  const proposals = {
    lockForSubmission: async (transaction, id) => {
      assert.equal(transaction, tx);
      return { id_de_xuat: id, id_don_vi: 6, tep_ke_hoach: 'plan.pdf' };
    },
    recordSubmission: async (transaction, id) => {
      assert.equal(transaction, tx);
      writes.push(['proposal', id]);
    },
  };
  const service = new ActivitiesService({ runInTransaction: (run) => run(tx) }, { lockForWrite: async () => {} }, {}, proposals);
  const start = Date.parse('2090-01-02T00:30:00+07:00');
  const submit = () => service.save({ id: 1, role: 'staff' }, {
    name: 'Đề xuất', proposalId: 5, submitReview: true, submissionId: randomUUID(), scope: 'toan_truong',
    startAt: new Date(start).toISOString(), endAt: new Date(start + 3600000).toISOString(),
    location: 'UTE', latitude: 16, longitude: 108,
  });
  const other = { thoi_gian_bat_dau: new Date(start - 3600000), thoi_gian_ket_thuc: new Date(start + 300000),
    hoat_dong: { trang_thai: 'pending_approve', yeu_cau_duyet_hoat_dong: [] } };
  calendar.push(other);
  await assert.rejects(submit, /2 giờ/);
  other.hoat_dong = { trang_thai: 'draft', yeu_cau_duyet_hoat_dong: [{ trang_thai: 'approved' }] };
  await assert.rejects(submit, /2 giờ/);
  other.hoat_dong.trang_thai = 'completed';
  other.thoi_gian_ket_thuc = new Date('2090-01-02T00:00:00+07:00');
  await assert.rejects(submit, /2 giờ/);
  assert.equal(writes.length, 0);
  other.thoi_gian_ket_thuc = new Date('2090-01-01T23:55:00+07:00');
  calendar.push({ ...other, thoi_gian_ket_thuc: new Date(start + 300000),
    hoat_dong: { trang_thai: 'draft', yeu_cau_duyet_hoat_dong: [{ trang_thai: 'rejected' }] } });
  const result = await submit();
  assert.deepEqual(result, { id: 10, status: 'pending_approve', reviewId: 20 });
  const byKind = Object.fromEntries(writes);
  assert.equal(byKind.activity.id_de_xuat, 5);
  assert.equal(byKind.activity.ke_hoach_hoat_dong, 'plan.pdf');
  assert.equal(byKind.review.anh_chup_ho_so.row.id_de_xuat, 5);
  assert.equal(byKind.review.lan_gui, 1);
  assert.equal(byKind.state.trang_thai, 'pending_approve');
  assert.equal(byKind.proposal, 5);
  assert.equal(byKind.notification.id_yeu_cau_duyet, 20);
});
