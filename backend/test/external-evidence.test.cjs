const test = require('node:test');
const assert = require('node:assert/strict');
const storage = require('../dist/modules/evidence/evidence-file');
const { EvidenceService } = require('../dist/modules/evidence/evidence.service');

const student = { id: 11, role: 'sinh_vien', type: 'student' };
const staff = { id: 12, role: 'staff' };
const input = { name: 'Ngày xanh', organization: 'Đoàn trường', description: 'Trồng cây', date: '2025-10-02' };
const upload = { originalname: 'anh.png', mimetype: 'image/png', buffer: Buffer.from('invalid') };

test('rejects invalid submissions before storing evidence', async t => {
  const service = new EvidenceService({}, {});
  const store = t.mock.method(storage, 'storeEvidence', async () => assert.fail('unexpected upload'));
  for (const actor of [staff, { ...student, type: null }, { ...student, role: 'can_bo_khoa' }]) {
    await assert.rejects(service.submit(actor, input, upload), { status: 403 });
  }
  for (const change of [{ date: '2099-01-01' }, { date: '2025-02-29' }, { organization: '  ' }, { description: '' }]) {
    await assert.rejects(service.submit(student, { ...input, ...change }, upload), { status: 400 });
  }
  for (const proposedPoints of ['0', '-1', '1.5', '3e2', '2147483648']) {
    await assert.rejects(service.submit(student, { ...input, proposedPoints }, upload), { status: 400 });
  }
  await assert.rejects(service.submit(student, input), { status: 400 });
  assert.equal(store.mock.callCount(), 0);
});

test('checks file size, content and MIME before any write', async () => {
  for (const file of [upload, { ...upload, buffer: Buffer.alloc(storage.evidenceLimit + 1) },
    { ...upload, originalname: 'anh.jpg' }, { ...upload, originalname: 'a.pdf', mimetype: 'application/pdf' }]) {
    await assert.rejects(storage.storeEvidence(file), { status: 400 });
  }
  await assert.rejects(storage.readEvidence('../other.pdf'), { status: 404 });
});

test('locks the student before checking duplicates and discards only unreferenced files', async t => {
  const rows = [];
  let locked = false;
  let nextKey = 0;
  t.mock.method(storage, 'storeEvidence', async () => String(++nextKey));
  const discard = t.mock.method(storage, 'discardEvidence', async () => {});
  const table = {
    findMany: async ({ where }) => {
      assert.ok(locked);
      assert.equal(where.id_nguoi_nop, student.id);
      assert.deepEqual(where.trang_thai.in, ['pending', 'approved']);
      return rows.filter(row => where.trang_thai.in.includes(row.trang_thai));
    },
    create: async ({ data }) => {
      assert.equal(data.id_nguoi_nop, student.id);
      assert.equal(data.trang_thai, 'pending');
      rows.push(data);
      return { ...data, id_minh_chung: rows.length };
    },
    findFirst: async ({ where }) => rows.find(row => row.tep_minh_chung === where.tep_minh_chung),
  };
  const service = new EvidenceService({ minh_chung_hoat_dong: table,
    runInTransaction: async cb => { locked = false; return cb({ minh_chung_hoat_dong: table }); } },
  { lockForWrite: async () => { locked = true; return { loai_nguoi_dung: 'student' }; } });
  assert.deepEqual(await service.submit(student, input, upload), { id: 1, status: 'pending' });
  assert.equal(rows[0].diem_de_xuat, null);
  for (const state of ['pending', 'approved']) {
    rows[0].trang_thai = state;
    await assert.rejects(service.submit(student, { ...input, name: '  NGÀY   xanh ' }, upload), { status: 409 });
  }
  assert.deepEqual(discard.mock.calls.map(call => call.arguments[0]), ['2', '3']);
  rows[0].trang_thai = 'rejected';
  assert.equal((await service.submit(student, { ...input, proposedPoints: '5' }, upload)).id, 2);
  assert.equal(rows[1].diem_de_xuat, 5);
});

test('staff scope excludes self and student scope includes only own records and files', async () => {
  const filters = [];
  const service = new EvidenceService({ minh_chung_hoat_dong: {
    findMany: async ({ where }) => { filters.push(where.id_nguoi_nop); return []; },
    findFirst: async ({ where }) => { filters.push(where.id_nguoi_nop); return null; },
  } }, {});
  for (const actor of [student, staff]) {
    await service.list(actor);
    await assert.rejects(service.file(actor, 1), { status: 404 });
  }
  assert.deepEqual(filters, [11, 11, { not: 12 }, { not: 12 }]);
  for (const role of ['admin', 'can_bo_khoa', 'can_bo_chuc_nang']) {
    await assert.rejects(service.list({ role }), { status: 403 });
    await assert.rejects(service.file({ role }, 1), { status: 403 });
  }
});

test('only staff can decide another user’s submission, with positive integer points or a reason', async () => {
  const service = new EvidenceService({ minh_chung_hoat_dong: {
    findUnique: async () => ({ id_nguoi_nop: staff.id }),
  } }, {});
  const approve = points => ({ status: 'approved', points });
  for (const actor of [student, { role: 'admin' }, { role: 'can_bo_khoa' }, staff]) {
    await assert.rejects(service.review(actor, 1, approve(5)), { status: 403 });
  }
  for (const points of [0, -1, 1.5, 2147483648]) {
    await assert.rejects(service.review(staff, 1, approve(points)), { status: 400 });
  }
  await assert.rejects(service.review(staff, 1, { status: 'rejected', reason: '  ' }), { status: 400 });
});

test('review rechecks under lock, records a single decision and notifies the submitter', async t => {
  t.mock.method(storage, 'readEvidence', async () => ({ data: Buffer.alloc(1) }));
  const initial = { id_nguoi_nop: student.id, trang_thai: 'pending', tep_minh_chung: 'file', ten_hoat_dong: input.name };
  const row = { ...initial };
  const points = [];
  const notices = [];
  const locks = [];
  const tx = {
    $queryRaw: async sql => locks.push(sql.join('?')),
    minh_chung_hoat_dong: {
      findUnique: async () => {
        assert.match(locks.at(-1), /minh_chung_hoat_dong.*FOR UPDATE/);
        return row;
      },
      update: async ({ data }) => Object.assign(row, data),
    },
    diem_minh_chung: { create: async ({ data }) => points.push(data) },
    thong_bao: { create: async ({ data }) => notices.push(data) },
  };
  const service = new EvidenceService({
    minh_chung_hoat_dong: { findUnique: async () => initial },
    runInTransaction: async fn => fn(tx),
  }, { lockForWrite: async (transaction, actor, role) => {
    assert.equal(transaction, tx);
    assert.equal(actor, staff);
    assert.equal(role, 'staff');
    assert.match(locks.at(-1), /nguoi_dung.*FOR UPDATE/);
  } });
  const approve = () => service.review(staff, 1, { status: 'approved', points: 5 });
  const reject = () => service.review(staff, 1, { status: 'rejected', reason: '  Thiếu ngày  ' });
  await approve();
  assert.equal(row.id_nguoi_duyet, staff.id);
  assert.equal(row.trang_thai, 'approved');
  await assert.rejects(approve(), { status: 409 });
  await assert.rejects(reject(), { status: 409 });
  assert.equal(notices.length, 1);
  Object.assign(row, initial);
  await reject();
  assert.equal(row.trang_thai, 'rejected');
  assert.equal(row.ly_do_tu_choi, 'Thiếu ngày');
  assert.deepEqual(points, [{ id_minh_chung: 1, so_diem: 5 }]);
  assert.deepEqual(notices.map(n => n.loai_thong_bao), ['NOTI-04', 'NOTI-05']);
  assert.ok(notices.every(n => n.nguoi_nhan_thong_bao.create.id_nguoi_dung === student.id));
});
