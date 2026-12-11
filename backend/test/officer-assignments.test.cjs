const assert = require('node:assert/strict');
const test = require('node:test');
const { SystemController } = require('../dist/modules/system/system.controller');
const { WorkspaceService } = require('../dist/modules/system/workspace.service');
const { PublicContentService } = require('../dist/modules/system/public-content.service');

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
          trang_thai: { not: 'draft' },
          chi_tiet_hoat_dong: { phan_cong_nhiem_vu: { some: { id_nguoi_dung: 7 } } },
        });
        const tasks = select.chi_tiet_hoat_dong.select.phan_cong_nhiem_vu;
        assert.deepEqual(tasks.where, { id_nguoi_dung: 7 });
        assert.equal(tasks.select.nguoi_dung, undefined);
        return [{
          id_hoat_dong: 3, ten_hoat_dong: 'Ngày xanh', trang_thai: 'progress',
          chi_tiet_hoat_dong: { phan_cong_nhiem_vu: ['leader', 'member'].map((type, index) => ({
            id_phan_cong: index + 1, ten_nhiem_vu: type, loai_nhiem_vu: type, trang_thai: 'assigned',
          })) },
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
