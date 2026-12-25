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
const { AuthService } = require('../dist/modules/auth/auth.service');
const { AttendanceService, sessionConfigurationRevision } = require('../dist/modules/attendance/attendance.service');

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
let app, db, base, staffId, leaderId, cohortId, secondCohortId;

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
  secondCohortId = (await db.khoa_hoc.upsert({ where: { ten_khoa_hoc: 'K25' }, update: {}, create: { ten_khoa_hoc: 'K25' } })).id_khoa_hoc;
  for (const unit of ['CTSV', 'OTHER']) {
    await db.phong_ban.upsert({ where: { id_phong_ban: unit }, update: {}, create: { id_phong_ban: unit, ten_phong_ban: unit } });
  }
  for (const [username, role, type, faculty, cohort, department] of [
    ['staff', 'staff', 'staff', null, null],
    ['facultyA', 'can_bo_khoa', 'truong_khoa', 'A', null],
    ['deputyA', 'can_bo_khoa', 'staff', 'A', null],
    ['facultyB', 'can_bo_khoa', 'truong_khoa', 'B', null],
    ['officer', 'can_bo_chuc_nang', 'truong_phong', null, null, 'CTSV'],
    ['ctsvDeputy', 'can_bo_chuc_nang', 'staff', null, null, 'CTSV'],
    ['clerk', 'can_bo_chuc_nang', 'staff', null, null, 'CTSV'],
    ['otherOfficer', 'can_bo_chuc_nang', 'truong_phong', null, null, 'OTHER'],
    ['otherClerk', 'can_bo_chuc_nang', 'staff', null, null, 'OTHER'],
    ['admin', 'admin', 'staff', null, null],
    ['studentA', 'sinh_vien', 'student', 'A', cohortId],
    ['studentB', 'sinh_vien', 'student', 'B', null],
    ['studentA25', 'sinh_vien', 'student', 'A', secondCohortId],
    ['studentAWithoutCohort', 'sinh_vien', 'student', 'A', null],
    ['studentB24', 'sinh_vien', 'student', 'B', cohortId],
  ]) {
    const roleRow = await db.vai_tro.upsert({
      where: { ten_vai_tro: role }, update: {}, create: { ten_vai_tro: role },
    });
    const user = await db.nguoi_dung.upsert({ where: { ten_dang_nhap: username }, update: { id_khoa: faculty, id_phong_ban: department ?? null, loai_nguoi_dung: type }, create: {
      ten_dang_nhap: username, ho_ten: username, email: `${username}@test.invalid`, mat_khau: hash, trang_thai: 'active',
      loai_nguoi_dung: type, id_vai_tro: roleRow.id_vai_tro, id_khoa: faculty, id_khoa_hoc: cohort, id_phong_ban: department ?? null,
    } });
    if (username === 'staff') staffId = user.id_nguoi_dung;
    if (username === 'facultyA') leaderId = user.id_nguoi_dung;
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
  assert.equal(created.loai_nguoi_dung, 'pho_phong');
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
const runStart = Math.ceil(Date.now() / 300000) * 300000 + runOffset + 7 * 86400000;
const instant = (timestamp) => new Date(timestamp).toISOString();
const details = (day = 0) => ({
  name: 'Hoạt động kiểm thử', location: 'Đà Nẵng', latitude: 16, longitude: 108, points: 5,
  startAt: instant(runStart + day * 86400000),
  endAt: instant(runStart + day * 86400000 + 3600000),
});
function submitted(scope, options = {}) {
  const activity = { ...details(), ...options };
  const start = Date.parse(activity.startAt);
  const end = Date.parse(activity.endAt);
  return {
    scope, submitReview: true, submissionId: randomUUID(),
    assignments: [{ type: 'leader', name: 'Trưởng BTC', userId: leaderId }],
    ...(scope === 'khoa' ? { facultyId: 'A' } : scope === 'khoa_hoc' ? { cohortIds: [cohortId] } : {}),
    ...activity,
    ...(!options.revision && { attendanceSessions: [
      { type: 'check_in', startAt: instant(start), endAt: instant(start + 300000), radius: 100 },
      { type: 'check_out', startAt: instant(end), endAt: instant(end + 300000), radius: 100 },
    ] }),
  };
}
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
    name: data.name, revision: data.revision, publish: true, assignments: [{ type: 'leader', name: 'Trưởng BTC', userId: leaderId }],
    ...overrides,
  }, status);
};
const belongs = async (actor, id) => (await response('GET', 'system/workspace', actor)).activities.some((activity) => activity.id === id);

test('editing a legacy activity keeps unchanged off-grid times and the saved checkout setting', async () => {
  const startAt = instant(Date.parse(details().startAt) + 767000);
  const endAt = details().endAt;
  const activity = await db.hoat_dong.create({ data: {
    ten_hoat_dong: 'Legacy timing fixture', id_nguoi_tao: staffId, trang_thai: 'draft',
    chi_tiet_hoat_dong: { create: { thoi_gian_bat_dau: new Date(startAt), thoi_gian_ket_thuc: new Date(endAt), vi_do: 16, kinh_do: 108 } },
  } });
  const path = `activities/${activity.id_hoat_dong}`;
  const original = await editor(activity.id_hoat_dong);
  const update = { name: 'Updated legacy fixture', revision: original.revision, startAt, endAt, requiresCheckout: true };
  await response('PATCH', path, 'staff', { ...update, startAt: instant(Date.parse(startAt) + 60000) }, 400);
  await response('PATCH', path, 'staff', update);
  const saved = await editor(activity.id_hoat_dong);
  assert.equal(saved.startAt, startAt);
  assert.equal(saved.requiresCheckout, false);
  const sessionStart = Date.parse(details().startAt) + 1800000;
  const session = { type: 'check_in', startAt: instant(sessionStart), endAt: instant(sessionStart + 600000), radius: 100 };
  await response('POST', `${path}/attendance-sessions`, 'staff', { ...session, startAt: instant(sessionStart + 60000) }, 400);
  const { id } = await response('POST', `${path}/attendance-sessions`, 'staff', session);
  const reversedCheckout = { type: 'check_out', startAt: instant(sessionStart - 900000), endAt: instant(sessionStart - 300000), radius: 100 };
  await response('POST', `${path}/attendance-sessions`, 'staff', reversedCheckout, 409);
  await response('POST', `${path}/attendance-sessions`, 'staff', {
    ...reversedCheckout, startAt: session.endAt, endAt: instant(Date.parse(session.endAt) + 300000),
  });
  const where = { id_phien_diem_danh: id };
  const legacyStart = new Date(sessionStart + 37000);
  const legacySession = await db.phien_diem_danh.update({ where, data: { thoi_gian_bat_dau: legacyStart } });
  await response('PATCH', `${path}/attendance-sessions`, 'staff', {
    ...session, startAt: legacyStart.toISOString(), radius: 150, revision: sessionConfigurationRevision(legacySession),
  });
  assert.equal((await db.phien_diem_danh.findUniqueOrThrow({ where })).thoi_gian_bat_dau.getTime(), legacyStart.getTime());
});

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

test('calendar serializes concurrent submissions and rejects a 90-minute gap but accepts two hours', async () => {
  const base = Math.floor(runStart / 86400000) * 86400000 + 22 * 86400000;
  const request = (minutes) => upload(submitted('khoa', {
    startAt: instant(base + minutes * 60000), endAt: instant(base + (minutes + 60) * 60000),
  }));
  const results = await Promise.all([0, 1].map(() => call('POST', activities, 'staff', request(180))));
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  const blocked = await response('POST', activities, 'staff', request(330), 409);
  assert.match(blocked.message, /2 giờ/);
  await response('POST', activities, 'staff', request(360));
});

test('staff can submit an activity before configuring its attendance sessions', async () => {
  const request = submitted('khoa', details(3));
  const created = await response('POST', activities, 'staff', upload({ ...request, attendanceSessions: undefined }));
  assert.ok(created.reviewId);
  const draft = await editor(created.id);
  assert.equal(draft.requiresCheckout, true);
  assert.equal(await db.phien_diem_danh.count({ where: { chi_tiet_hoat_dong: { id_hoat_dong: created.id } } }), 0);
  const draftSessionsUrl = `activities/${created.id}/attendance-sessions/draft`;
  const [checkIn, checkOut] = request.attendanceSessions;
  await response('POST', draftSessionsUrl, 'staff', { sessions: [checkIn, { ...checkOut, endAt: checkOut.startAt }] }, 400);
  assert.equal(await db.phien_diem_danh.count({ where: { chi_tiet_hoat_dong: { id_hoat_dong: created.id } } }), 0);
  await response('POST', draftSessionsUrl, 'staff', { sessions: [checkIn] });
  assert.equal((await editor(created.id)).reviewStatus, 'pending');
  await decide(created.reviewId, 'facultyA', 'approved');
  assert.equal((await editor(created.id)).status, 'published');
  assert.equal(await db.phien_diem_danh.count({ where: { chi_tiet_hoat_dong: { id_hoat_dong: created.id } } }), 1);
});

test('submission, history, notification and publication require the approved version', async () => {
  await response('POST', activities, 'staff', { ...details(), publish: true }, 400);
  await response('POST', activities, 'staff', { ...details() }, 400);
  const request = submitted('khoa');
  await response('POST', activities, 'staff', request, 400);
  const [checkInConfig, checkOutConfig] = request.attendanceSessions;
  const invalidTime = instant(Date.parse(request.startAt) + 3 * 60000);
  await response('POST', activities, 'staff', upload({ ...request, startAt: invalidTime }), 400);
  await response('POST', activities, 'staff', upload({
    ...request, attendanceSessions: [{ ...checkInConfig, startAt: invalidTime }, checkOutConfig],
  }), 400);
  const reversed = await response('POST', activities, 'staff', upload({
    ...request, attendanceSessions: [{ ...checkOutConfig, startAt: checkInConfig.startAt, endAt: checkInConfig.endAt },
      { ...checkInConfig, startAt: instant(Date.parse(checkInConfig.endAt) + 300000), endAt: instant(Date.parse(checkInConfig.endAt) + 600000) }],
  }), 409);
  assert.match(reversed.message, /Check-in kết thúc/);
  await response('POST', activities, 'staff', upload(submitted('khoa', { facultyId: 'C' })), 409);
  const [created, retry] = await Promise.all([
    response('POST', activities, 'staff', upload({ ...request, requiresCheckout: false })),
    response('POST', activities, 'staff', upload({ ...request, requiresCheckout: false })),
  ]);
  assert.deepEqual(retry, created);
  const pending = await editor(created.id);
  assert.equal(pending.editable, false);
  assert.equal(pending.requiresCheckout, true);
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
  await publish(created.id, { name: 'Nội dung khác' }, 409);
  assert.equal((await call('GET', `${reviews}/${again.reviewId}/documents/letter`, 'facultyA')).status, 200);
  await decide(again.reviewId, 'facultyA', 'rejected', 'Cần bổ sung phân công');
  const beforeAssignments = await editor(created.id);
  for (const username of ['staff', 'facultyA', 'clerk']) {
    const candidates = await response('GET', `activities/assignees?role=leader&search=${username}`, 'staff');
    assert.ok(candidates.some(({ ten_dang_nhap }) => ten_dang_nhap === username));
  }
  const students = await response('GET', 'activities/assignees?role=leader&search=studentA', 'staff');
  assert.equal(students.length, 0);
  const assignmentUpdate = {
    name: beforeAssignments.name, revision: beforeAssignments.revision, saveAssignments: true,
    assignments: [{ name: 'Trưởng BTC', type: 'leader', userId: leaderId }],
  };
  await response('PATCH', `activities/${created.id}`, 'staff', assignmentUpdate);
  await response('PATCH', `activities/${created.id}`, 'staff', assignmentUpdate, 409);
  const afterAssignments = await editor(created.id);
  assert.equal(afterAssignments.canPublish, false);
  assert.equal(afterAssignments.assignments[0].userId, String(leaderId));
  const latest = await response('PATCH', `activities/${created.id}`, 'staff', {
    name: 'Bản mới nhất', revision: afterAssignments.revision, submitReview: true, submissionId: randomUUID(),
  });
  await publish(created.id, {}, 409);
  await decide(latest.reviewId, 'facultyA', 'approved');
  await decide(latest.reviewId, 'facultyA', 'approved');
  assert.equal((await editor(created.id)).status, 'published');
  assert.equal(await db.thong_bao.count({ where: { id_hoat_dong: created.id, loai_thong_bao: 'NOTI-03' } }), 1);
  await publish(created.id, {}, 409);
  await response('PATCH', `activities/${created.id}`, 'staff', { name: 'Đổi sau công bố', revision: (await editor(created.id)).revision }, 409);
  await response('PATCH', `activities/${created.id}/published-details`, 'staff', { name: 'Đổi sau công bố' }, 404);
  assert.equal(await belongs('studentA', created.id), true);
  assert.equal(await belongs('studentB', created.id), false);
  await response('POST', `activities/${created.id}/register`, 'studentB', {}, 404);
  await response('POST', `activities/${created.id}/register`, 'studentA', {});
  await response('POST', `activities/${created.id}/unregister`, 'studentA', {});
  await response('POST', `activities/${created.id}/register`, 'studentA', {});
  const detail = await db.chi_tiet_hoat_dong.findUniqueOrThrow({ where: { id_hoat_dong: created.id } });
  assert.equal(detail.yeu_cau_check_out, true);
  const configured = await db.phien_diem_danh.findMany({ where: { id_chi_tiet_hoat_dong: detail.id_chi_tiet_hoat_dong } });
  assert.deepEqual(configured.map(({ loai_diem_danh }) => loai_diem_danh).sort(), ['check_in', 'check_out']);
  const checkout = configured.find(({ loai_diem_danh }) => loai_diem_danh === 'check_out');
  const checkoutWhere = { id_phien_diem_danh: checkout.id_phien_diem_danh };
  const openCheckout = `activities/${created.id}/attendance-sessions/${checkout.id_phien_diem_danh}/open`;
  await db.phien_diem_danh.update({ where: checkoutWhere, data: {
    thoi_gian_bat_dau: new Date(Date.now() - 60000), thoi_gian_ket_thuc: new Date(Date.now() + 60000),
  } });
  const earlyCheckout = await response('POST', openCheckout, 'staff', {}, 409);
  assert.match(earlyCheckout.message, /Check-in kết thúc/);
  await app.get(AttendanceService).openDueSessions();
  assert.equal((await db.phien_diem_danh.findUniqueOrThrow({ where: checkoutWhere })).trang_thai, 'scheduled');
  const auth = app.get(AuthService);
  const cookie = { cookie: sessions.studentA };
  const student = await auth.current({ headers: cookie });
  for (const type of ['check_in', 'check_out']) {
    const session = configured.find(({ loai_diem_danh }) => loai_diem_danh === type);
    const where = { id_phien_diem_danh: session.id_phien_diem_danh };
    await db.phien_diem_danh.update({ where, data: {
      trang_thai: type === 'check_in' ? 'open' : 'scheduled', thoi_gian_bat_dau: new Date(Date.now() - 60000), thoi_gian_ket_thuc: new Date(Date.now() + 60000),
    } });
    if (type === 'check_out') {
      await response('POST', openCheckout, 'staff', {});
      const checkIn = configured.find(({ loai_diem_danh }) => loai_diem_danh === 'check_in');
      assert.equal((await db.phien_diem_danh.findUniqueOrThrow({ where: { id_phien_diem_danh: checkIn.id_phien_diem_danh } })).trang_thai, 'locked');
    }
    const path = `activities/${created.id}/attendance`;
    const { proof } = await response('POST', `${path}/prepare`, 'studentA', {});
    await response('POST', `${path}/prepare`, 'studentB', {}, 409);
    const headers = { ...cookie, Origin: origin, 'Content-Type': 'application/json', 'X-Attendance-Proof': proof };
    const gps = await fetch(`${base}/${path}/gps`, { method: 'POST', headers,
      body: JSON.stringify({ latitude: 16, longitude: 108, accuracy: 10, timestamp: Date.now() }),
    });
    assert.equal(gps.status, 201);
    // Supply a verified face proof as a fixture. The confirmation and database write use the real API.
    await auth.recordAttendanceProof(student, created.id, proof, 'face', '1');
    if (Date.now() % 300000 > 298000 || Date.now() % 300000 < 1000) await new Promise((done) => setTimeout(done, 3100));
    const before = Math.floor(Date.now() / 1000) * 1000;
    const confirmation = await fetch(`${base}/${path}/confirm`, { method: 'POST', headers, body: '{}' });
    const after = Math.ceil(Date.now() / 1000) * 1000;
    assert.equal(confirmation.status, 201);
    const { thoi_gian_diem_danh: recorded } = await db.ket_qua_diem_danh.findFirstOrThrow({ where });
    assert.ok(recorded.getTime() >= before && recorded.getTime() <= after);
    assert.notEqual(recorded.getTime() % 300000, 0);
    await db.phien_diem_danh.update({ where, data: { trang_thai: 'closed', thoi_gian_ket_thuc: new Date() } });
  }
  await db.hoat_dong.update({ where: { id_hoat_dong: created.id }, data: { trang_thai: 'pending_completed' } });
  const awaitingCompletion = (await response('GET', 'system/workspace', 'facultyA')).activities.find(({ id }) => id === created.id);
  const approvedReview = await response('GET', `${reviews}/${latest.reviewId}`, 'facultyA');
  assert.deepEqual(awaitingCompletion.reviewSubmission, { attempt: approvedReview.lan_gui, sentAt: approvedReview.thoi_gian_gui });
  await response('GET', `activities/${created.id}/attendance-review`, 'facultyB', undefined, 403);
  await response('GET', `activities/${created.id}/attendance-review`, 'facultyA');
  await db.phien_diem_danh.update({ where: checkoutWhere, data: {
    trang_thai: 'scheduled', thoi_gian_bat_dau: new Date(Date.now() + 30000), thoi_gian_ket_thuc: new Date(Date.now() + 60000),
  } });
  await response('POST', `activities/${created.id}/finalize`, 'staff', {}, 409);
  await response('POST', `activities/${created.id}/finalize`, 'facultyB', {}, 403);
  await response('POST', `activities/${created.id}/finalize`, 'facultyA', {}, 403);
  assert.equal(await db.thong_bao.count({ where: { id_hoat_dong: created.id, loai_thong_bao: 'NOTI-13' } }), 0);
  await db.phien_diem_danh.update({ where: checkoutWhere, data: { thoi_gian_ket_thuc: new Date(Date.now() + 60000) } });
  await db.chi_tiet_hoat_dong.update({
    where: { id_hoat_dong: created.id }, data: { thoi_gian_ket_thuc: new Date() },
  });
  await new Promise((done) => setTimeout(done, 5500));
  assert.equal((await db.hoat_dong.findUniqueOrThrow({ where: { id_hoat_dong: created.id } })).trang_thai, 'pending_completed');
  await db.phien_diem_danh.update({ where: checkoutWhere, data: {
    trang_thai: 'closed', thoi_gian_bat_dau: new Date(Date.now() - 60000), thoi_gian_ket_thuc: new Date(),
  } });
  await new Promise((done) => setTimeout(done, 5500));
  assert.equal((await db.hoat_dong.findUniqueOrThrow({ where: { id_hoat_dong: created.id } })).trang_thai, 'pending_completed');
  await Promise.all([1, 2].map(() => response('POST', `activities/${created.id}/finalize`, 'staff', {})));
  assert.equal(await db.thong_bao.count({ where: { id_hoat_dong: created.id, loai_thong_bao: 'NOTI-13' } }), 1);
  const completed = (await response('GET', 'system/workspace', 'studentA')).activities.find(({ id }) => id === created.id);
  assert.equal(completed.registrationStatus, 'completed');
  assert.equal(completed.awardedPoints, 5);
  assert.equal(completed.sessions[0].attended, true);
  const reviewedCompletion = (await response('GET', 'system/workspace', 'facultyA')).activities.find(({ id }) => id === created.id);
  assert.equal(reviewedCompletion?.status, 'completed');
  assert.equal(await belongs('facultyB', created.id), false);
});

test('Only active CTSV leaders receive and decide cohort and school requests', async () => {
  const deputy = await db.nguoi_dung.update({ where: { ten_dang_nhap: 'ctsvDeputy' }, data: { loai_nguoi_dung: 'pho_phong' } });
  sessions.ctsvDeputy = (await call('POST', 'auth/login/password', null, { username: 'ctsvDeputy', password })).headers.get('set-cookie').split(';')[0];
  for (const scope of ['khoa_hoc', 'toan_truong']) {
    const created = await response('POST', activities, 'staff', upload(submitted(scope, details(scope === 'toan_truong' ? 1 : 4))));
    const second = await response('POST', activities, 'staff', upload(submitted(scope, details(scope === 'toan_truong' ? 13 : 12))));
    assert.ok((await response('GET', 'notifications', 'officer')).items.some(({ reviewId }) => reviewId === created.reviewId));
    assert.ok((await response('GET', 'notifications', 'ctsvDeputy')).items.some(({ reviewId }) => reviewId === created.reviewId));
    assert.ok((await response('GET', reviews, 'officer')).some(({ id_yeu_cau_duyet }) => id_yeu_cau_duyet === created.reviewId));
    await response('GET', reviews, 'clerk', undefined, 403);
    assert.ok(!(await response('GET', reviews, 'otherOfficer')).some(({ id_yeu_cau_duyet }) => id_yeu_cau_duyet === created.reviewId));
    assert.ok(!(await response('GET', 'notifications', 'otherOfficer')).items.some(({ reviewId }) => reviewId === created.reviewId));
    await response('GET', `${reviews}/${created.reviewId}/documents/plan`, 'otherOfficer', undefined, 404);
    await decide(created.reviewId, 'otherClerk', 'approved', undefined, 404);
    await decide(created.reviewId, 'clerk', 'approved', undefined, 404);
    await decide(created.reviewId, 'otherOfficer', 'approved', undefined, 404);
    await decide(created.reviewId, 'officer', 'approved');
    await decide(second.reviewId, 'ctsvDeputy', 'approved');
    await db.nguoi_dung.update({ where: { id_nguoi_dung: deputy.id_nguoi_dung }, data: { id_phong_ban: 'OTHER', loai_nguoi_dung: 'staff' } });
    sessions.ctsvDeputy = (await call('POST', 'auth/login/password', null, { username: 'ctsvDeputy', password })).headers.get('set-cookie').split(';')[0];
    assert.ok((await response('GET', reviews, 'ctsvDeputy')).some(({ id_yeu_cau_duyet }) => id_yeu_cau_duyet === second.reviewId));
    await response('GET', `${reviews}/${second.reviewId}/documents/plan`, 'ctsvDeputy');
    await decide(second.reviewId, 'ctsvDeputy', 'approved', undefined, 404);
    await db.nguoi_dung.update({ where: { id_nguoi_dung: deputy.id_nguoi_dung }, data: { id_phong_ban: 'CTSV', loai_nguoi_dung: 'pho_phong' } });
    sessions.ctsvDeputy = (await call('POST', 'auth/login/password', null, { username: 'ctsvDeputy', password })).headers.get('set-cookie').split(';')[0];
    const record = await db.chi_tiet_hoat_dong.findUniqueOrThrow({ where: { id_hoat_dong: created.id } });
    assert.ok(record.thoi_gian_bat_dau);
    assert.equal((await editor(created.id)).status, 'published');
    assert.equal(await belongs('studentA', created.id), true);
    assert.equal(await belongs('studentB', created.id), scope === 'toan_truong');
    await response('POST', `activities/${created.id}/register`, 'studentB', {}, scope === 'toan_truong' ? 201 : 404);
  }
});

test('combined scope restricts student visibility and registration to the faculty and selected cohorts', async () => {
  const filters = { facultyId: 'A', cohortIds: [cohortId, secondCohortId] };
  await response('POST', activities, 'staff', upload(submitted('toan_truong', filters)), 400);
  for (const [scope, reviewer, otherReviewer, day] of [
    ['khoa', 'facultyA', 'officer', 10], ['khoa_hoc', 'facultyA', 'officer', 11],
  ]) {
    const { id, reviewId } = await response('POST', activities, 'staff', upload(submitted(scope, { ...details(day), ...filters })));
    const review = await response('GET', `${reviews}/${reviewId}`, reviewer);
    assert.equal(review.audience, 'Khoa A · K24, K25');
    assert.ok((await response('GET', reviews, reviewer)).some(({ id_yeu_cau_duyet }) => id_yeu_cau_duyet === reviewId));
    assert.ok((await response('GET', 'notifications', reviewer)).items.some((item) => item.reviewId === reviewId));
    assert.ok(!(await response('GET', 'notifications', otherReviewer)).items.some((item) => item.reviewId === reviewId));
    await response('GET', `${reviews}/${reviewId}`, otherReviewer, undefined, 404);
    await decide(reviewId, otherReviewer, 'approved', undefined, 404);
    await decide(reviewId, reviewer, 'approved');
    assert.equal((await editor(id)).status, 'published');
    for (const [student, allowed] of [
      ['studentA', true], ['studentA25', true], ['studentAWithoutCohort', false], ['studentB24', false],
    ]) {
      assert.equal(await belongs(student, id), allowed);
      await response('POST', `activities/${id}/register`, student, {}, allowed ? 201 : 404);
    }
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
    ['faculty', 'A', 'facultyA', 'deputyA', 'facultyB', submitted('khoa', details(15))],
    ['department', 'CTSV', 'officer', 'ctsvDeputy', 'facultyB', submitted('toan_truong', details(16))],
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

test('external draft linked only to an organization cannot bypass approval', async () => {
  const external = await db.don_vi_ben_ngoai.create({ data: { ten_don_vi: 'Đơn vị kiểm thử bên ngoài' } });
  const activity = await db.hoat_dong.create({ data: {
    ten_hoat_dong: 'Hoạt động bên ngoài', id_nguoi_tao: staffId, id_don_vi: external.id_don_vi,
  } });
  assert.equal((await editor(activity.id_hoat_dong)).canPublish, false);
  await publish(activity.id_hoat_dong, { ...details(3), name: activity.ten_hoat_dong }, 409);
  await response('PATCH', `activities/${activity.id_hoat_dong}/published-details`, 'staff', { name: 'Sửa sau công bố' }, 404);
  await response('POST', `activities/${activity.id_hoat_dong}/finalize`, 'staff', {}, 409);
  assert.equal(await db.yeu_cau_duyet_hoat_dong.count({ where: { id_hoat_dong: activity.id_hoat_dong } }), 0);
});

test('external intake and concurrent submission create one activity; resubmission keeps the rejected snapshot', async () => {
  const submissionId = randomUUID();
  const form = new FormData();
  form.set('submissionId', submissionId);
  form.set('organizationName', 'Đơn vị ngoài trường kiểm thử');
  form.set('activityName', 'Hoạt động bên ngoài kiểm thử');
  form.set('confirmation', 'on');
  form.set('plan', new Blob(['%PDF-1.4\nplan'], { type: 'application/pdf' }), 'ke-hoach.pdf');
  assert.deepEqual(await response('POST', 'proposals/public', null, form), { received: true });
  const proposal = await db.de_xuat_hoat_dong.findUniqueOrThrow({ where: { ma_gui: submissionId }, include: { hoat_dong: true } });
  assert.equal(proposal.hoat_dong, null);
  const inbox = await response('GET', 'proposals', 'staff');
  assert.ok(inbox.some((item) => item.id_de_xuat === proposal.id_de_xuat && item.trang_thai === 'pending'));
  await response('GET', `proposals/${proposal.id_de_xuat}`, 'staff');
  assert.equal(await db.hoat_dong.count({ where: { id_de_xuat: proposal.id_de_xuat } }), 0);
  const payload = submitted('toan_truong', details(18));
  const results = await Promise.all([1, 2].map(() => call('POST', activities, 'staff', {
    ...payload, proposalId: proposal.id_de_xuat, submissionId: randomUUID(),
  })));
  assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
  const created = await results.find((result) => result.status === 201).json();
  assert.equal(created.status, 'pending_approve');
  await decide(created.reviewId, 'officer', 'rejected', 'Bổ sung thông tin');
  const rejected = await db.yeu_cau_duyet_hoat_dong.findUniqueOrThrow({ where: { id_yeu_cau_duyet: created.reviewId } });
  const draft = await editor(created.id);
  const resubmitted = await response('PATCH', `activities/${created.id}`, 'staff', {
    name: draft.name, description: 'Hồ sơ đã bổ sung', revision: draft.revision, submitReview: true, submissionId: randomUUID(),
  });
  assert.equal(resubmitted.id, created.id);
  assert.equal(await db.hoat_dong.count({ where: { id_de_xuat: proposal.id_de_xuat } }), 1);
  const latest = await db.yeu_cau_duyet_hoat_dong.findUniqueOrThrow({ where: { id_yeu_cau_duyet: resubmitted.reviewId } });
  assert.equal(latest.lan_gui, rejected.lan_gui + 1);
  assert.deepEqual(await db.yeu_cau_duyet_hoat_dong.findUniqueOrThrow({ where: { id_yeu_cau_duyet: created.reviewId } }), rejected);
  await decide(resubmitted.reviewId, 'officer', 'approved');
  assert.equal((await editor(created.id)).status, 'published');
});
