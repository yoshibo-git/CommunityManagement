const assert = require('node:assert/strict');
const test = require('node:test');
const { mkdtemp, readFile, rmdir, unlink } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { ActivitiesService } = require('../dist/modules/activities/activities.service');
const { readTaskEvidence, taskEvidenceLimit } = require('../dist/modules/activities/activity-image');

test('evidence awaits a separate approval by the activity owner', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'community-task-evidence-'));
  const previousDirectory = process.env.ACTIVITY_IMAGE_DIR;
  process.env.ACTIVITY_IMAGE_DIR = directory;
  const evidencePath = join(directory, 'task-9.evidence');
  t.after(async () => {
    if (previousDirectory === undefined) delete process.env.ACTIVITY_IMAGE_DIR;
    else process.env.ACTIVITY_IMAGE_DIR = previousDirectory;
    await unlink(evidencePath).catch((error) => { if (error.code !== 'ENOENT') throw error; });
    await rmdir(directory);
  });
  const buffer = Buffer.alloc(taskEvidenceLimit);
  buffer.write('%PDF-1.4\nproof');
  const evidence = { originalname: 'minh-chung.pdf', mimetype: 'application/pdf', buffer };
  const task = { status: 'assigned', assignee: 8 };
  let updates = 0;
  const tx = {
    $queryRaw: async () => [],
    hoat_dong: { findUnique: async () => ({
      id_nguoi_tao: 4, trang_thai: 'progress', chi_tiet_hoat_dong: { id_chi_tiet_hoat_dong: 2, thoi_gian_bat_dau: new Date(), thoi_gian_ket_thuc: new Date() },
    }) },
    phan_cong_nhiem_vu: {
      async findFirst({ where }) {
        assert.equal(where.id_chi_tiet_hoat_dong, 2);
        if (where.id_nguoi_dung !== undefined && where.id_nguoi_dung !== task.assignee) return null;
        return { trang_thai: task.status, id_nguoi_dung: task.assignee, loai_nhiem_vu: 'member',
          han_nop_minh_chung: null, yeu_cau_nhiem_vu: [] };
      },
      async update({ where, data }) {
        assert.deepEqual(where, { id_phan_cong: 9 });
        task.status = data.trang_thai;
        updates++;
      },
    },
  };
  const service = new ActivitiesService({ runInTransaction: (run) => run(tx) }, { lockForWrite: async () => {} });
  await assert.rejects(service.completeTask({ role: 'can_bo_khoa', id: 7 }, 1, 9), { status: 404 });
  await assert.rejects(service.completeTask({ role: 'staff', id: 5 }, 1, 9), { status: 404 });
  await assert.rejects(service.completeTask({ role: 'can_bo_khoa', id: 8 }, 1, 9, evidence), { status: 409 });
  task.status = 'in_progress';
  await assert.rejects(service.completeTask({ role: 'can_bo_khoa', id: 8 }, 1, 9), { status: 400 });
  await assert.rejects(service.completeTask({ role: 'can_bo_khoa', id: 8 }, 1, 9, { ...evidence, buffer: Buffer.from('invalid') }), { status: 400 });
  await assert.rejects(service.completeTask({ role: 'can_bo_khoa', id: 8 }, 1, 9, { ...evidence, buffer: Buffer.concat([buffer, Buffer.from([0])]) }), { status: 400 });
  assert.equal(updates, 0);
  assert.equal((await service.completeTask({ role: 'can_bo_khoa', id: 8 }, 1, 9, evidence)).status, 'pending_review');
  assert.deepEqual(await readFile(evidencePath), evidence.buffer);
  await service.completeTask({ role: 'can_bo_khoa', id: 8 }, 1, 9);
  assert.equal(updates, 1);
  const approve = user => service.completeTask(user, 1, 9, undefined, true);
  await assert.rejects(approve({ role: 'can_bo_khoa', id: 8 }), { status: 403 });
  await assert.rejects(approve({ role: 'staff', id: 5 }), { status: 403 });
  assert.equal((await approve({ role: 'staff', id: 4 })).status, 'completed');
  assert.equal(updates, 2);
  task.status = 'assigned';
  await assert.rejects(approve({ role: 'staff', id: 4 }), { status: 409 });
  const spreadsheet = {
    originalname: 'minh-chung.xlsx',
    mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: await readFile(join(__dirname, '../../frontend/templates/mau_ke_hoach.xlsx')),
  };
  const preview = service.previewEvidenceSpreadsheet({ role: 'can_bo_khoa', id: 8 }, { ...spreadsheet, buffer: Buffer.from(spreadsheet.buffer) });
  assert.ok(preview.sheets.length > 0);
  await assert.rejects(service.readSpreadsheet({ role: 'can_bo_khoa', id: 8 }, spreadsheet, false), { status: 403 });
  await assert.rejects(service.completeTask({ role: 'staff', id: 4 }, 1, 9, { ...spreadsheet, buffer: evidence.buffer }), { status: 400 });
  assert.equal((await service.completeTask({ role: 'staff', id: 4 }, 1, 9, spreadsheet)).status, 'pending_review');
  assert.deepEqual(await readFile(evidencePath), spreadsheet.buffer);
  assert.deepEqual(await readTaskEvidence(9), { data: spreadsheet.buffer, mime: spreadsheet.mimetype, name: 'minh-chung-9.xlsx' });
  assert.equal(updates, 3);
  assert.equal((await approve({ role: 'staff', id: 4 })).status, 'completed');
  assert.equal(updates, 4);
  const reader = new ActivitiesService({ phan_cong_nhiem_vu: { async findFirst({ where }) {
    assert.deepEqual(where.trang_thai, { in: ['pending_review', 'completed'] });
    assert.equal(where.chi_tiet_hoat_dong.id_hoat_dong, 1);
    return where.OR.some((entry) => entry.id_nguoi_dung === 8 ||
      entry.chi_tiet_hoat_dong?.hoat_dong.id_nguoi_tao === 4) ? { id_phan_cong: 9 } : null;
  } } }, {});
  await assert.rejects(reader.taskEvidence({ role: 'can_bo_khoa', id: 7 }, 1, 9), { status: 404 });
  assert.equal((await reader.taskEvidence({ role: 'can_bo_khoa', id: 8 }, 1, 9)).name, 'minh-chung-9.xlsx');
  assert.equal((await reader.taskEvidence({ role: 'staff', id: 4 }, 1, 9)).name, 'minh-chung-9.xlsx');
});
