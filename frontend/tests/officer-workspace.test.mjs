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
  b: { role: 'can_bo_chuc_nang', type: 'truong_phong', departmentId: 'CTSV' },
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
  const readNotifications = new Set();
  let taskCompleted = false;
  const backend = createServer((req, res) => {
    const accountKey = req.headers.cookie?.match(/cm_sid=(.)/)?.[1];
    const account = accounts[accountKey];
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname.replace('/api/v1/', '');
    requests.push({ account, path, method: req.method });
    res.setHeader('Content-Type', 'application/json');
    let payload;
    const user = { id: 1, name: 'Tài khoản thử', departmentId: null, facultyId: null, ...account };
    if (path === 'auth/session' && account) payload = user;
    else if (path === 'notifications') {
      const items = [
      ...([accounts.a, accounts.d, accounts.e].includes(account) ? [{ id: 1, activityId: 1, reviewId: null, type: 'NOTI-03', title: 'Bạn được phân công nhiệm vụ', content: 'Ngày xanh', createdAt: review.thoi_gian_gui }]
        : account === accounts.c ? [{ id: 2, activityId: 1, reviewId: 2, title: 'Có yêu cầu xét duyệt hoạt động', content: review.name, createdAt: review.thoi_gian_gui }] : []),
      { id: 3, activityId: null, reviewId: null, title: 'Thông báo chung', content: 'Nội dung chung', createdAt: review.thoi_gian_gui },
      ].map((item) => ({ ...item, read: readNotifications.has(`${accountKey}:${item.id}`) }));
      payload = { items, unread: items.filter((item) => !item.read).length };
    }
    else if (req.method === 'POST' && /^notifications\/[1-3]\/read$/.test(path) && account) {
      readNotifications.add(`${accountKey}:${path.split('/')[1]}`);
      payload = { success: true };
    }
    else if (path === 'activities/1/tasks/2/complete' && req.method === 'POST' && account === accounts.a &&
      req.headers['content-type']?.startsWith('multipart/form-data;')) {
      const chunks = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        if (!body.includes('name="evidence"; filename="minh-chung.pdf"') || !body.includes('%PDF-1.4\nproof')) {
          res.statusCode = 400;
          res.end(JSON.stringify({ message: 'Thiếu tệp minh chứng.' }));
          return;
        }
        taskCompleted = true;
        res.end(JSON.stringify({ id: 2, status: 'completed' }));
      });
      return;
    }
    else if (path === 'activities/1/tasks/2/evidence' && taskCompleted && account === accounts.a) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="minh-chung-2.pdf"');
      res.end('%PDF-1.4\nproof');
      return;
    }
    else if (path === 'system/officer/activities' && account === accounts.a && url.searchParams.get('activity') === '1') payload = { items: [{
      id: 1, name: 'Ngày xanh', status: 'progress', capacity: null,
      startAt: '2026-12-04T18:00:00.000Z', endAt: '2026-12-06T01:00:00.000Z',
      assignments: [{ id: 2, name: 'Hậu cần', description: 'Chuẩn bị bàn ghế', assignee: 'Cán bộ thử', type: 'member', status: taskCompleted ? 'completed' : 'assigned', mine: true }],
    }] };
    else if (path === 'system/officer/activities' && account) payload = { items: [{
      id: 12, name: 'Hoạt động công khai', status: 'progress', location: 'Hội trường',
      description: 'Nội dung hoạt động mẫu', points: 5, capacity: 20, registrations: 8,
      ...(url.searchParams.get('activity') === '12' && { assignments: [{
        id: 3, name: 'Điều hành', assignee: 'Cán bộ khác', type: 'leader', status: 'assigned',
      }, {
        id: 4, name: 'Chuẩn bị', assignee: 'Thành viên khác', type: 'member', status: 'completed',
      }] }),
    }] };
    else if (path === 'system/workspace' && account) payload = {
      user, serverTime: new Date().toISOString(), accounts: [], notifications: [], evidence: [],
      activities: account === accounts.d ? [{
        id: 21, ownerId: user.id, name: 'Hoạt động đang chờ duyệt', status: 'draft', reviewStatus: 'pending',
        startAt: new Date(Date.now() + 86400000).toISOString(), sessions: [], tasks: [],
        assignments: [{ id: 12, name: 'Nhiệm vụ bản nháp', assignee: 'Cán bộ khác', type: 'member', status: 'assigned' }],
      }] : [],
    };
    else if (path === 'system/my-assignments' && account) payload = [{
      id: 1, name: 'Ngày xanh', status: 'progress',
      tasks: [{ id: 1, name: 'Điều phối', type: 'leader', status: 'completed' },
        { id: 2, name: 'Hậu cần', type: 'member', status: taskCompleted && account === accounts.a ? 'completed' : 'assigned' }],
    }];
    else if (path === 'activities/reviews' && account === accounts.b) payload = [
      review, { ...review, id_hoat_dong: 2, id_yeu_cau_duyet: 3, name: 'Hồ sơ đang chờ', trang_thai: 'pending' },
    ];
    else if (path === 'activities/reviews' && account === accounts.c) payload = [review];
    else if (path === 'activities/reviews/3' && account === accounts.b) payload = {
      ...review, id_hoat_dong: 2, id_yeu_cau_duyet: 3, name: 'Hồ sơ đang chờ', trang_thai: 'pending',
    };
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
  await expect(page.getByRole('link', { name: 'Danh sách hoạt động', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('region', { name: 'Danh sách thẻ hoạt động' })).toBeVisible();
  await expect(page.getByText('12', { exact: true })).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Tìm kiếm' });
  await expect(page.getByRole('button', { name: 'Tìm kiếm', exact: true })).toHaveCount(0);
  await search.fill('Không tồn tại');
  await expect(page.getByText('Không tìm thấy hoạt động.')).toBeVisible();
  await search.fill('công khai');
  await page.getByRole('link', { name: 'Xem chi tiết', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Quay lại danh sách hoạt động' })).toBeVisible();
  await expect(page.getByText('Hội trường', { exact: true })).toBeVisible();
  await expect(page.getByText('Nội dung hoạt động mẫu', { exact: true })).toBeVisible();
  const table = page.getByRole('region', { name: 'Danh sách phân công' });
  await expect(table.getByRole('columnheader')).toHaveText(['Loại nhiệm vụ', 'Tên nhiệm vụ', 'Người phụ trách', 'Trạng thái']);
  await expect(table.getByRole('row', { name: /Điều hành/ }).getByRole('cell')).toHaveText(['Trưởng BTC', 'Điều hành', 'Cán bộ khác', 'Chưa hoàn thành'], { useInnerText: true });
  await expect(table.getByRole('row', { name: /Chuẩn bị/ }).getByRole('cell')).toHaveText(['Thành viên', 'Chuẩn bị', 'Thành viên khác', 'Hoàn thành'], { useInnerText: true });
  const overview = page.locator('.activity-general');
  assert.ok((await table.boundingBox()).x > (await overview.boundingBox()).x);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok((await table.boundingBox()).y >= (await overview.boundingBox()).y + (await overview.boundingBox()).height);
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(table.getByRole('checkbox')).toHaveCount(0);
  assert.ok(await page.getByRole('link', { name: 'Quay lại danh sách hoạt động' }).evaluate((link) =>
    Boolean(link.compareDocumentPosition(document.querySelector('main h1')) & Node.DOCUMENT_POSITION_FOLLOWING)));
  await page.getByRole('link', { name: 'Quay lại danh sách hoạt động' }).click();
  await expect(search).toHaveValue('công khai');
  await page.getByRole('link', { name: 'Nhiệm vụ', exact: true }).click();
  await expect(page.locator('.task-card > .activity-card-top > h2')).toHaveText(['Hậu cần', 'Điều phối']);
  await page.getByRole('button', { name: /^Thông báo:/ }).filter({ visible: true }).click();
  const bell = page.getByRole('region', { name: 'Thông báo', exact: true });
  await expect(bell.getByText('Thông báo chung')).toBeVisible();
  await expect(bell.getByRole('link', { name: /Thông báo chung/ })).toHaveCount(0);
  await expect(bell.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' })).toHaveCount(0);
  await expect(bell.getByText('Thông báo chung')).toHaveCSS('color', 'rgb(17, 90, 152)');
  await bell.getByRole('button', { name: /Thông báo chung/ }).click();
  await expect(bell.getByText('Thông báo chung')).toHaveCSS('color', 'rgb(24, 43, 61)');
  await expect(page.getByRole('button', { name: 'Thông báo: 1 chưa đọc' }).filter({ visible: true })).toBeVisible();
  await bell.getByRole('link', { name: /Bạn được phân công nhiệm vụ/ }).click();
  await expect(page).toHaveURL(/taskActivity=1$/);
  await expect(page.getByRole('button', { name: 'Thông báo: 0 chưa đọc' }).filter({ visible: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Thông báo: 0 chưa đọc' }).filter({ visible: true })).toBeVisible();
  await expect(page.locator('.task-card > .activity-card-top > h2')).toHaveText(['Hậu cần', 'Điều phối']);
  await page.getByRole('link', { name: 'Xem tất cả nhiệm vụ' }).click();
  await expect(page).toHaveURL(/section=tasks$/);
  const taskSearch = page.getByRole('searchbox', { name: 'Tìm kiếm' });
  const taskType = page.getByRole('combobox', { name: 'Loại nhiệm vụ' });
  await taskType.selectOption('leader');
  await expect(page.locator('.task-card > .activity-card-top > h2')).toHaveText(['Điều phối']);
  await taskSearch.fill('Hậu cần');
  await expect(page.getByText('Không tìm thấy nhiệm vụ phù hợp.')).toBeVisible();
  await taskType.selectOption('member');
  await expect(page.locator('.task-card > .activity-card-top > h2')).toHaveText(['Hậu cần']);
  await taskSearch.fill('Ngày xanh');
  await taskType.selectOption('');
  await expect(page.locator('.task-card > .activity-card-top > h2')).toHaveText(['Hậu cần', 'Điều phối']);
  await expect(page.getByRole('link', { name: 'Lịch sử hoạt động' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Ngày xanh', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Chi tiết hoạt động', exact: true })).toBeVisible();
  const taskTypeTrigger = page.getByRole('button', { name: 'Thành viên: Hậu cần' });
  await expect(taskTypeTrigger).toHaveCSS('text-decoration-line', 'underline');
  await taskTypeTrigger.click();
  const taskDialog = page.getByRole('dialog', { name: 'Hậu cần' });
  await expect(taskDialog.getByText('Ngày xanh [05/12/2026 - 06/12/2026]', { exact: true })).toBeVisible();
  await expect(taskDialog.getByText('Chuẩn bị bàn ghế')).toBeVisible();
  await expect(taskDialog.getByRole('button', { name: 'Đóng' })).toBeVisible();
  const confirmTask = taskDialog.getByRole('button', { name: 'Xác nhận', exact: true });
  await expect(confirmTask).toBeDisabled();
  const evidenceInput = taskDialog.getByLabel('Chọn tệp minh chứng hoàn thành', { exact: true });
  const fileName = taskDialog.getByRole('textbox', { name: 'Tên tệp minh chứng hoàn thành' });
  const uploadEvidence = taskDialog.getByRole('button', { name: 'Tải lên tệp minh chứng hoàn thành' });
  const previewEvidence = taskDialog.getByRole('link', { name: 'Xem tệp minh chứng hoàn thành' });
  await expect(uploadEvidence).toBeEnabled();
  await expect(evidenceInput).toHaveAttribute('accept', /\.docx.*\.xlsx.*\.pptx.*\.png/);
  const [fileChooser] = await Promise.all([page.waitForEvent('filechooser'), uploadEvidence.click()]);
  await fileChooser.setFiles({
    name: 'minh-chung.pdf', mimeType: 'application/pdf',
    buffer: Buffer.concat([Buffer.from('%PDF-1.4\nproof'), Buffer.alloc(6 * 1024 * 1024)]),
  });
  await expect(fileName).toHaveValue('minh-chung.pdf');
  await expect(previewEvidence).toHaveAttribute('href', /^blob:/);
  await expect(confirmTask).toBeEnabled();
  assert.equal(taskCompleted, false);
  await confirmTask.click();
  await expect(page.getByText('Đã đánh dấu nhiệm vụ hoàn thành.', { exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Hoàn thành', exact: true })).toBeVisible();
  await page.reload();
  await taskTypeTrigger.click();
  await expect(fileName).toHaveValue('minh-chung-2.pdf');
  await expect(previewEvidence).toBeVisible();
  await expect(uploadEvidence).toBeDisabled();
  await expect(confirmTask).toBeVisible();
  await expect(confirmTask).toBeDisabled();
  await taskDialog.getByRole('button', { name: 'Đóng' }).click();
  await page.getByRole('link', { name: 'Quay lại danh sách nhiệm vụ' }).click();
  await page.getByRole('link', { name: 'Xét duyệt', exact: true }).click();
  await expect(page).toHaveURL(/tab=publication$/);
  const noAuthority = page.getByText('Tài khoản của bạn không có thẩm quyền.', { exact: true });
  await expect(noAuthority).toBeVisible();
  for (const [label, tab] of [['Duyệt hoàn thành', 'completion'], ['Lịch sử xét duyệt', 'history']]) {
    await page.getByRole('link', { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`tab=${tab}$`));
    await expect(noAuthority).toBeVisible();
  }
  assert.equal(requests.some(({ path }) => path === 'activities/reviews'), false);

  await signIn('b');
  await page.goto(root + workspace + '&section=reviews&tab=publication');
  await expect(page.getByRole('heading', { name: 'Hồ sơ đang chờ' })).toBeVisible();
  await page.getByRole('link', { name: /Hồ sơ đang chờ/ }).click();
  const reviewBack = page.getByRole('link', { name: 'Quay lại danh sách hoạt động' });
  await expect(reviewBack).toBeVisible();
  assert.ok(await reviewBack.evaluate((link) =>
    Boolean(link.compareDocumentPosition(document.querySelector('main nav')) & Node.DOCUMENT_POSITION_FOLLOWING)));
  await reviewBack.click();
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
  await page.goto(root + workspace);
  await page.getByRole('button', { name: /^Thông báo:/ }).filter({ visible: true }).click();
  await page.getByRole('link', { name: /Có yêu cầu xét duyệt hoạt động/ }).click();
  await expect(page).toHaveURL(/review=2$/);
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
    if (key !== 'f') {
      await page.getByRole('button', { name: /^Thông báo:/ }).filter({ visible: true }).click();
      await page.getByRole('link', { name: /Bạn được phân công nhiệm vụ/ }).click();
      await expect(page).toHaveURL(/view=tasks&taskActivity=1$/);
      await expect(page.locator('.task-card > .activity-card-top > h2')).toHaveText(['Hậu cần', 'Điều phối']);
    }
    if (key === 'd') {
      await page.goto(root + '/system?view=activities&activity=21');
      await page.getByRole('button', { name: 'Thành viên: Nhiệm vụ bản nháp' }).click();
      const draftTask = page.getByRole('dialog', { name: 'Nhiệm vụ bản nháp' });
      await expect(draftTask.getByRole('button', { name: 'Xác nhận', exact: true })).toHaveCount(0);
      await draftTask.getByRole('button', { name: 'Đóng' }).click();
      await page.getByRole('button', { name: 'Điểm danh', exact: true }).click();
      for (const type of ['Check-in', 'Check-out']) {
        await expect(page.getByRole('group', { name: type, exact: true })).toBeVisible();
      }
      await expect(page.getByRole('button', { name: 'Lưu', exact: true })).toHaveCount(1);
      await expect(page.getByRole('button', { name: 'Lưu', exact: true })).toBeEnabled();
      await expect(page.getByRole('heading', { name: 'Mã QR điểm danh' })).toHaveCount(0);
    }
  }
  for (const key of ['a', 'd', 'e']) {
    await signIn(key);
    await page.goto(root + '/system?view=profile');
    await expect(page.getByRole('heading', { name: 'Hồ sơ cá nhân', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Quay lại', exact: true })).toHaveCount(0);
  }
  assert.ok(requests.every(({ method, path }) => method === 'GET' || /^notifications\/[1-3]\/read$/.test(path) || path === 'activities/1/tasks/2/complete'));
});
