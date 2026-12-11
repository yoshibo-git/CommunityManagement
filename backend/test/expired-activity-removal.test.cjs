const assert = require('node:assert/strict');
const test = require('node:test');
const { ActivitiesService } = require('../dist/modules/activities/activities.service');

test('staff can remove an expired draft without deleting its review or activity data', async () => {
  const staff = { id: 4, role: 'staff' };
  const expired = new Date(0);
  let updates = 0;
  const tx = {
    $queryRaw: async () => [],
    hoat_dong: {
      async findFirst({ where }) {
        if (where.id_nguoi_tao !== staff.id) return null;
        return {
          trang_thai: where.id_hoat_dong === 4 ? 'completed' : 'draft',
          yeu_cau_duyet_hoat_dong: [{ trang_thai: ['pending', 'approved', 'rejected'][where.id_hoat_dong - 1] }],
          chi_tiet_hoat_dong: { thoi_gian_bat_dau: where.id_hoat_dong === 5 ? new Date(Date.now() + 60000) : expired },
        };
      },
      async update({ where, data }) {
        assert.ok(where.id_hoat_dong <= 3);
        assert.deepEqual(data, { trang_thai: 'cancelled' });
        updates++;
      },
    },
  };
  const service = new ActivitiesService({ runInTransaction: (callback) => callback(tx) }, { lockForWrite: async () => {} });
  for (const id of [1, 2, 3]) assert.deepEqual(await service.removeDraft(staff, id), { removed: true });
  await assert.rejects(service.removeDraft(staff, 4), { status: 409 });
  await assert.rejects(service.removeDraft(staff, 5), { status: 409 });
  await assert.rejects(service.removeDraft({ ...staff, id: 5 }, 1), { status: 404 });
  assert.equal(updates, 3);
});
