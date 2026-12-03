const assert = require('node:assert/strict');
const test = require('node:test');
const { SystemController } = require('../dist/modules/system/system.controller');
const { WorkspaceService } = require('../dist/modules/system/workspace.service');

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
});
