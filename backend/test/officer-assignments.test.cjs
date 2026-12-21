const assert = require('node:assert/strict');
const test = require('node:test');
const { SystemController } = require('../dist/modules/system/system.controller');
const { WorkspaceService } = require('../dist/modules/system/workspace.service');
const { PublicContentService } = require('../dist/modules/system/public-content.service');

test('officer statistics count only the latest approved activities for the signed-in unit', async (t) => {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE nguoi_dung (id_nguoi_dung INTEGER, id_khoa TEXT, id_phong_ban TEXT);
    CREATE TABLE hoat_dong (id_hoat_dong INTEGER, trang_thai TEXT);
    CREATE TABLE yeu_cau_duyet_hoat_dong (id_yeu_cau_duyet INTEGER, id_hoat_dong INTEGER, id_nguoi_duyet INTEGER, trang_thai TEXT);
    INSERT INTO nguoi_dung VALUES (1,'CNS',NULL),(2,NULL,'CTSV');
  `);
  const actor = { trang_thai: 'active', id_khoa: 'CNS', id_phong_ban: null, vai_tro: { ten_vai_tro: 'can_bo_khoa' } };
  const controller = new SystemController(new WorkspaceService({
    nguoi_dung: { findUnique: ({ where }) => where.id_nguoi_dung === 7 ? actor : null },
    $queryRaw: (sql, ...values) => db.prepare(sql.join('?')).all(...values),
  }));
  const read = (role = actor.vai_tro.ten_vai_tro) => controller.officerStatistics({
    principal: { id: 7, role }, query: { departmentId: 'CTSV' },
  });
  assert.deepEqual(await read(), { school: 0, unit: 0, completed: 0 });
  db.exec(`
    INSERT INTO hoat_dong VALUES (1,'completed'),(2,'progress'),(3,'completed'),(4,'draft');
    INSERT INTO yeu_cau_duyet_hoat_dong VALUES (1,1,1,'approved'),(2,1,1,'approved'),
      (3,2,1,'approved'),(4,3,2,'approved'),(5,4,1,'approved'),(6,4,1,'rejected');
  `);
  assert.deepEqual(await read(), { school: 3, unit: 2, completed: 1 });
  for (const role of ['admin', 'staff', 'sinh_vien', 'can_bo_chuc_nang']) {
    await assert.rejects(read(role), { status: 403 });
  }
  actor.vai_tro.ten_vai_tro = 'can_bo_chuc_nang';
  await assert.rejects(read(), { status: 403 });
  actor.id_phong_ban = 'PTC';
  assert.deepEqual(await read(), { school: 3, unit: 0, completed: 0 });
  actor.id_phong_ban = 'CTSV';
  db.exec(`
    CREATE TABLE khoa (id_khoa TEXT, ten_khoa TEXT);
    INSERT INTO khoa VALUES ('CNS','Khoa CNS'),('KT','Khoa KT');
    ALTER TABLE hoat_dong ADD COLUMN pham_vi TEXT;
    ALTER TABLE hoat_dong ADD COLUMN id_khoa TEXT;
    UPDATE hoat_dong SET pham_vi = 'khoa', id_khoa = 'CNS' WHERE id_hoat_dong = 1;
    UPDATE hoat_dong SET pham_vi = 'khoa_hoc', id_khoa = 'CNS' WHERE id_hoat_dong = 2;
    UPDATE hoat_dong SET pham_vi = 'toan_truong' WHERE id_hoat_dong = 3;
    INSERT INTO hoat_dong VALUES (5,'completed','khoa','KT'),(6,'draft',NULL,NULL);
    INSERT INTO yeu_cau_duyet_hoat_dong VALUES (7,5,1,'approved');
  `);
  const stats = await read();
  assert.equal(stats.total, 6);
  assert.equal(stats.completed, 3);
  assert.deepEqual(Object.fromEntries(stats.groups.map(g => [g.label, g.count])),
    { 'Khoa CNS': 1, 'Khoa KT': 1, 'Khác': 1, 'Toàn trường': 1 });
  actor.trang_thai = 'locked';
  await assert.rejects(read(), { status: 403 });
});

test('activity assignments are only loaded for a visible officer activity detail', async () => {
  let assignmentReads = 0;
  const content = new PublicContentService({
    hoat_dong: { async findMany({ where }) {
      return where.id_hoat_dong === 99 ? [] : [{ id_hoat_dong: 12, _count: { dang_ky_hoat_dong: 0 } }];
    } },
    phan_cong_nhiem_vu: { async findMany({ where }) {
      assignmentReads++;
      const activity = where.chi_tiet_hoat_dong.hoat_dong;
      assert.equal(activity.id_hoat_dong, 12);
      assert.deepEqual(activity.OR[0].trang_thai.in, ['progress', 'completed']);
      assert.deepEqual(activity.OR[1].chi_tiet_hoat_dong.phan_cong_nhiem_vu.some, { id_nguoi_dung: 7 });
      assert.deepEqual(where.OR[0], { id_nguoi_dung: 7 });
      return [{ id_phan_cong: 1, id_nguoi_dung: 7, nguoi_dung: { ho_ten: 'Người phụ trách' } }];
    } },
  });
  const controller = new SystemController(null, content, null);
  const request = { principal: { id: 7, role: 'can_bo_khoa' } };
  assert.equal((await controller.officerActivities(request)).items[0].assignments, undefined);
  assert.deepEqual((await controller.officerActivities(request, 99)).items, []);
  assert.equal((await controller.officerActivities(request, 12)).items[0].assignments[0].assignee, 'Người phụ trách');
  assert.equal((await controller.officerActivities(request, 12)).items[0].assignments[0].mine, true);
  assert.equal(assignmentReads, 2);
  assert.throws(() => controller.officerActivities({ principal: { role: 'sinh_vien' } }, 12), { status: 403 });
});

test('officer assignments use only the session account, exclude drafts and group tasks by activity', async () => {
  const lookup = {
    hoat_dong: {
      async findMany({ where, select }) {
        assert.deepEqual(where, {
          trang_thai: { notIn: ['draft', 'pending_approve'] },
          chi_tiet_hoat_dong: { phan_cong_nhiem_vu: { some: { id_nguoi_dung: 7 } } },
        });
        const tasks = select.chi_tiet_hoat_dong.select.phan_cong_nhiem_vu;
        assert.deepEqual(tasks.where, { id_nguoi_dung: 7 });
        assert.equal(tasks.select.nguoi_dung, undefined);
        return [{
          id_hoat_dong: 3, ten_hoat_dong: 'Ngày xanh', trang_thai: 'progress',
          chi_tiet_hoat_dong: {
            thoi_gian_bat_dau: new Date('2026-12-05T01:00:00Z'), thoi_gian_ket_thuc: new Date('2026-12-05T04:00:00Z'),
            phan_cong_nhiem_vu: ['leader', 'member'].map((type, index) => ({
              id_phan_cong: index + 1, ten_nhiem_vu: type, loai_nhiem_vu: type, trang_thai: 'assigned',
            })),
          },
        }];
      },
    },
  };
  const controller = new SystemController(new WorkspaceService(lookup), null, null);
  for (const role of ['can_bo_khoa', 'can_bo_chuc_nang']) {
    const result = await controller.officerAssignments({
      principal: { id: 7, role, type: null }, query: { userId: 99 }, body: { userId: 99 },
    });
    assert.equal(result.length, 1);
    assert.equal(result[0].status, 'progress');
    assert.deepEqual(result[0].tasks.map(({ type }) => type), ['leader', 'member']);
  }
  for (const role of ['staff', 'sinh_vien', 'admin']) {
    await assert.rejects(controller.officerAssignments({ principal: { id: 7, role } }), { status: 403 });
  }
  for (const role of ['staff', 'sinh_vien']) {
    const result = await controller.personalAssignments({ principal: { id: 7, role }, query: { userId: 99 } });
    assert.deepEqual(result[0].tasks.map(({ type }) => type), ['leader', 'member']);
  }
  await assert.rejects(controller.personalAssignments({ principal: { id: 7, role: 'admin' } }), { status: 403 });
});
