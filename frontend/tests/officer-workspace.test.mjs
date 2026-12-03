// Run after npm run build with node --test tests/officer-workspace.test.mjs.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const accounts = {
  a: { role: 'can_bo_khoa', type: null, facultyId: 'CNS' },
  b: { role: 'can_bo_chuc_nang', type: 'pho_phong', departmentId: 'CTSV' },
  c: { role: 'can_bo_chuc_nang', type: 'truong_phong', departmentId: 'PTC' },
  d: { role: 'staff' },
  e: { role: 'sinh_vien', type: 'student' },
  f: { role: 'admin' },
};
const workspace = '/system?view=officer';
const review = {
  id_yeu_cau_duyet: 2, id_hoat_dong: 1, lan_gui: 1, trang_thai: 'approved',
  name: 'Hồ sơ công bố đã xử lý', thoi_gian_gui: '2026-12-01T01:00:00Z',
  thoi_gian_xu_ly: '2026-12-02T01:00:00Z', activityStatus: 'draft',
  detail: { thoi_gian_bat_dau: '2026-12-05T01:00:00Z', thoi_gian_ket_thuc: '2026-12-05T02:00:00Z', dia_diem: 'Hội trường' },
};

test('officer tabs, permissions and notification deep links use only the required reads', { timeout: 60000 }, async (t) => {
  const requests = [];
  const backend = createServer((req, res) => {
    const account = accounts[req.headers.cookie?.match(/cm_sid=(.)/)?.[1]];
    const path = new URL(req.url, 'http://localhost').pathname.replace('/api/v1/', '');
    requests.push({ account, path, method: req.method });
    res.setHeader('Content-Type', 'application/json');
    let payload;
    const user = { id: 1, name: 'Tài khoản thử', departmentId: null, facultyId: null, ...account };
    if (path === 'auth/session' && account) payload = user;
    else if (path === 'notifications') payload = [];
    else if (path === 'system/workspace' && account) payload = {
      user, serverTime: new Date().toISOString(), activities: [], accounts: [], notifications: [], evidence: [],
    };
    else if (path === 'system/officer/assignments' && account) payload = [{
      id: 1, name: 'Ngày xanh', status: 'progress',
      tasks: [{ id: 1, name: 'Điều phối', type: 'leader', status: 'assigned' },
        { id: 2, name: 'Hậu cần', type: 'member', status: 'assigned' }],
    }];
    else if (path === 'activities/reviews' && account === accounts.b) payload = [
      review, { ...review, id_hoat_dong: 2, id_yeu_cau_duyet: 3, name: 'Hồ sơ đang chờ', trang_thai: 'pending' },
    ];
    else if (path === 'activities/reviews' && account === accounts.c) payload = [review];
    else if (path === 'activities/reviews/2' && account === accounts.c) payload = review;
    else { res.statusCode = 404; payload = {}; }
    res.end(JSON.stringify(payload));
  });
  const backendPort = await listen(backend);
  t.after(() => backend.close());
  const portProbe = createServer();
  const port = await listen(portProbe);
  await new Promise((resolve) => portProbe.close(resolve));
  const next = fileURLToPath(import.meta.resolve('next/dist/bin/next'));
  const server = spawn(process.execPath, [next, 'start', '-H', '127.0.0.1', '-p', String(port)], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    env: { ...process.env, BACKEND_URL: `http://127.0.0.1:${backendPort}` },
    stdio: 'ignore',
  });
  t.after(() => server.kill());
  const root = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await fetch(root).then(() => true).catch(() => false)) break;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  async function signIn(key) {
    await page.context().addCookies([{ name: 'cm_sid', value: key.repeat(64), url: root }]);
  }

  await signIn('a');
  await page.goto(root + workspace);
  await expect(page.getByRole('heading', { name: 'Hoạt động', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Điều phối' })).toBeVisible();
  await page.getByRole('link', { name: 'Lịch sử hoạt động' }).click();
  await expect(page).toHaveURL(/tab=activity-history$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ngày xanh' })).toHaveCount(1);
  await expect(page.getByText('Hậu cần · Thành viên BTC · Được giao')).toBeVisible();
  await page.getByRole('link', { name: 'Xét duyệt', exact: true }).click();
  await expect(page.getByText('Tài khoản của bạn không có thẩm quyền xét duyệt công bố.')).toBeVisible();
  await page.getByRole('link', { name: 'Lịch sử xét duyệt' }).click();
  await expect(page.getByText('Tài khoản của bạn không có quyền xem lịch sử xét duyệt.')).toBeVisible();
  assert.equal(requests.some(({ path }) => path === 'activities/reviews'), false);

  await signIn('b');
  await page.goto(root + workspace + '&section=reviews&tab=publication');
  await expect(page.getByRole('heading', { name: 'Hồ sơ đang chờ' })).toBeVisible();
  await page.getByRole('link', { name: 'Nhiệm vụ', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Điều phối' })).toBeVisible();
  const beforeCompletion = requests.length;
  await page.goto(root + workspace + '&section=reviews&tab=completion');
  await expect(page.getByText('Chức năng duyệt hoàn thành hoạt động hiện đang tạm dừng và chưa hỗ trợ xử lý hồ sơ.')).toBeVisible();
  assert.ok(requests.slice(beforeCompletion).every(({ path }) => ['auth/session', 'notifications'].includes(path)));
  await page.getByRole('link', { name: 'Lịch sử xét duyệt' }).click();
  await expect(page.getByRole('heading', { name: /Hồ sơ công bố đã xử lý/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hồ sơ đang chờ' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /Hoàn thành|Ngày xanh/ })).toHaveCount(0);

  await signIn('c');
  await page.goto(root + '/system?review=2');
  await expect(page.getByRole('heading', { name: review.name })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Từ chối', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Quay lại danh sách hoạt động' }).click();
  await expect(page.getByRole('heading', { name: /Hồ sơ công bố đã xử lý/ })).toBeVisible();
  assert.equal(requests.some(({ path }) => path === 'system/workspace'), false);
  for (const [key, heading] of [['d', 'Hoạt động'], ['e', 'Hoạt động'], ['f', 'Danh mục']]) {
    await signIn(key);
    await page.goto(root + '/system');
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Các mục hoạt động của cán bộ', exact: true })).toHaveCount(0);
  }
  assert.ok(requests.every(({ method }) => method === 'GET'));
});
