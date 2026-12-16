const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PublicContentService } = require('../dist/modules/system/public-content.service');

function record(id, scope, status, faculty, cohorts = []) {
  const row = {
    id_hoat_dong: id, ten_hoat_dong: 'UTE', trang_thai: 'draft', pham_vi: scope,
    id_nguoi_tao: 51, cong_van: 'private', gioi_han_dang_ky: 30, diem_hoat_dong: 8, hinh_anh: null,
  };
  const signed = new Date('2026-01-01T00:00:00Z');
  const savedDetail = {
    thoi_gian_bat_dau: new Date('2026-12-20T00:30:00Z'), thoi_gian_ket_thuc: new Date('2026-12-20T04:30:00Z'),
    dia_diem: '48 Cao Thắng', ghi_chu_dia_diem: 'Hội trường A',
  };
  const cohortIds = cohorts.map((_, index) => index + 1);
  const snapshot = JSON.parse(JSON.stringify({ row, savedDetail, cohortIds }));
  return {
    ...row, trang_thai: status, chi_tiet_hoat_dong: savedDetail,
    khoa: faculty ? { ten_khoa: faculty } : null, _count: { dang_ky_hoat_dong: 12 },
    hoat_dong_khoa_hoc: cohorts.map((name, i) => ({ id_khoa_hoc: cohortIds[i], khoa_hoc: { ten_khoa_hoc: name } })),
    thong_bao: [{ id_yeu_cau_duyet: 5, thoi_gian_tao: signed }],
    yeu_cau_duyet_hoat_dong: [{ id_yeu_cau_duyet: 5, trang_thai: 'approved', thoi_gian_xu_ly: signed, anh_chup_ho_so: snapshot }],
  };
}

test('public cards require approval evidence and expose only the approved projection', async () => {
  const campus = record(1, 'toan_truong', 'published');
  const faculty = record(2, 'khoa', 'pending', 'Công nghệ số');
  const cohort = record(3, 'khoa_hoc', 'progress', null, ['22', 'Khóa 23']);
  const service = new PublicContentService({ hoat_dong: {
    findMany: async ({ where, include }) => {
      assert.deepEqual(where.pham_vi.in, ['toan_truong', 'khoa', 'khoa_hoc']);
      assert.deepEqual(where.trang_thai.in, ['published', 'pending', 'progress']);
      assert.equal(where.thong_bao.some.loai_thong_bao, 'NOTI-03');
      assert.equal(include._count.select.dang_ky_hoat_dong, true);
      return [campus, faculty, cohort, { ...faculty, thong_bao: [] }, { ...cohort, hoat_dong_khoa_hoc: [] },
        { ...campus, diem_hoat_dong: 99 }, { ...campus, yeu_cau_duyet_hoat_dong: [] }];
    },
  } });
  const { items } = await service.activities();
  assert.deepEqual(items.map(item => item.scopeLabel), ['Toàn trường', 'Khoa Công nghệ số', 'Khóa 22 · Khóa 23']);
  assert.deepEqual(items[0], {
    id: 1, name: 'UTE', status: 'published', scopeLabel: 'Toàn trường', imageUrl: null,
    location: '48 Cao Thắng', locationNote: 'Hội trường A', points: 8, capacity: 30, registrations: 12,
    startAt: '2026-12-20T00:30:00.000Z', endAt: '2026-12-20T04:30:00.000Z',
  });
});
