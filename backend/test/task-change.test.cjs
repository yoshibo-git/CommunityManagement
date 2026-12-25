const assert = require('node:assert/strict');
const { test } = require('node:test');
const { ActivitiesService } = require('../dist/modules/activities/activities.service');
const { newTaskDeadline, taskDeadline, taskRequestLimit, taskTiming } = require('../dist/common/task-deadline');

const owner = { role: 'staff', id: 4 };
const actor = { role: 'can_bo_khoa', id: 8 };
const schedule = {
  thoi_gian_bat_dau: new Date('2026-12-20T17:00Z'),
  thoi_gian_ket_thuc: new Date('2026-12-23T10:00Z'),
};
const transfer = { kind: 'transfer', reason: 'Bận thi' };
const extension = { kind: 'extension', reason: 'Thiếu tài liệu', deadlineAt: '2026-12-24T16:59:00.000Z' };

function fixture(t) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-23T11:00Z') });
  const requests = [];
  const recipients = [];
  const task = {
    id_nguoi_dung: 8, trang_thai: 'assigned', loai_nhiem_vu: 'leader',
    han_nop_minh_chung: newTaskDeadline(schedule, 'leader'), yeu_cau_nhiem_vu: requests,
    chi_tiet_hoat_dong: { ...schedule, hoat_dong: { id_nguoi_tao: 4, trang_thai: 'pending_completed' } },
  };
  const tx = {
    $queryRaw: async () => [],
    phan_cong_nhiem_vu: {
      findFirst: async ({ where }) => where.id_phan_cong === 2 && where.chi_tiet_hoat_dong.id_hoat_dong === 1 &&
        (!where.id_nguoi_dung || where.id_nguoi_dung === task.id_nguoi_dung) ? { ...task } : null,
      update: async ({ data }) => Object.assign(task, data),
      count: async () => 0,
    },
    yeu_cau_nhiem_vu: {
      create: async ({ data }) => {
        requests.unshift({ ...data, id_yeu_cau: requests.length + 1, trang_thai: 'pending' });
        return requests[0];
      },
      update: async ({ data }) => Object.assign(requests[0], data),
    },
    nguoi_dung: { findMany: async () => [{ id_nguoi_dung: 9, vai_tro: { ten_vai_tro: 'can_bo_khoa' } }] },
    dang_ky_hoat_dong: { count: async () => 0 },
    thong_bao: { create: async ({ data }) => recipients.push(data.nguoi_nhan_thong_bao.create.id_nguoi_dung) },
  };
  const service = new ActivitiesService({ runInTransaction: fn => fn(tx) }, { lockForWrite: async () => {} });
  return { task, tx, requests, recipients,
    accept: (user = actor) => service.acceptTask(user, 1, 2),
    send: (body, user = actor) => service.requestTaskChange(user, 1, 2, body),
    decide: (body, user = owner) => service.decideTaskChange(user, 1, 2, 1, body),
  };
}

test('only assignee accepts once before extension and cannot decline afterwards', async t => {
  const { accept, send } = fixture(t);
  await assert.rejects(accept(owner), { status: 403 });
  await assert.rejects(accept({ ...actor, id: 9 }), { status: 404 });
  await assert.rejects(send(extension), { status: 409 });
  assert.equal((await accept()).status, 'in_progress');
  await assert.rejects(accept(), { status: 409 });
  await assert.rejects(send(transfer), { status: 409 });
});

test('pending transfer releases the previous assignee until a fresh acceptance', async t => {
  const { task, accept, send, decide } = fixture(t);
  const deadline = task.han_nop_minh_chung;
  await send(transfer);
  await assert.rejects(accept(), { status: 409 });
  task.trang_thai = 'in_progress';
  assert.equal(taskTiming(schedule, 'progress', task, 4, true).status, 'reassignment');
  await assert.rejects(decide({ decision: 'rejected', reason: 'No' }), { status: 409 });
  await decide({ decision: 'approved', replacementId: 9 });
  assert.equal(taskTiming(schedule, 'progress', task, 9).change, undefined);
  assert.equal(task.trang_thai, 'assigned');
  assert.equal(task.han_nop_minh_chung, deadline);
  await assert.rejects(accept(), { status: 404 });
  await accept({ ...actor, id: 9 });
});

test('Vietnam deadlines preserve old tasks and distinguish start and end days', () => {
  assert.equal(taskRequestLimit(schedule).toISOString(), '2026-12-24T17:00:00.000Z');
  assert.equal(taskDeadline(schedule, 'member', null).toISOString(), '2026-12-24T16:59:59.999Z');
  assert.equal(newTaskDeadline(schedule, 'member').toISOString(), '2026-12-23T16:59:59.999Z');
  assert.equal(newTaskDeadline(schedule, 'logistics').toISOString(), '2026-12-19T16:59:59.999Z');
});

test('only the assignee and creator may request and decide once, with a valid replacement', async t => {
  const { task, tx, send, decide, recipients } = fixture(t);
  await assert.rejects(send(transfer, owner), { status: 403 });
  await assert.rejects(send(transfer, { ...actor, id: 9 }), { status: 404 });
  await send(transfer);
  await assert.rejects(send(extension), { status: 409 });
  const approve = { decision: 'approved', replacementId: 9 };
  await assert.rejects(decide(approve, { ...owner, id: 10 }), { status: 403 });
  await assert.rejects(decide({ decision: 'approved' }), { status: 400 });
  await assert.rejects(decide({ ...approve, replacementId: 8 }), { status: 400 });
  await assert.rejects(decide({ ...approve, replacementId: 7 }), { status: 400 });
  tx.dang_ky_hoat_dong.count = async () => 1;
  await assert.rejects(decide(approve), { status: 409 });
  assert.equal(task.id_nguoi_dung, 8);
  tx.dang_ky_hoat_dong.count = async () => 0;
  await decide(approve);
  assert.equal(task.id_nguoi_dung, 9);
  assert.equal(taskTiming(schedule, 'progress', task, 9).change, undefined);
  await assert.rejects(decide(approve), { status: 409 });
  assert.deepEqual(recipients, [4, 9, 8]);
});

test('rejection preserves deadline, overdue extension allowed through last minute only', async t => {
  const { task, send, accept, decide } = fixture(t);
  await accept();
  const original = task.han_nop_minh_chung;
  await send(extension);
  await assert.rejects(decide({ decision: 'rejected' }), { status: 400 });
  await decide({ decision: 'rejected', reason: 'Cần bổ sung' });
  assert.equal(task.han_nop_minh_chung, original);
  t.mock.timers.tick(7 * 3600000);
  await assert.rejects(send({ ...extension, deadlineAt: '2026-12-24T17:00:00Z' }), { status: 400 });
  await send(extension);
  await assert.rejects(decide({ decision: 'approved' }), { status: 409 });
});

test('overdue logistics receives the proposed deadline and cannot request after cutoff', async t => {
  const { task, send, accept, decide } = fixture(t);
  await accept();
  task.loai_nhiem_vu = 'logistics';
  task.han_nop_minh_chung = newTaskDeadline(schedule, 'logistics');
  await send(extension);
  await decide({ decision: 'approved' });
  assert.equal(task.han_nop_minh_chung.toISOString(), '2026-12-24T16:59:59.999Z');
  t.mock.timers.tick(30 * 3600000);
  await assert.rejects(send(transfer), { status: 409 });
});

test('expired proposal allows a fresh request while retaining history', async t => {
  const { task, send, accept, requests } = fixture(t);
  await accept();
  await send({ ...extension, deadlineAt: '2026-12-23T18:00:00Z' });
  t.mock.timers.tick(8 * 3600000);
  assert.equal(taskTiming(schedule, 'progress', task, 8).change, undefined);
  await send(extension);
  assert.equal(requests[1].trang_thai, 'closed');
});
