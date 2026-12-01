const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const { createClient } = require('redis');
const { mkdtemp } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { before, after, test } = require('node:test');
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/app.module');
const { configureApp } = require('../dist/app/configure-app');
const { readEnvironment } = require('../dist/common/config/environment');
const { hashPassword } = require('../dist/common/security/password');
const { PrismaService } = require('../dist/prisma/prisma.service');

const database = new URL(process.env.CM_REVIEW_TEST_DATABASE_URL ?? 'mysql://127.0.0.1/invalid');
const redis = new URL(process.env.CM_REVIEW_TEST_REDIS_URL ?? 'redis://127.0.0.1');
assert.equal(database.hostname, '127.0.0.1');
assert.equal(database.pathname, '/cm_review_test');
assert.ok(database.port && database.port !== '3306');
assert.equal(redis.hostname, '127.0.0.1');
assert.ok(redis.port && redis.port !== '6379');
const origin = 'http://127.0.0.1:3102';
const password = 'Review-fixtures-only-28';
const sessions = {};
let app, db, base, staffId, cohortId;

async function call(method, path, actor, payload) {
  const headers = { Origin: origin, ...(actor && { Cookie: sessions[actor] }) };
  const body = payload instanceof FormData ? payload : payload === undefined ? undefined : JSON.stringify(payload);
  if (typeof body === 'string') headers['Content-Type'] = 'application/json';
  return fetch(`${base}/${path}`, { method, headers, body });
}
async function response(method, path, actor, payload, status = method === 'POST' ? 201 : 200) {
  const result = await call(method, path, actor, payload);
  const raw = await result.text();
  assert.equal(result.status, status, `${method} ${path}: ${raw}`);
  return raw ? JSON.parse(raw) : null;
}

before(async () => {
  Object.assign(process.env, {
    NODE_ENV: 'development', DATABASE_URL: database.href, REDIS_URL: redis.href, AUTH_PASSWORD_ONLY: 'true',
    FACE_ENROLLMENT_DEMO: 'false', CORS_ALLOWED_ORIGINS: origin, SESSION_SECRET: randomUUID() + randomUUID(),
    ACTIVITY_IMAGE_DIR: await mkdtemp(join(tmpdir(), 'cm-review-test-')),
  });
  app = await NestFactory.create(AppModule, { logger: false });
  configureApp(app, readEnvironment());
  await app.listen(0, '127.0.0.1');
  base = `${await app.getUrl()}/api/v1`;
  db = app.get(PrismaService);
  const hash = await hashPassword(password);
  for (const faculty of ['A', 'B', 'C']) {
    await db.khoa.upsert({ where: { id_khoa: faculty }, update: {}, create: { id_khoa: faculty, ten_khoa: `Khoa ${faculty}` } });
  }
  cohortId = (await db.khoa_hoc.upsert({ where: { ten_khoa_hoc: 'K24' }, update: {}, create: { ten_khoa_hoc: 'K24' } })).id_khoa_hoc;
  for (const unit of ['CTSV', 'OTHER']) {
    await db.phong_ban.upsert({ where: { id_phong_ban: unit }, update: {}, create: { id_phong_ban: unit, ten_phong_ban: unit } });
  }
  for (const [username, role, type, faculty, cohort, department] of [
    ['staff', 'staff', 'staff', null, null],
    ['facultyA', 'can_bo_khoa', 'truong_khoa', 'A', null],
    ['deputyA', 'can_bo_khoa', 'staff', 'A', null],
    ['facultyB', 'can_bo_khoa', 'truong_khoa', 'B', null],
    ['officer', 'can_bo_chuc_nang', 'truong_phong_ctsv', null, null, 'CTSV'],
    ['clerk', 'can_bo_chuc_nang', 'staff', null, null, 'CTSV'],
    ['otherOfficer', 'can_bo_chuc_nang', 'truong_phong_ctsv', null, null, 'OTHER'],
    ['otherClerk', 'can_bo_chuc_nang', 'staff', null, null, 'OTHER'],
    ['admin', 'admin', 'staff', null, null],
    ['studentA', 'sinh_vien', 'student', 'A', cohortId],
    ['studentB', 'sinh_vien', 'student', 'B', null],
  ]) {
    const roleRow = await db.vai_tro.upsert({
      where: { ten_vai_tro: role }, update: {}, create: { ten_vai_tro: role },
    });
    const user = await db.nguoi_dung.upsert({ where: { ten_dang_nhap: username }, update: { id_khoa: faculty, id_phong_ban: department ?? null, loai_nguoi_dung: type }, create: {
      ten_dang_nhap: username, ho_ten: username, email: `${username}@test.invalid`, mat_khau: hash, trang_thai: 'active',
      loai_nguoi_dung: type, id_vai_tro: roleRow.id_vai_tro, id_khoa: faculty, id_khoa_hoc: cohort, id_phong_ban: department ?? null,
    } });
    if (username === 'staff') staffId = user.id_nguoi_dung;
    const login = await call('POST', 'auth/login/password', null, { username, password });
    assert.equal(login.status, 201);
    sessions[username] = login.headers.get('set-cookie').split(';')[0];
  }
});
after(async () => { if (app) await app.close(); });

test('Admin provisions a functional officer with a department and without a faculty', async () => {
  const account = { username: 'functionalFixture', name: 'Functional fixture', email: 'functional.fixture@example.com', role: 'can_bo_chuc_nang' };
  await response('POST', 'users', 'admin', account, 400);
  await response('POST', 'users', 'admin', { ...account, department: 'OTHER', position: 'head' }, 409);
  const created = await response('POST', 'users', 'admin', { ...account, department: 'CTSV', position: 'deputy' });
  assert.equal(created.id_phong_ban, 'CTSV');
  assert.equal(created.id_khoa, null);
  assert.equal(created.loai_nguoi_dung, 'pho_phong_ctsv');
  const departments = await response('GET', 'users/departments', 'admin');
  const ctsv = departments.find(({ kind, code }) => kind === 'department' && code === 'CTSV');
  assert.ok(ctsv.deputies.includes(account.name));
  const updated = await response('PATCH', `users/${created.id_nguoi_dung}`, 'admin', {
    name: account.name, email: account.email, phone: null, department: 'OTHER',
  });
  assert.equal(updated.id_phong_ban, 'OTHER');
  assert.equal(updated.loai_nguoi_dung, 'staff');
  const units = await response('GET', 'users/departments', 'admin');
  assert.ok(units.find(({ code }) => code === 'OTHER').candidates.some(({ id }) => id === created.id_nguoi_dung));
  assert.ok(!units.find(({ code }) => code === 'CTSV').candidates.some(({ id }) => id === created.id_nguoi_dung));
  assert.deepEqual(units.find(({ code }) => code === 'OTHER').heads, ['otherOfficer']);
  assert.ok(units.find(({ code }) => code === 'A').candidates.some(({ username }) => username === 'facultyA'));
  assert.ok(!units.find(({ code }) => code === 'B').candidates.some(({ username }) => username === 'facultyA'));
});

test('Admin creates a unit in its own catalog with no assigned leadership', async () => {
  const code = randomUUID().slice(0, 12);
  for (const kind of ['faculty', 'department']) {
    const unit = { kind, code, name: 'Test unit' };
    await response('POST', 'users/departments', 'staff', unit, 403);
    const created = await response('POST', 'users/departments', 'admin', unit);
    assert.deepEqual(created, { ...unit, heads: [], deputies: [], headId: null, deputyId: null, candidates: [] });
    await response('POST', 'users/departments', 'admin', unit, 409);
    const renamed = await response('PATCH', 'users/departments', 'admin', { ...unit, name: 'Renamed unit', headId: null, deputyId: null });
    assert.equal(renamed.name, 'Renamed unit');
    assert.ok((await response('GET', 'users/departments', 'admin')).some((row) => row.kind === kind && row.code === code));
  }
});

test('Admin can delete only an unlinked unit from the selected catalog', async () => {
  const code = randomUUID().slice(0, 12);
  const unit = { kind: 'faculty', code, name: 'Disposable test faculty' };
  await response('POST', 'users/departments', 'admin', unit);
  await response('POST', 'users/departments', 'admin', { ...unit, kind: 'department' });
  await response('DELETE', 'users/departments', 'staff', { kind: 'faculty', code }, 403);
  await response('DELETE', 'users/departments', 'admin', { kind: 'faculty', code: 'A' }, 409);
  await response('DELETE', 'users/departments', 'admin', { kind: 'department', code: 'CTSV' }, 409);
  const activity = await db.hoat_dong.create({ data: { ten_hoat_dong: 'Linked fixture', id_nguoi_tao: staffId, id_khoa: code } });
  await response('DELETE', 'users/departments', 'admin', { kind: 'faculty', code }, 409);
  await response('DELETE', 'users/departments', 'admin', { kind: 'department', code });
  assert.ok(await db.khoa.findUnique({ where: { id_khoa: code } }));
  assert.equal(await db.phong_ban.findUnique({ where: { id_phong_ban: code } }), null);
  assert.equal((await db.hoat_dong.findUniqueOrThrow({ where: { id_hoat_dong: activity.id_hoat_dong } })).id_khoa, code);
});

test('Admin locks an active account and revokes its existing sessions', async () => {
  const username = randomUUID();
  const target = await response('POST', 'users', 'admin', {
    username, name: 'Lock test fixture', email: `${username}@test.invalid`, role: 'staff',
  });
  const lockPath = `users/${target.id_nguoi_dung}/lock`;
  await response('POST', lockPath, 'staff', {}, 403);
  const admin = await db.nguoi_dung.findUniqueOrThrow({ where: { ten_dang_nhap: 'admin' } });
  await response('POST', `users/${admin.id_nguoi_dung}/lock`, 'admin', {}, 403);
  for (const actor of ['lockSessionA', 'lockSessionB']) {
    const login = await call('POST', 'auth/login/password', null, { username, password: '12345678' });
    assert.equal(login.status, 201);
    sessions[actor] = login.headers.get('set-cookie').split(';')[0];
    assert.equal((await call('GET', 'auth/session', actor)).status, 200);
  }
  const staleKey = `cm:session:${createHash('sha256').update(sessions.lockSessionA.split('=')[1]).digest('hex')}`;
  const redisClient = await createClient({ url: redis.href }).connect();
  try {
    const staleSession = await redisClient.get(staleKey);
    assert.ok(staleSession);
    assert.equal((await response('POST', lockPath, 'admin', {})).status, 'locked');
    assert.equal(await redisClient.get(staleKey), null);
    const unlockPath = `users/${target.id_nguoi_dung}/unlock`;
    await response('POST', unlockPath, 'staff', {}, 403);
    await response('POST', 'auth/login/password', null, { username, password: '12345678' }, 401);
    assert.equal((await response('POST', unlockPath, 'admin', {})).status, 'active');
    // Simulate an old Redis session that was not present in the index at revocation time.
    await redisClient.set(staleKey, staleSession, { EX: 60 });
    await response('POST', 'auth/login/password', null, { username, password: '12345678' });
  } finally {
    await redisClient.quit();
  }
  for (const actor of ['lockSessionA', 'lockSessionB']) {
    assert.equal((await call('GET', 'auth/session', actor)).status, 401);
  }
});

test('Admin cannot lock pending accounts and can restore accounts locked under the previous rules', async () => {
  const role = await db.vai_tro.findUniqueOrThrow({ where: { ten_vai_tro: 'sinh_vien' } });
  for (const status of ['pending_activation', 'pending_faceio']) {
    const username = randomUUID();
    const account = await db.nguoi_dung.create({ data: {
      id_vai_tro: role.id_vai_tro, ten_dang_nhap: username, email: `${username}@test.invalid`,
      ho_ten: 'Pending fixture', mat_khau: await hashPassword(password),
      loai_nguoi_dung: 'student', trang_thai: status,
    } });
    const path = `users/${account.id_nguoi_dung}/lock`;
    await response('POST', path, 'staff', {}, 403);
    await response('POST', path, 'admin', {}, 409);
    const where = { id_nguoi_dung: account.id_nguoi_dung };
    const unchanged = await db.nguoi_dung.findUniqueOrThrow({ where });
    assert.equal(unchanged.trang_thai, status);
    assert.equal(unchanged.thong_tin_khoa, null);
    await db.nguoi_dung.update({ where, data: {
      trang_thai: 'locked', thong_tin_khoa: { previousStatus: status, generation: randomUUID() },
    } });
    for (const search of ['Đã khóa', 'da khoa', 'locked']) {
      const matches = await response('GET', `users?search=${encodeURIComponent(search)}`, 'admin');
      assert.ok(matches.items.some((item) => item.id_nguoi_dung === account.id_nguoi_dung));
    }
    await response('POST', 'auth/login/password', null, { username, password }, 401);
    assert.equal((await response('POST', `users/${account.id_nguoi_dung}/unlock`, 'admin', {})).status, status);
  }
  const legacy = await db.nguoi_dung.create({ data: {
    id_vai_tro: role.id_vai_tro, ten_dang_nhap: randomUUID(), email: `${randomUUID()}@test.invalid`,
    ho_ten: 'Legacy locked fixture', mat_khau: await hashPassword(password), loai_nguoi_dung: 'student', trang_thai: 'locked',
  } });
  await response('POST', `users/${legacy.id_nguoi_dung}/unlock`, 'admin', {}, 409);
  assert.equal((await response('GET', `users/${legacy.id_nguoi_dung}`, 'admin')).trang_thai, 'locked');
});

const activities = 'activities';
const reviews = 'activities/reviews';
const runOffset = Math.floor(Math.random() * 10000) * 86400000;
const details = (day = 0) => ({
  name: 'Hoạt động kiểm thử', location: 'Đà Nẵng', latitude: 16, longitude: 108, points: 5,
  startAt: new Date(Date.now() + runOffset + (7 + day) * 86400000).toISOString().replace(/\.\d{3}Z$/, 'Z'),
  endAt: new Date(Date.now() + runOffset + (7 + day) * 86400000 + 3600000).toISOString().replace(/\.\d{3}Z$/, 'Z'),
});
const submitted = (scope, options = {}) => ({
  ...details(), scope, submitReview: true, submissionId: randomUUID(),
  ...(scope === 'khoa' ? { facultyId: 'A' } : scope === 'khoa_hoc' ? { cohortIds: [cohortId] } : {}), ...options,
});
function upload(payload, letter = false) {
  const form = new FormData();
  form.set('draft', JSON.stringify(payload));
  form.set('plan', new Blob(['%PDF-1.4\nplan'], { type: 'application/pdf' }), 'ke-hoach.pdf');
  if (letter) form.set('letter', new Blob(['%PDF-1.4\nletter'], { type: 'application/pdf' }), 'cong-van.pdf');
  return form;
}
const editor = (id) => response('GET', `activities/${id}/editor`, 'staff');
const decide = (id, actor, decision, reason, status) => response('POST', `${reviews}/${id}/decision`, actor, { decision, reason }, status);
const publish = async (id, overrides = {}, status = 200) => {
  const data = await editor(id);
  return response('PATCH', `activities/${id}`, 'staff', {
    name: data.name, revision: data.revision, publish: true, assignments: [{ type: 'leader', name: 'Trưởng BTC', userId: staffId }],
    ...overrides,
  }, status);
};
const belongs = async (actor, id) => (await response('GET', 'system/workspace', actor)).activities.some((activity) => activity.id === id);

test('accounts and activities present before migration retain access', async () => {
  for (const [username, role] of [['legacyStudent', 'sinh_vien'], ['legacyOther', 'user']]) {
    const login = await call('POST', 'auth/login/password', null, { username, password });
    assert.equal(login.status, 201);
    assert.equal((await login.json()).role, role);
    sessions[username] = login.headers.get('set-cookie').split(';')[0];
    const { activities: visible } = await response('GET', 'system/workspace', username);
    assert.ok(visible.some(({ name }) => name === 'Legacy activity'));
  }
  assert.equal(await db.yeu_cau_duyet_hoat_dong.count({ where: { hoat_dong: { ten_hoat_dong: 'Legacy activity' } } }), 0);
  const schedule = details(2);
  const legacy = await db.hoat_dong.create({ data: {
    ten_hoat_dong: 'Legacy registration', id_nguoi_tao: staffId, trang_thai: 'published',
    chi_tiet_hoat_dong: { create: { thoi_gian_bat_dau: new Date(schedule.startAt), thoi_gian_ket_thuc: new Date(schedule.endAt) } },
  } });
  await response('POST', `activities/${legacy.id_hoat_dong}/register`, 'legacyStudent', {});
  await response('POST', `activities/${legacy.id_hoat_dong}/unregister`, 'legacyStudent', {});
});

test('submission, history, notification and publication require the approved version', async () => {
  await response('POST', activities, 'staff', { ...details(), publish: true }, 400);
  await response('POST', activities, 'staff', { ...details() }, 400);
  const request = submitted('khoa');
  await response('POST', activities, 'staff', request, 400);
  await response('POST', activities, 'staff', upload(submitted('khoa', { facultyId: 'C' })), 409);
  const [created, retry] = await Promise.all([
    response('POST', activities, 'staff', upload(request)),
    response('POST', activities, 'staff', upload(request)),
  ]);
  assert.deepEqual(retry, created);
  const pending = await editor(created.id);
  assert.equal(pending.editable, false);
  await response('PATCH', `activities/${created.id}`, 'staff', { name: 'Sửa khi chờ', revision: pending.revision }, 409);
  assert.equal(await belongs('studentA', created.id), false);
  const inbox = await response('GET', 'notifications', 'facultyA');
  assert.equal(inbox.items.filter(({ reviewId }) => reviewId === created.reviewId).length, 1);
  assert.ok((await response('GET', reviews, 'facultyA')).some(({ id_yeu_cau_duyet }) => id_yeu_cau_duyet === created.reviewId));
  assert.ok(!(await response('GET', reviews, 'facultyB')).some(({ id_yeu_cau_duyet }) => id_yeu_cau_duyet === created.reviewId));
  assert.equal((await response('GET', `${reviews}/${created.reviewId}`, 'facultyA')).letterName, null);
  assert.equal((await call('GET', `${reviews}/${created.reviewId}/documents/plan`, 'facultyA')).status, 200);
  assert.equal((await call('GET', `${reviews}/${created.reviewId}/documents/plan`, 'facultyB')).status, 404);
  await decide(created.reviewId, 'facultyB', 'approved', undefined, 404);
  await decide(created.reviewId, 'staff', 'approved', undefined, 403);
  await decide(created.reviewId, 'facultyA', 'rejected', undefined, 400);
  await decide(created.reviewId, 'facultyA', 'rejected', 'Bổ sung nội dung');
  assert.equal((await response('GET', `${reviews}/${created.reviewId}`, 'staff')).ly_do_tu_choi, 'Bổ sung nội dung');
  assert.equal((await response('GET', 'notifications', 'staff')).items[0].reviewId, created.reviewId);
  const again = await response('PATCH', `activities/${created.id}`, 'staff', upload(submitted('khoa', { name: 'Bản mới', revision: (await editor(created.id)).revision }), true));
  assert.notEqual(again.reviewId, created.reviewId);
  assert.equal((await response('GET', `${reviews}/${again.reviewId}`, 'facultyA')).lan_gui, 2);
  await decide(again.reviewId, 'facultyA', 'approved');
  await decide(again.reviewId, 'facultyA', 'approved');
  await publish(created.id, { name: 'Nội dung khác' }, 409);
  const approved = await editor(created.id);
  await response('PATCH', `activities/${created.id}`, 'staff', upload({
    name: approved.name, revision: approved.revision, publish: true,
    assignments: [{ type: 'leader', name: 'Trưởng BTC', userId: staffId }],
  }, true), 409);
  assert.equal((await call('GET', `${reviews}/${again.reviewId}/documents/letter`, 'facultyA')).status, 200);
  const latest = await response('PATCH', `activities/${created.id}`, 'staff', {
    name: 'Bản mới nhất', revision: (await editor(created.id)).revision, submitReview: true, submissionId: randomUUID(),
  });
  await publish(created.id, {}, 409);
  await decide(latest.reviewId, 'facultyA', 'approved');
  await publish(created.id);
  await response('PATCH', `activities/${created.id}`, 'staff', { name: 'Đổi sau công bố', revision: (await editor(created.id)).revision }, 409);
  await response('PATCH', `activities/${created.id}/published-details`, 'staff', { name: 'Đổi sau công bố' }, 404);
  assert.equal(await belongs('studentA', created.id), true);
  assert.equal(await belongs('studentB', created.id), false);
  await response('POST', `activities/${created.id}/register`, 'studentB', {}, 404);
  await response('POST', `activities/${created.id}/register`, 'studentA', {});
  await response('POST', `activities/${created.id}/unregister`, 'studentA', {});
  await response('POST', `activities/${created.id}/register`, 'studentA', {});
  const detail = await db.chi_tiet_hoat_dong.findUniqueOrThrow({ where: { id_hoat_dong: created.id } });
  const checkin = await db.phien_diem_danh.create({ data: {
    id_chi_tiet_hoat_dong: detail.id_chi_tiet_hoat_dong, loai_diem_danh: 'check_in', trang_thai: 'open', yeu_cau_gps: true,
    thoi_gian_bat_dau: new Date(Date.now() - 60000), thoi_gian_ket_thuc: new Date(Date.now() + 60000),
    vi_do: 16, kinh_do: 108, ban_kinh_cho_phep: 100,
  } });
  assert.ok((await response('POST', `activities/${created.id}/attendance/prepare`, 'studentA', {})).proof);
  await response('POST', `activities/${created.id}/attendance/prepare`, 'studentB', {}, 409);
  const registration = await db.dang_ky_hoat_dong.findFirstOrThrow({ where: { id_hoat_dong: created.id } });
  await db.ket_qua_diem_danh.create({ data: { id_dang_ky: registration.id_dang_ky, id_phien_diem_danh: checkin.id_phien_diem_danh } });
  await db.hoat_dong.update({ where: { id_hoat_dong: created.id }, data: { trang_thai: 'pending_completed' } });
  await response('GET', `activities/${created.id}/attendance-review`, 'facultyB', undefined, 403);
  await response('GET', `activities/${created.id}/attendance-review`, 'facultyA');
  await response('POST', `activities/${created.id}/finalize`, 'staff', {}, 403);
  await response('POST', `activities/${created.id}/finalize`, 'facultyB', {}, 403);
  await Promise.all([
    response('POST', `activities/${created.id}/finalize`, 'facultyA', {}),
    response('POST', `activities/${created.id}/finalize`, 'facultyA', {}),
  ]);
  assert.equal(await db.thong_bao.count({ where: { id_hoat_dong: created.id, loai_thong_bao: 'NOTI-13' } }), 1);
  const completed = (await response('GET', 'system/workspace', 'studentA')).activities.find(({ id }) => id === created.id);
  assert.equal(completed.registrationStatus, 'completed');
  assert.equal(completed.awardedPoints, 5);
  assert.equal(completed.sessions[0].attended, true);
});

test('Functional departments share cohort and school requests and student visibility follows scope', async () => {
  for (const scope of ['khoa_hoc', 'toan_truong']) {
    const created = await response('POST', activities, 'staff', upload(submitted(scope, details(scope === 'toan_truong' ? 1 : 0))));
    assert.ok((await response('GET', 'notifications', 'officer')).items.some(({ reviewId }) => reviewId === created.reviewId));
    assert.ok((await response('GET', reviews, 'officer')).some(({ id_yeu_cau_duyet }) => id_yeu_cau_duyet === created.reviewId));
    await response('GET', reviews, 'clerk', undefined, 403);
    assert.ok((await response('GET', reviews, 'otherOfficer')).some(({ id_yeu_cau_duyet }) => id_yeu_cau_duyet === created.reviewId));
    assert.ok((await response('GET', 'notifications', 'otherOfficer')).items.some(({ reviewId }) => reviewId === created.reviewId));
    await decide(created.reviewId, 'otherClerk', 'approved', undefined, 404);
    await decide(created.reviewId, 'clerk', 'approved', undefined, 404);
    await decide(created.reviewId, 'otherOfficer', 'approved');
    await decide(created.reviewId, 'officer', 'approved', undefined, 409);
    const record = await db.chi_tiet_hoat_dong.findUniqueOrThrow({ where: { id_hoat_dong: created.id } });
    assert.ok(record.thoi_gian_bat_dau);
    await publish(created.id);
    assert.equal(await belongs('studentA', created.id), true);
    assert.equal(await belongs('studentB', created.id), scope === 'toan_truong');
    await response('POST', `activities/${created.id}/register`, 'studentB', {}, scope === 'toan_truong' ? 201 : 404);
  }
});

test('Admin filters by faculty and cohort and can appoint a faculty head without assigning a cohort', async () => {
  const name = 'Cán bộ kiểm thử';
  const filtered = await response('GET', `users?faculty=A&cohortId=${cohortId}`, 'admin');
  assert.ok(filtered.items.some((item) => item.ten_dang_nhap === 'studentA'));
  assert.ok(filtered.items.every((item) => item.id_khoa === 'A' && item.id_khoa_hoc === cohortId));
  const username = `27${randomUUID()}`;
  const account = { username, name, email: `${username}@test.invalid`, role: 'can_bo_khoa' };
  await response('POST', 'users', 'admin', account, 400);
  const created = await response('POST', 'users', 'admin', { ...account, faculty: 'C' });
  assert.equal(created.id_khoa_hoc, null);
  const login = await call('POST', 'auth/login/password', null, { username, password: '12345678' });
  assert.equal(login.status, 201);
  const listing = await response('GET', 'users', 'admin');
  assert.ok(listing.items.every(({ vai_tro }) => vai_tro.ten_vai_tro !== 'admin'));
  assert.equal(created.loai_nguoi_dung, 'staff');
  const appointed = await response('PATCH', `users/${created.id_nguoi_dung}`, 'admin', { name, email: account.email, phone: null, head: true });
  assert.equal(appointed.loai_nguoi_dung, 'truong_khoa');
  await response('PATCH', `users/${created.id_nguoi_dung}`, 'admin', { name, email: account.email, phone: null, head: false });
});

test('Both department leaders can review, with one decision and no replacement while pending', async () => {
  for (const [kind, code, leader, deputy, outsider, payload] of [
    ['faculty', 'A', 'facultyA', 'deputyA', 'facultyB', submitted('khoa')],
    ['department', 'OTHER', 'otherOfficer', 'otherClerk', 'facultyB', submitted('toan_truong')],
  ]) {
    const units = await response('GET', 'users/departments', 'admin');
    const unit = units.find((item) => item.kind === kind && item.code === code);
    const deputyId = unit.candidates.find(({ username }) => username === deputy).id;
    const outsiderId = (await db.nguoi_dung.findUniqueOrThrow({ where: { ten_dang_nhap: outsider } })).id_nguoi_dung;
    const leadership = { kind, code, headId: unit.headId, deputyId };
    await response('PATCH', 'users/departments', deputy, leadership, 403);
    await response('PATCH', 'users/departments', 'admin', { ...leadership, deputyId: outsiderId }, 400);
    await response('PATCH', 'users/departments', 'admin', { ...leadership, deputyId: unit.headId }, 400);
    await response('PATCH', 'users/departments', 'admin', leadership);
    const { reviewId } = await response('POST', activities, 'staff', upload(payload));
    for (const actor of [leader, deputy]) {
      assert.ok((await response('GET', reviews, actor)).some(({ id_yeu_cau_duyet }) => id_yeu_cau_duyet === reviewId));
      assert.ok((await response('GET', 'notifications', actor)).items.some((item) => item.reviewId === reviewId));
    }
    await response('GET', `${reviews}/${reviewId}`, outsider, undefined, 404);
    await response('PATCH', 'users/departments', 'admin', { ...leadership, deputyId: null }, 409);
    await response('PATCH', 'users/departments', 'admin', { ...leadership, headId: deputyId, deputyId: unit.headId }, 409);
    const decisions = await Promise.all([
      call('POST', `${reviews}/${reviewId}/decision`, leader, { decision: 'approved' }),
      call('POST', `${reviews}/${reviewId}/decision`, deputy, { decision: 'rejected', reason: 'Thiếu thông tin' }),
    ]);
    const statuses = decisions.map(({ status }) => status);
    assert.deepEqual([...statuses].sort(), [201, 409]);
    const saved = await db.yeu_cau_duyet_hoat_dong.findUniqueOrThrow({ where: { id_yeu_cau_duyet: reviewId } });
    assert.equal(saved.id_nguoi_duyet, statuses[0] === 201 ? unit.headId : deputyId);
    const updated = await response('PATCH', 'users/departments', 'admin', { ...leadership, headId: deputyId, deputyId: null });
    assert.equal(updated.headId, deputyId);
    assert.equal(updated.deputyId, null);
    const former = await db.nguoi_dung.findUniqueOrThrow({ where: { id_nguoi_dung: unit.headId } });
    assert.equal(former.loai_nguoi_dung, 'staff');
  }
});

test('linked external drafts keep their publication path and obey the shared edit and finalize restrictions', async () => {
  const external = await db.don_vi_ben_ngoai.create({ data: { ten_don_vi: 'Đơn vị kiểm thử bên ngoài' } });
  const activity = await db.hoat_dong.create({ data: {
    ten_hoat_dong: 'Hoạt động bên ngoài', id_nguoi_tao: staffId, id_don_vi: external.id_don_vi,
  } });
  assert.equal((await editor(activity.id_hoat_dong)).external, true);
  await publish(activity.id_hoat_dong, { ...details(3), name: activity.ten_hoat_dong });
  await response('PATCH', `activities/${activity.id_hoat_dong}/published-details`, 'staff', { name: 'Sửa sau công bố' }, 404);
  await response('POST', `activities/${activity.id_hoat_dong}/finalize`, 'staff', {}, 403);
  assert.equal(await db.yeu_cau_duyet_hoat_dong.count({ where: { id_hoat_dong: activity.id_hoat_dong } }), 0);
});
