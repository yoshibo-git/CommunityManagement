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

test('approval opens the draft for publication and does not publish by itself', async () => {
  const submitted = { id_hoat_dong: 3, id_nguoi_gui: 1, trang_thai: 'pending',
    anh_chup_ho_so: { row: { pham_vi: 'khoa_hoc', id_khoa: 'CNS' } },
    hoat_dong: { trang_thai: 'pending_approve', ten_hoat_dong: 'UTE' } };
  const emitted = [];
  const tx = {
    $queryRaw: async () => [],
    nguoi_dung: { findUnique: async () => ({ trang_thai: 'active', id_phong_ban: 'CTSV',
      loai_nguoi_dung: 'pho_phong', vai_tro: { ten_vai_tro: 'can_bo_chuc_nang' } }) },
    hoat_dong: { update: async ({ data }) => Object.assign(submitted.hoat_dong, data) },
    yeu_cau_duyet_hoat_dong: {
      findUnique: async () => submitted,
      update: async ({ data }) => Object.assign(submitted, data),
    },
    thong_bao: { create: async ({ data }) => emitted.push(data) },
  };
  const service = new ActivitiesService({ runInTransaction: (run) => run(tx) }, { lockForWrite: async () => {} });
  const reviewer = { id: 2, role: 'can_bo_chuc_nang' };
  await service.decideReview(reviewer, 22, 'approved');
  assert.equal(submitted.trang_thai, 'approved');
  assert.equal(submitted.hoat_dong.trang_thai, 'draft');
  assert.equal(emitted[0].id_yeu_cau_duyet, 22);
  assert.equal(emitted[0].nguoi_nhan_thong_bao.create.id_nguoi_dung, 1);
});

test('first external submission links one draft and persists the pending state with its snapshot', async () => {
  const writes = [];
  const tx = {
    $queryRaw: async () => [],
    hoat_dong: {
      create: async ({ data }) => { writes.push(['activity', data]); return { id_hoat_dong: 10, ...data }; },
      update: async ({ data }) => writes.push(['state', data]),
    },
    hoat_dong_khoa_hoc: { deleteMany: async () => {} },
    chi_tiet_hoat_dong: { upsert: async ({ create }) => ({ ...create, id_chi_tiet_hoat_dong: 15 }) },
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
  const start = Math.ceil((Date.now() + 7 * 86400000) / 300000) * 300000;
  const result = await service.save({ id: 1, role: 'staff' }, {
    name: 'Đề xuất', proposalId: 5, submitReview: true, submissionId: randomUUID(), scope: 'toan_truong',
    startAt: new Date(start).toISOString(), endAt: new Date(start + 3600000).toISOString(),
    location: 'UTE', latitude: 16, longitude: 108,
  });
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
