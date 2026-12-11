const assert = require('node:assert/strict');
const test = require('node:test');
const { WorkspaceService } = require('../dist/modules/system/workspace.service');

test('marking a notification read targets only the unread row for the authenticated recipient', async () => {
  const user = { id: 7, role: 'staff' };
  const tx = { nguoi_nhan_thong_bao: { async updateMany({ where, data }) {
    assert.deepEqual(where, { id_nguoi_dung: user.id, id_thong_bao: 15, da_doc: false });
    assert.equal(data.da_doc, true);
    assert.ok(data.thoi_gian_doc instanceof Date);
    return { count: 1 };
  } } };
  const service = new WorkspaceService({ runInTransaction: (run) => run(tx) }, {
    async lockForWrite(client, principal, role) {
      assert.equal(client, tx);
      assert.equal(principal, user);
      assert.equal(role, user.role);
    },
  });
  assert.deepEqual(await service.markNotificationsRead(user, 15), { success: true });
});
