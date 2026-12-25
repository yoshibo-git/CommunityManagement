// Run after npm run build with node --test tests/officer-workspace.test.mjs.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { join } from 'node:path';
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

test('officer tabs, permissions and notification deep links use only the required reads', { timeout: 90000 }, async (t) => {
  const requests = [];
  const readNotifications = new Set();
  let taskSubmitted = false;
  let showOfficerOverview = false;
  let expandedActivityList = false;
  let showReviewStates = false;
  let showUpcomingActivity = false;
  const showExamples = Boolean(process.env.CM_REMAINING_SCREENSHOTS);
  let discoveryExamples = false;
  const proposal = {
    id_de_xuat: 85, ten_hoat_dong: 'Lao động công ích', trang_thai: 'pending', hoat_dong: null,
    don_vi_ben_ngoai: { ten_don_vi: 'Trung tâm hỗ trợ cộng đồng Đà Nẵng', loai_don_vi: 'Tổ chức xã hội' },
  };
  const publicActivity = { id: 61, name: 'Ngày hội tình nguyện UTE', status: 'completed', scopeLabel: 'Toàn trường', location: 'Hội trường A', startAt: '2026-12-01T01:00:00Z' };
  const participantActivity = {
    ...publicActivity, registrationStatus: 'completed', awardedPoints: 2, points: 2, capacity: 40, registrations: 20,
    description: 'Hoạt động tình nguyện dành cho sinh viên.', endAt: '2026-12-01T03:00:00Z', tasks: [],
    sessions: [{ id: 62, type: 'check_in', status: 'closed', startAt: '2026-12-01T01:00:00Z', endAt: '2026-12-01T01:30:00Z', attended: true }],
  };
  const discoverableActivity = {
    ...publicActivity, id: 63, name: 'Kết nối cộng đồng', status: 'published', points: 3, capacity: 25, registrations: 5, tasks: [], sessions: [],
    startAt: new Date(Date.now() + 7 * 86400000).toISOString(), endAt: new Date(Date.now() + 7 * 86400000 + 7200000).toISOString(),
  };
  const openSession = {
    startAt: new Date(Date.now() - 60000).toISOString(),
    endAt: new Date(Date.now() + 3600000).toISOString(),
    status: 'open', attended: false,
  };
  const attendanceActivity = {
    ...discoverableActivity, id: 110, name: 'Ngày hội sinh viên UTE', status: 'progress',
    startAt: openSession.startAt, endAt: openSession.endAt, registrationStatus: 'registered',
    sessions: [{ ...openSession, id: 111, type: 'check_in', radius: 100 }, { ...openSession, id: 112, type: 'check_out', radius: 150 }],
  };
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
    else if (path === 'posts/public') payload = { items: showExamples ? [{
      id: 1, title: 'Thông tin hoạt động cộng đồng', html: '<p>Sinh viên có thể theo dõi hoạt động tại cổng thông tin UTE.</p>',
      author: 'CM UTE', publishedAt: '2026-12-01T01:00:00Z', editedAt: null,
    }] : [], nextCursor: null };
    else if (path === 'activities/scope-options' && (account === accounts.d || account === accounts.f)) payload = { faculties: [], cohorts: [] };
    else if (path === 'proposals' && account === accounts.d) payload = [
      proposal, { ...proposal, id_de_xuat: 84, ten_hoat_dong: 'Ngày xanh', trang_thai: 'approved', hoat_dong: { id_hoat_dong: 21 } },
    ];
    else if (path === 'proposals/85' && account === accounts.d) payload = {
      ...proposal, ben_lien_he: 'Nguyễn An', email_lien_he: 'lienhe.congdong@example.test', so_dien_thoai: null,
      mo_ta: null, dia_diem: null, planName: 'ke-hoach.pdf', planUrl: '/api/backend/proposals/85/plan',
    };
    else if (path === 'users/departments/options' && account === accounts.f) payload = [];
    else if (path === 'activities' && req.method === 'GET') payload = { items: showExamples ? [publicActivity] : [] };
    else if (path === 'proposals/public' && req.method === 'POST' && !account) {
      const chunks = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        const received = body.includes('name="plan"; filename="ke-hoach.pdf"') &&
          body.includes('name="submissionId"') && !body.includes('name="scope"');
        res.statusCode = received ? 201 : 400;
        res.end(JSON.stringify({ received }));
      });
      return;
    }
    else if (path === 'notifications') {
      const items = [
      ...([accounts.a, accounts.d, accounts.e].includes(account) ? [{ id: 1, activityId: 1, reviewId: 2, type: 'NOTI-03', title: 'Bạn được phân công nhiệm vụ', content: 'Ngày xanh', createdAt: review.thoi_gian_gui }]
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
        taskSubmitted = true;
        res.end(JSON.stringify({ id: 2, status: 'pending_review' }));
      });
      return;
    }
    else if (path === 'activities/1/tasks/2/evidence' && taskSubmitted && account === accounts.a) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="minh-chung-2.pdf"');
      res.end('%PDF-1.4\nproof');
      return;
    }
    else if (path === 'activities/12/attendance-review' && account === accounts.b && req.method === 'GET') payload = {
      items: [{ username: 'SV01', name: 'Sinh viên thử', faculty: null, checkIn: true, checkOut: false }],
    };
    else if (path === 'system/officer/activities' && account === accounts.a && url.searchParams.get('activity') === '1') payload = { items: [{
      id: 1, name: 'Ngày xanh', status: 'progress', capacity: null,
      startAt: '2026-12-04T18:00:00.000Z', endAt: '2026-12-06T01:00:00.000Z',
      assignments: [{ id: 2, name: 'Hậu cần', description: 'Chuẩn bị bàn ghế', assignee: 'Cán bộ thử', type: 'member', status: taskSubmitted ? 'pending_review' : 'assigned', mine: true }],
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
      user, serverTime: new Date().toISOString(), accounts: [], notifications: [],
      evidence: showExamples && account === accounts.e ? [{ id: 72, name: 'Hỗ trợ ngày hội sinh viên', organization: 'Đoàn trường', date: '2026-12-02', status: 'pending', reason: null, points: 0 }] : [],
      activities: account === accounts.d ? [{
        id: 21, ownerId: user.id, name: 'Hoạt động đang chờ duyệt', status: 'draft', reviewStatus: 'pending',
        startAt: new Date(Date.now() + 86400000).toISOString(), sessions: [], tasks: [],
        assignments: [{ id: 12, name: 'Nhiệm vụ bản nháp', assignee: 'Cán bộ khác', type: 'member', status: 'assigned' }],
      }, ...(showReviewStates ? [
        { ...discoverableActivity, ownerId: user.id, reviewStatus: 'approved', location: 'Trường Đại học Sư phạm Kỹ thuật – Đại học Đà Nẵng, 48 Cao Thắng, Đà Nẵng' },
        { ...discoverableActivity, id: 65, name: 'Ngày xanh khuôn viên', ownerId: user.id, status: 'draft', reviewStatus: 'rejected', startAt: new Date(Date.now() - 86400000).toISOString() },
      ] : []), ...(showUpcomingActivity ? [{ ...discoverableActivity, ownerId: user.id }] : []), ...(expandedActivityList ? Array.from({ length: 11 }, (_, index) => ({
        id: 30 + index, ownerId: user.id, name: `Hoạt động kiểm thử ${index + 1}`, status: 'draft',
        reviewStatus: 'pending', startAt: new Date(Date.now() + 86400000).toISOString(),
        location: 'Hội trường', capacity: 40, registrations: 15, points: 2, sessions: [], tasks: [],
      })) : [])] : discoveryExamples && account === accounts.e ? [
        discoverableActivity,
        ...['Chủ nhật xanh tại bán đảo Sơn Trà', 'Tiếp sức mùa thi', 'Ngày hội hiến máu tình nguyện',
          'Góc học tập cho em', 'Đồng hành cùng tân sinh viên', 'Đổi sách lấy cây',
          'Lớp học công nghệ dành cho học sinh có hoàn cảnh khó khăn tại Đà Nẵng',
          'Giờ Trái Đất', 'Tủ sách cộng đồng', 'Mùa hè xanh'].map((name, i) => ({
          ...discoverableActivity, name, id: 100 + i, points: i + 1, registrations: 3 + i,
          registrationStatus: i < 2 ? 'registered' : null,
          status: i === 1 ? 'progress' : 'published',
          location: ['Sơn Trà', 'Cổng trường UTE', 'Hội trường B'][i % 3],
          startAt: new Date(Date.now() + (8 + i) * 86400000).toISOString(),
          endAt: new Date(Date.now() + (8 + i) * 86400000 + 7200000).toISOString(),
        })),
        attendanceActivity,
      ] : showExamples && account === accounts.e ? [participantActivity, discoverableActivity] : account === accounts.f ? [participantActivity] : [],
    };
    else if (path === 'users' && account === accounts.f) payload = {
      items: [{ id_nguoi_dung: 12, ten_dang_nhap: 'sv-fixture', ho_ten: 'Sinh viên kiểm thử', email: 'student@example.test', trang_thai: 'active', khoa: null, phong_ban: null, vai_tro: { ten_vai_tro: 'sinh_vien' } }],
      total: 1, page: 1, pageSize: 10,
    };
    else if (path === 'users/departments' && account === accounts.f) payload = [{
      kind: 'faculty', code: 'KT', name: 'Khoa kiểm thử', heads: [], deputies: [], headId: null, deputyId: null, candidates: [],
    }];
    else if (path === 'system/officer/statistics' && account) payload = account.departmentId === 'CTSV'
      ? { total: 25, completed: 15, groups: [{ label: 'Khoa CNS', count: 7 }, { label: 'Toàn trường', count: 10 }, { label: 'Khác', count: 3 }] }
      : { school: 20, unit: 7, completed: 6 };
    else if (path === 'system/my-assignments' && account) payload = [{
      id: 1, name: 'Ngày xanh', status: 'progress',
      tasks: [{ id: 1, name: 'Điều phối', type: 'leader', status: 'completed' },
        { id: 2, name: 'Hậu cần', type: 'member', status: taskSubmitted && account === accounts.a ? 'pending_review' : 'assigned' }],
    }];
    else if (path === 'activities/reviews' && account === accounts.b) payload = [
      review, { ...review, id_hoat_dong: 2, id_yeu_cau_duyet: 3, name: 'Hồ sơ đang chờ', trang_thai: 'pending' },
      ...(showOfficerOverview ? [{ ...review, id_hoat_dong: 10, id_yeu_cau_duyet: 9, trang_thai: 'rejected' }] : []),
      ...(showOfficerOverview ? Array.from({ length: 7 }, (_, index) => ({
        ...review, id_hoat_dong: 10 + index, id_yeu_cau_duyet: 20 + index, name: 'Lịch thử ' + index,
        startAt: '2026-12-05T01:00:00Z', approvedActivity: { status: index ? 'completed' : 'progress', location: 'Sân trường' },
      })) : []),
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



  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(root);
    await expect(page.getByRole('img', { name: 'Cổng Trường Đại học Sư phạm Kỹ thuật' })).toBeVisible();
    await expect(page.getByRole('contentinfo')).toHaveAttribute('id', 'lien-he');
  await expect(page.getByRole('region', { name: 'Hoạt động nổi bật' })
    .getByText('Danh sách hoạt động nổi bật chưa khả dụng.')).toBeVisible();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await page.goto(root + '/proposals');
  await page.getByLabel('Tên đơn vị').fill('Đơn vị kiểm thử');
  const theme = page.getByRole('button', { name: /^Giao diện:/ });
  async function selectTheme(label) {
    await theme.click();
    await page.getByRole('menuitemradio', { name: label }).click();
  }
  await selectTheme('Tối');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByLabel('Tên đơn vị')).toHaveValue('Đơn vị kiểm thử');
  await page.reload();
  await expect(theme).toHaveAccessibleName('Giao diện: Tối');
  await theme.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitemradio', { name: 'Tối' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(theme).toBeFocused();
  await selectTheme('Dịu mắt');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'eye-care');
  await selectTheme('Sáng');
  await page.getByLabel('Tên đơn vị').fill('Đơn vị kiểm thử');
  await page.getByLabel('Tên hoạt động').fill('Đề xuất kiểm thử');
  await page.getByLabel('Tôi xác nhận').check();
  await page.getByLabel('Tệp kế hoạch hoạt động').setInputFiles({
    name: 'ke-hoach.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(3 * 1024 * 1024)]),
  });
  await page.getByRole('button', { name: 'Gửi đề xuất', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Đã tiếp nhận đề xuất' })).toBeVisible();

  await signIn('a');
  await page.goto(root + workspace);
  await expect(page.getByRole('heading', { name: 'Danh sách hoạt động', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Danh sách hoạt động', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('region', { name: 'Danh sách hoạt động', exact: true })).toBeVisible();
  const activityCards = page.getByRole('region', { name: 'Danh sách hoạt động', exact: true });
  await expect(activityCards.getByText('8/20 chỗ', { exact: true })).toBeVisible();
  await expect(activityCards.getByText(/Số chỗ còn lại|Xem nhanh/)).toHaveCount(0);
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog', { name: 'Chuyển trang nhanh' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Chuyển trang nhanh' })).toHaveCount(0);
  const navigation = page.getByRole('navigation', { name: 'Điều hướng workspace' });
  await expect(navigation.getByRole('link', { name: 'Xét duyệt', exact: true })).toBeVisible();
  await expect(navigation.getByRole('link', { name: 'Nhiệm vụ hoạt động', exact: true })).toHaveCount(1);
  const search = page.getByRole('searchbox', { name: 'Tìm kiếm' });
  await expect(page.getByRole('button', { name: 'Tìm kiếm', exact: true })).toHaveCount(0);
  await search.fill('Không tồn tại');
  await expect(page.getByText('Không tìm thấy hoạt động.')).toBeVisible();
  await search.fill('công khai');
  const back = page.getByRole('main').getByRole('link', { name: 'Quay lại', exact: true });
  await expect(back).toHaveCount(0);
  const titleLink = page.getByRole('link', { name: 'Hoạt động công khai', exact: true });
  await expect(titleLink).toHaveCSS('text-decoration-line', 'underline');
  await titleLink.click();
  await expect(back).toBeVisible();
  await expect(page.getByText('Hội trường', { exact: true })).toBeVisible();
  await expect(page.getByText('Nội dung hoạt động mẫu', { exact: true })).toBeVisible();
  const detailTabs = page.getByRole('group', { name: 'Nội dung chi tiết' });
  await expect(detailTabs.getByRole('button')).toHaveText(['Tổng quan', 'Phân công', 'Kết quả']);
  await expect(detailTabs.getByRole('button', { name: 'Tổng quan' })).toHaveAttribute('aria-pressed', 'true');
  await detailTabs.getByRole('button', { name: 'Phân công' }).click();
  const table = page.getByRole('region', { name: 'Danh sách phân công' });
  await expect(table.getByRole('columnheader')).toHaveText(['Tên nhiệm vụ', 'Người phụ trách', 'Loại nhiệm vụ', 'Trạng thái']);
  await expect(table.getByRole('rowheader')).toHaveText(['Điều hành', 'Chuẩn bị']);
  await expect(table.getByRole('row', { name: /Điều hành/ }).getByRole('cell')).toHaveText(['Cán bộ khác', 'Chủ toạ', 'Chưa hoàn thành'], { useInnerText: true });
  await expect(table.getByRole('row', { name: /Chuẩn bị/ }).getByRole('cell')).toHaveText(['Thành viên khác', 'Thành viên', 'Hoàn thành'], { useInnerText: true });
  const overview = page.locator('.activity-summary');
  await expect(overview).toBeHidden();
  await expect(table).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(table).toBeVisible();
  assert.ok(await table.evaluate(element => element.scrollWidth <= element.clientWidth));
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(table.getByRole('checkbox')).toHaveCount(0);
  const sidebar = page.getByRole('navigation', { name: 'Điều hướng workspace' });
  assert.ok(await sidebar.getByRole('link', { name: 'Danh sách hoạt động', exact: true }).evaluate((link) =>
    Boolean(link.compareDocumentPosition(document.querySelector('main h1')) & Node.DOCUMENT_POSITION_FOLLOWING)));
  await back.click();
  await expect(search).toHaveValue('công khai');
  await titleLink.click();
  await expect(back).toBeVisible();
  await sidebar.getByRole('link', { name: 'Danh sách hoạt động', exact: true }).click();
  await expect(search).toHaveValue('công khai');
  await page.getByRole('link', { name: 'Nhiệm vụ hoạt động', exact: true }).click();
  await expect(page.locator('[data-task-name]')).toHaveText(['Hậu cần', 'Điều phối']);
  await page.getByRole('button', { name: /^Thông báo:/ }).filter({ visible: true }).click();
  const bell = page.getByRole('region', { name: 'Thông báo', exact: true });
  await expect(bell.locator('.notification-dot')).toHaveCount(2);
  if (process.env.CM_BELL_PREVIEW) await bell.screenshot({ path: join(process.env.CM_BELL_PREVIEW, 'notifications.png') });
  await expect(bell.getByRole('button', { name: 'Đóng thông báo' })).toHaveCount(0);
  const reopen = page.getByRole('button', { name: 'Thông báo: 2 chưa đọc' }).filter({ visible: true });
  await reopen.click();
  await expect(bell).toBeHidden();
  await expect(reopen).toBeFocused();
  await reopen.click();
  await expect(bell.getByText('Thông báo chung')).toBeVisible();
  await expect(bell.getByRole('link', { name: /Thông báo chung/ })).toHaveCount(0);
  await expect(bell.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' })).toHaveCount(0);
  await expect(bell.getByText('Thông báo chung')).toHaveCSS('color', 'rgb(35, 78, 199)');
  await bell.getByRole('button', { name: /Thông báo chung/ }).click();
  await expect(bell.locator('.notification-dot')).toHaveCount(1);
  await expect(bell.getByText('Thông báo chung')).toHaveCSS('color', 'rgb(21, 35, 65)');
  await expect(page.getByRole('button', { name: 'Thông báo: 1 chưa đọc' }).filter({ visible: true })).toBeVisible();
  await bell.getByRole('link', { name: /Bạn được phân công nhiệm vụ/ }).click();
  await expect(page).toHaveURL(/taskActivity=1$/);
  await expect(page.getByRole('button', { name: 'Thông báo: 0 chưa đọc' }).filter({ visible: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Thông báo: 0 chưa đọc' }).filter({ visible: true })).toBeVisible();
  await expect(page.locator('[data-task-name]')).toHaveText(['Hậu cần', 'Điều phối']);
  await sidebar.getByRole('link', { name: 'Nhiệm vụ hoạt động', exact: true }).click();
  await expect(page).toHaveURL(/section=tasks&tab=mine$/);
  const taskSearch = page.getByRole('searchbox', { name: 'Tìm kiếm' });
  const taskFiltersToggle = page.getByRole('button', { name: 'Tìm kiếm và bộ lọc' });
  await expect(taskFiltersToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(taskSearch).toBeHidden();
  await taskFiltersToggle.click();
  await expect(taskSearch).toBeVisible();
  const taskType = page.getByRole('combobox', { name: 'Loại nhiệm vụ' });
  await taskType.selectOption('leader');
  await expect(page.locator('[data-task-name]')).toHaveText(['Điều phối']);
  await taskSearch.fill('Hậu cần');
  await expect(page.getByText('Không tìm thấy nhiệm vụ phù hợp.')).toBeVisible();
  await taskType.selectOption('member');
  await expect(page.locator('[data-task-name]')).toHaveText(['Hậu cần']);
  await taskSearch.fill('Ngày xanh');
  await taskType.selectOption('');
  await expect(page.locator('[data-task-name]')).toHaveText(['Hậu cần', 'Điều phối']);
  await expect(page.getByRole('link', { name: 'Lịch sử hoạt động' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Ngày xanh', exact: true }).first().click();
  await expect(overview.getByRole('heading', { name: /Ngày xanh/ })).toBeVisible();
  await detailTabs.getByRole('button', { name: 'Phân công' }).click();
  const taskTypeTrigger = table.getByRole('button', { name: 'Hậu cần' });
  await taskTypeTrigger.hover();
  await expect(taskTypeTrigger).toHaveCSS('text-decoration-line', 'underline');
  await taskTypeTrigger.click();
  const taskDialog = page.getByRole('dialog', { name: 'Chi tiết nhiệm vụ' });
  await expect(taskDialog.getByText('Hậu cần', { exact: true })).toBeVisible();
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
  assert.equal(taskSubmitted, false);
  await confirmTask.click();
  await expect(page.getByText('Đã gửi minh chứng, chờ xác nhận.', { exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Chờ xác nhận', exact: true })).toBeVisible();
  await page.reload();
  await taskTypeTrigger.click();
  await expect(fileName).toHaveValue('minh-chung-2.pdf');
  await expect(previewEvidence).toBeVisible();
  await expect(uploadEvidence).toBeDisabled();
  await expect(confirmTask).toBeVisible();
  await expect(confirmTask).toBeDisabled();
  await taskDialog.getByRole('button', { name: 'Đóng' }).click();
  await sidebar.getByRole('link', { name: 'Nhiệm vụ hoạt động', exact: true }).click();
  await sidebar.getByRole('link', { name: 'Xét duyệt', exact: true }).click();
  const noAuthority = page.getByText('Tài khoản của bạn không có thẩm quyền thực hiện công việc này.', { exact: true });
  await expect(noAuthority).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Các mục xét duyệt' })).toHaveCount(0);
  for (const tab of ['publication', 'completion', 'history']) {
    await page.goto(root + workspace + '&section=reviews&tab=' + tab);
    await expect(page).toHaveURL(new RegExp(`tab=${tab}$`));
    await expect(noAuthority).toBeVisible();
  }
  assert.equal(requests.some(({ path }) => path === 'activities/reviews'), false);

  await signIn('b');
  showOfficerOverview = true;
  await page.goto(root + '/system?view=overview');
  const summary = page.getByRole('main');
  await expect(summary.getByRole('link', { name: 'Mở nhiệm vụ' })).toHaveCount(0);
  await expect(summary.getByText(/^Tiến độ (xét duyệt|nhiệm vụ)/)).toHaveCount(0);
  await expect(summary.getByRole('heading', { name: 'Nhiệm vụ của tôi theo vai trò' })).toHaveCount(0);
  await expect(summary.getByText(/^Hai tỉ lệ tính/)).toHaveCount(0);
  await expect(summary.getByRole('heading', { name: 'Tỉ lệ hoàn thành hoạt động', exact: true })).toBeVisible();
  await expect(summary.getByRole('heading', { name: 'Tỉ lệ tổ chức hoạt động', exact: true })).toBeVisible();
  await expect(summary.getByText('Đã duyệt', { exact: true }).locator('../..')).toHaveCSS('background-image', /conic-gradient/);
  await expect(summary.getByText('60%', { exact: true })).toBeVisible();
  const ring = summary.getByText('Đã duyệt', { exact: true }).locator('../..');
  await expect(summary.getByRole('button', { name: /^Khoa CNS,/ })).toHaveText('Khoa CNS');
  await ring.hover({ position: { x: 145, y: 77 } });
  await expect(ring.getByRole('tooltip')).toContainText('Toàn trường10 hoạt động · 50%');
  await ring.hover({ position: { x: 9, y: 77 } });
  await expect(ring.getByRole('tooltip')).toContainText('Khoa CNS7 hoạt động · 35%');
  await ring.hover({ position: { x: 50, y: 15 } });
  await expect(ring.getByRole('tooltip')).toContainText('Khác3 hoạt động · 15%');
  await ring.hover();
  await expect(ring.getByRole('tooltip')).toHaveCount(0);
  const work = summary.locator('section').filter({ has: page.getByRole('heading', { name: 'Cần xử lý' }) });
  await expect(work.getByRole('listitem')).toHaveCount(2);
  await expect(work).toContainText('Hồ sơ đang chờ');
  await expect(work).toContainText('Xác nhận nhiệm vụ: Hậu cần');
  await expect(summary.getByRole('heading', { name: 'Lịch điều hành' })).toHaveCount(0);
  const files = summary.locator('section').filter({ has: page.getByRole('heading', { name: 'Hồ sơ hoạt động' }) });
  await expect(files.getByRole('listitem')).toHaveCount(5);
  await files.getByRole('button', { name: 'Xem thêm' }).click();
  await expect(files.getByRole('listitem')).toHaveCount(6);
  await files.getByRole('button', { name: 'Thu gọn' }).click();
  await expect(files.getByRole('listitem')).toHaveCount(5);
  showOfficerOverview = false;
  await page.goto(root + workspace + '&activity=12');
  await expect(detailTabs.getByRole('button')).toHaveText(['Tổng quan', 'Phân công', 'Kết quả']);
  await detailTabs.getByRole('button', { name: 'Kết quả' }).click();
  await expect(page.getByText('Sinh viên thử', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Bổ sung/ })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Xác nhận điểm danh hộ', includeHidden: true })).toHaveCount(0);
  await page.goto(root + workspace + '&section=reviews&tab=publication');
  await expect(page.getByRole('heading', { name: 'Hồ sơ đang chờ' })).toBeVisible();
  await page.getByRole('link', { name: /Hồ sơ đang chờ/ }).click();
  await expect(back).toBeVisible();
  const reviewNavigation = sidebar.getByRole('link', { name: 'Xét duyệt', exact: true });
  await expect(page.getByRole('navigation', { name: 'Các mục xét duyệt' })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Chi tiết xét duyệt' })).toBeVisible();
  await expect(page.locator('.review-overview').getByRole('heading', { name: 'Hồ sơ đang chờ' })).toBeVisible();
  assert.ok(await back.evaluate(link => link.nextElementSibling?.tagName === 'H1'));
  await reviewNavigation.click();
  await expect(page.getByRole('heading', { name: 'Hồ sơ đang chờ' })).toBeVisible();
  await page.getByRole('link', { name: 'Nhiệm vụ hoạt động', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Điều phối' })).toBeVisible();
  const beforeCompletion = requests.length;
  await page.goto(root + workspace + '&section=reviews&tab=completion');
  await expect(page.getByRole('heading', { name: 'Hồ sơ đang chờ' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Duyệt hoàn thành' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Chốt điểm' })).toHaveCount(0);
  const fallbackRequests = requests.slice(beforeCompletion);
  assert.equal(fallbackRequests.filter(({ path }) => path === 'activities/reviews').length, 1);
  assert.ok(fallbackRequests.every(({ path, method }) =>
    method === 'GET' && ['auth/session', 'notifications', 'activities/reviews'].includes(path)));
  await expect(sidebar.getByRole('link')).toHaveText(['Tổng quan', 'Xét duyệt', 'Nhiệm vụ hoạt động', 'Danh sách hoạt động']);
  await page.getByRole('navigation', { name: 'Các mục xét duyệt' }).getByRole('link', { name: 'Lịch sử xét duyệt' }).click();
  await expect(reviewNavigation).toHaveAttribute('aria-current', 'page');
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
  await reviewNavigation.click();
  await expect(page).toHaveURL(/tab=history$/);
  await expect(page.getByRole('heading', { name: /Hồ sơ công bố đã xử lý/ })).toBeVisible();
  assert.equal(requests.some(({ path }) => path === 'system/workspace'), false);
  for (const [key, heading] of [['d', 'Theo dõi xét duyệt'], ['e', 'Khám phá hoạt động'], ['f', 'Tài khoản']]) {
    await signIn(key);
    await page.goto(root + '/system');
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Các mục hoạt động của cán bộ', exact: true })).toHaveCount(0);
    if (key !== 'f') {
      await page.getByRole('button', { name: /^Thông báo:/ }).filter({ visible: true }).click();
      await page.getByRole('link', { name: /Bạn được phân công nhiệm vụ/ }).click();
      await expect(page).toHaveURL(/view=tasks&taskActivity=1$/);
      await expect(page.locator('[data-task-name]')).toHaveText(['Hậu cần', 'Điều phối']);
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
  await signIn('d');
  showUpcomingActivity = true;
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto(root + '/system?view=activities&group=upcoming');
  const upcomingRow = page.getByRole('article').filter({ hasText: discoverableActivity.name });
  const upcomingTitle = upcomingRow.getByRole('link', { name: discoverableActivity.name, exact: true });
  await expect(upcomingTitle).toHaveCSS('text-decoration-line', 'underline');
  await expect(upcomingRow.getByText('Xem chi tiết')).toHaveCount(0);
  await expect(upcomingRow.locator('footer :is(button, a)')).toHaveCount(0);
  const calendar = page.getByRole('region', { name: 'Lọc theo ngày bắt đầu' });
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(calendar).toBeVisible();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (process.env.CM_ACTIVITY_PAIR) await page.screenshot({ path: join(process.env.CM_ACTIVITY_PAIR, 'agenda-' + width + '.png'), fullPage: true });
  }
  await calendar.getByRole('button', { name: /^Ngày / }).first().click();
  await expect(calendar.getByRole('button', { pressed: true })).toHaveCount(1);
  await expect(upcomingRow.getByText('Xem nhanh')).toHaveCount(0);
  await expect(upcomingRow.locator('time')).toBeVisible();
  const statusControl = page.getByRole('combobox', { name: 'Trạng thái hoạt động' });
  await statusControl.selectOption('pending');
  await expect(upcomingRow).toHaveCount(0);
  await statusControl.selectOption('published');
  await expect(upcomingRow).toBeVisible();
  await page.getByRole('searchbox').fill('không có hoạt động này');
  await expect(calendar.getByRole('button', { pressed: true })).toHaveCount(1);
  await expect(upcomingRow).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Xóa bộ lọc' })).toHaveCount(0);
  await page.getByRole('searchbox').clear();
  await statusControl.selectOption('all');
  await calendar.getByRole('button', { pressed: true }).click();
  await expect(statusControl).toHaveValue('all');
  await expect(calendar.getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(upcomingRow).toBeVisible();
  if (process.env.CM_ACTIVITY_PAIR) await page.screenshot({ path: join(process.env.CM_ACTIVITY_PAIR, 'staff-upcoming.png') });
  await upcomingTitle.click();
  await expect(page).toHaveURL(/activity=63&group=upcoming/);
  await back.click();
  await expect(upcomingTitle).toBeVisible();
  showUpcomingActivity = false;
  await expect(back).toHaveCount(0);
  await page.getByRole('link', { name: 'Tạo hoạt động', exact: true }).click();
  await expect(back).toBeVisible();
  await back.click();
  await expect(page).toHaveURL(root + '/system?view=activities&group=upcoming');
  showReviewStates = true;
  await page.goto(root + '/system?view=activities');
  const reviewRows = page.getByRole('region', { name: 'Kết quả hoạt động' });
  await expect(reviewRows.locator('article footer :is(button, a)')).toHaveCount(0);
  await expect(reviewRows.locator('article h3 a')).toHaveCount(3);
  const publishedRow = reviewRows.getByRole('article').filter({ hasText: discoverableActivity.name });
  const sorting = reviewRows.getByRole('combobox', { name: 'Sắp xếp' });
  await sorting.selectOption('desc');
  await expect(reviewRows.getByRole('article').first()).toContainText(discoverableActivity.name);
  await sorting.selectOption('asc');
  await expect(reviewRows.getByRole('article').first()).toContainText('Ngày xanh khuôn viên');
  await sorting.selectOption('');
  const timeBox = await publishedRow.locator('time').boundingBox();
  const locationBox = await publishedRow.getByText(/48 Cao Thắng/).boundingBox();
  assert.ok(locationBox.y >= timeBox.y + timeBox.height && locationBox.x === timeBox.x);
  if (process.env.CM_ACTIVITY_PAIR) await page.screenshot({ path: join(process.env.CM_ACTIVITY_PAIR, 'review-states.png') });
  showReviewStates = false;
  expandedActivityList = true;
  await page.goto(root + '/system?view=activities');
  const results = page.getByRole('region', { name: 'Kết quả hoạt động', exact: true });
  await expect(results.getByRole('article')).toHaveCount(10);
  await results.getByRole('button', { name: 'Xem thêm hoạt động' }).click();
  await expect(results.getByRole('article')).toHaveCount(12);
  await results.getByRole('searchbox').fill('kiểm thử 11');
  await expect(results.getByRole('article')).toHaveCount(1);
  await expect(results.getByRole('heading', { name: 'Hoạt động kiểm thử 11' })).toBeVisible();
  await results.getByRole('combobox', { name: 'Trạng thái xét duyệt' }).selectOption('rejected');
  await expect(results.getByRole('article')).toHaveCount(0);
  expandedActivityList = false;

  if (process.env.CM_REMAINING_SCREENSHOTS) {
    const guest = await browser.newPage();
    for (const [key, name, route] of [
      [null, 'public', '/'], [null, 'dang-nhap', '/login'], [null, 'de-xuat', '/proposals'],
      ['f', 'tai-khoan', '/system?view=accounts'], ['e', 'ho-so', '/system?view=profile'],
      ['e', 'ket-qua', '/system?view=registrations'], ['e', 'minh-chung', '/system?view=evidence'],
      ['e', 'phien-diem-danh', '/system?view=attendance'], ['d', 'cau-hinh-diem-danh', '/system?view=activities&activity=21&tab=configuration'],
      ['e', 'chi-tiet-diem-danh', '/system?view=activities&activity=61#activity-attendance'],
    ]) {
      const current = key ? page : guest;
      if (key) await signIn(key);
      for (const width of [1440, 768, 320]) {
        await current.setViewportSize({ width, height: 900 });
        for (const theme of process.env.CM_CHECK_REMAINING ? ['light', 'dark', 'eye-care'] : ['light']) {
          await current.context().addCookies([{ name: 'cm_theme', value: theme, url: root }]);
          const url = new URL(route, root);
          url.searchParams.set('themePreview', theme);
          await current.goto(url.href);
          await expect(current.locator('main h1').first()).toBeVisible();
          await expect(current.locator('html')).toHaveAttribute('data-theme', theme);
          if (theme === 'light') {
            if (name === 'tai-khoan') await expect(current.getByRole('cell', { name: 'Sinh viên kiểm thử' })).toBeVisible();
            else await current.waitForLoadState('networkidle');
            await current.evaluate(() => document.fonts.ready);
            await current.screenshot({ path: join(process.env.CM_REMAINING_SCREENSHOTS, `${name}-${width}.png`), fullPage: true });
          }
          if (process.env.CM_CHECK_REMAINING) {
            const overflow = await current.evaluate(() => document.documentElement.scrollWidth > innerWidth
              ? [...document.querySelectorAll('main *')].filter((node) => node.getBoundingClientRect().right > innerWidth).slice(0, 8).map((node) => node.className || node.tagName)
              : null);
            assert.equal(overflow, null, `${name}, ${width}, ${theme}: ${overflow?.join(', ')}`);
          }
          if (process.env.CM_CHECK_REMAINING && name === 'public') {
            const switcher = current.getByRole('group', { name: 'Chọn nội dung' });
            await switcher.getByText('Tin tức').click();
            await current.getByRole('article').filter({ hasText: 'Thông tin hoạt động cộng đồng' }).getByText('Đọc thêm').click();
            await expect(current.getByText(/Sinh viên có thể theo dõi hoạt động/)).toBeVisible();
            await switcher.getByText('Hoạt động').click();
            await expect(current.getByRole('searchbox')).toHaveCount(0);
            await expect(current.getByText('Tìm và lọc hoạt động')).toHaveCount(0);
            const card = current.getByRole('article').filter({ hasText: 'Ngày hội tình nguyện UTE' });
            await expect(card).toContainText('Hội trường A');
            await expect(card.getByRole('button', { name: 'Chi tiết' })).toHaveCount(0);
            await expect(card).toContainText('Toàn trường');
            await expect(card.getByRole('link', { name: 'Tham gia ngay' })).toHaveCount(0);
          }
          if (name === 'dang-nhap') {
            await expect(current.getByRole('form', { name: 'Đăng nhập' })).toBeVisible();
          }
          if (process.env.CM_CHECK_REMAINING && name === 'minh-chung') {
            await current.locator('summary').filter({ hasText: 'Hỗ trợ ngày hội sinh viên' }).click();
            await expect(current.getByText('Đoàn trường', { exact: true })).toBeVisible();
            await current.getByRole('button', { name: 'Đã duyệt', exact: true }).click();
            await expect(current.getByText('Chưa có minh chứng ở trạng thái này')).toBeVisible();
          }
        }
      }
    }
    await guest.close();
  }
  if (process.env.CM_SCREENSHOTS) {
    await page.context().addCookies([{ name: 'cm_theme', value: 'light', url: root }]);
    for (const [key, screen, route] of [
      ['e', 'kham-pha', '/system?view=activities'],
      ['d', 'danh-sach', '/system?view=activities'],
      ['d', 'chi-tiet', '/system?view=activities&activity=21'],
      ['d', 'tao-hoat-dong', '/system?view=activities&editor=new'],
      ['b', 'xet-duyet', workspace + '&section=reviews&review=3'],
    ]) {
      await signIn(key);
      for (const width of [1440, 768, 320]) {
        await page.setViewportSize({ width, height: 960 });
        await page.goto(root + route);
        await expect(page.locator('main h1').first()).toBeVisible();
        if (process.env.CM_CHECK_REBUILD) {
          const content = { 'kham-pha': 'main article', 'danh-sach': 'main article', 'chi-tiet': '.activity-summary-logistics', 'tao-hoat-dong': '#activity-name', 'xet-duyet': '.review-support' };
          await expect(page.locator(content[screen]).first()).toBeVisible();
          if (screen === 'kham-pha') await expect(page.getByRole('link', { name: 'Kết nối cộng đồng', exact: true })).toBeVisible();
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${screen}, ${width}`);
        }
        await page.screenshot({ path: join(process.env.CM_SCREENSHOTS, `${screen}-${width}.png`), fullPage: true });
        if (process.env.CM_CHECK_REBUILD && screen === 'tao-hoat-dong' && width === 320) {
          await page.getByLabel('Tên hoạt động', { exact: true }).fill('Hoạt động chưa lưu');
          const menu = page.getByRole('button', { name: 'Mở menu' });
          const activities = page.getByRole('navigation', { name: 'Điều hướng workspace' }).getByRole('link', { name: 'Quản lý hoạt động', exact: true });
          await menu.click();
          await activities.click();
          const leave = page.getByRole('dialog', { name: 'Hoạt động chưa được lưu' });
          await expect(leave).toBeVisible();
          await leave.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
          await expect(page.getByLabel('Tên hoạt động', { exact: true })).toHaveValue('Hoạt động chưa lưu');
          await menu.click();
          await activities.click();
          await leave.getByRole('button', { name: 'Rời khỏi trang' }).click();
          await expect(page).toHaveURL(root + '/system?view=activities&group=upcoming');
          await expect(page.getByRole('dialog', { name: 'Điều hướng không gian làm việc', exact: true })).toBeHidden();
        }
      }
    }
  }
  for (const key of ['a', 'd', 'e']) {
    await signIn(key);
    await page.goto(root + '/system?view=profile');
    await expect(page.getByRole('heading', { name: 'Hồ sơ cá nhân', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Quay lại', exact: true })).toHaveCount(0);
  }
  await signIn('d');
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(root + '/system?view=proposals');
    const inbox = page.getByRole('region', { name: 'Danh sách đề xuất' });
    await expect(inbox.getByRole('link', { name: /Ngày xanh/ })).toHaveAttribute('href', '/system?view=activities&activity=21');
    await inbox.getByRole('link', { name: /Chuẩn bị hồ sơ/ }).click();
    const sender = page.getByRole('region', { name: 'Thông tin đơn vị gửi đề xuất' });
    await expect(sender.locator('dt')).toHaveText(['Tên đơn vị', 'Loại đơn vị', 'Người liên hệ', 'Email', 'Số điện thoại']);
    await expect(sender.locator('dd')).toHaveText(['Trung tâm hỗ trợ cộng đồng Đà Nẵng', 'Tổ chức xã hội', 'Nguyễn An', 'lienhe.congdong@example.test', 'Chưa cung cấp']);
    await expect(page.locator('#activity-name')).toHaveValue(proposal.ten_hoat_dong);
    await expect(page.getByRole('button', { name: 'Gửi xét duyệt', exact: true })).toBeVisible();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await signIn('f');
  await page.goto(root + '/system?view=overview');
  await expect(page).toHaveURL(root + '/system?view=accounts');
  await expect(page.locator('aside').getByRole('link', { name: 'Tổng quan', includeHidden: true })).toHaveCount(0);
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(root + '/system?view=accounts');
    await expect(page.getByRole('cell', { name: 'Sinh viên kiểm thử' })).toBeVisible();
    const toggle = page.getByRole('button', { name: 'Tìm kiếm và bộ lọc' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(page.getByRole('searchbox', { name: 'Tìm tài khoản' })).toBeVisible();
    await toggle.click();
    await page.getByRole('link', { name: 'Tạo tài khoản', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Tạo tài khoản' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Danh sách tải lên' })).toBeVisible();
    await expect(page.getByLabel('Mã số định danh')).toBeVisible();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `admin import, ${width}`);
    await page.goBack();
    await expect(page.getByRole('cell', { name: 'Sinh viên kiểm thử' })).toBeVisible();
    await page.goto(root + '/system?view=accounts&category=faculties');
    await expect(page.getByRole('cell', { name: 'Khoa kiểm thử' })).toBeVisible();
    await page.goto(root + '/system?view=accounts&category=points');
    await expect(page).toHaveURL(root + '/system?view=accounts');
    await expect(page.getByRole('heading', { level: 1, name: 'Tài khoản' })).toBeVisible();
    await expect(page.locator('a[href*="category=points"]')).toHaveCount(0);
    await expect(back).toHaveCount(0);
  }
  for (const key of ['a', 'b', 'd', 'e', 'f']) {
    const home = key === 'f' ? '/system?view=accounts' : '/system?view=overview';
    const title = key === 'f' ? 'Tài khoản' : 'Xin chào, Tài khoản thử';
    await signIn(key);
    for (const width of [1920, 1440, 1280, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      for (const selected of ['light', 'dark', 'eye-care']) {
        await page.context().addCookies([{ name: 'cm_theme', value: selected, url: root }]);
        await page.goto(root + '/system?view=overview');
        await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
        await expect(page.locator('footer.site-footer')).toHaveCount(0);
        await expect(page.locator('html')).toHaveAttribute('data-theme', selected);
        if (width === 1440 && selected === 'light') {
          const rail = page.locator('aside[aria-label="Thanh bên"]');
          const heading = page.getByRole('heading', { level: 1, name: title });
          const railBox = await rail.boundingBox();
          const headingBox = await heading.boundingBox();
          assert.ok(Math.abs(headingBox.x - railBox.width - width * .03) < 1, title);
          const role = { a: 'faculty', b: 'department', d: 'staff', e: 'student', f: 'admin' }[key];
          if (process.env.CM_SHELL_PREVIEW) await page.screenshot({ path: join(process.env.CM_SHELL_PREVIEW, role + '.png') });
          const accountLink = page.getByRole('banner').getByRole('link', { name: 'Tài khoản thử', exact: true });
          const headerSpacing = async () => {
            const header = page.getByRole('banner');
            const bell = await header.getByRole('button', { name: /^Thông báo:/ }).boundingBox();
            const account = await accountLink.boundingBox();
            const theme = await header.getByRole('button', { name: /^Giao diện:/ }).boundingBox();
            assert.ok(bell.x + bell.width < account.x && account.x + account.width < theme.x);
            return [account.x - bell.x - bell.width, theme.x - account.x - account.width];
          };
          const overviewSpacing = await headerSpacing();
          for (const route of ['/', '/system']) {
            await page.goto(root + route);
            await expect(accountLink).toHaveAttribute('href', home);
            await expect(accountLink.locator('svg')).toHaveCount(1);
            assert.deepEqual(await headerSpacing(), overviewSpacing);
            await accountLink.click();
            await expect(page).toHaveURL(root + home);
            await expect(heading).toBeVisible();
            await expect(page.getByRole('navigation', { name: 'Tài khoản', exact: true })).toHaveCount(0);
          }
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${title}, ${width}, ${selected}`);
      }
      const navigation = page.getByRole('navigation', { name: 'Điều hướng workspace' });
      const sidebar = page.locator('aside[aria-label="Thanh bên"]');
      if (width >= 1024) {
        await expect(sidebar).toBeVisible();
        const sidebarBounds = await sidebar.boundingBox();
        const mainBounds = await page.getByRole('main').boundingBox();
        assert.ok(sidebarBounds.x + sidebarBounds.width <= mainBounds.x, `sidebar at ${width}px`);
      } else {
        await expect(sidebar).toBeHidden();
      }
      if (width < 1024) await page.getByRole('button', { name: 'Mở menu' }).click();
      await expect(navigation).toHaveCount(1);
      const rows = await navigation.getByRole('link').evaluateAll(links => links.map(link => {
        const row = link.getBoundingClientRect();
        const icon = link.querySelector('svg').getBoundingClientRect();
        const label = link.querySelector('span').getBoundingClientRect();
        return { top: row.top, bottom: row.bottom, icon: icon.left, label: label.left, gap: label.left - icon.right };
      }));
      for (const [index, row] of rows.entries()) {
        assert.ok(!index || row.top >= rows[index - 1].bottom, `vertical navigation: ${title}, ${width}px`);
        assert.ok(row.icon === rows[0].icon && row.label === rows[0].label && row.gap > 0,
          `aligned navigation: ${title}, ${width}px`);
      }
      const accountSection = page.getByRole('region', { name: 'Tài khoản', exact: true });
      await expect(accountSection.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
      await expect(accountSection.getByRole('link', { name: 'Hồ sơ cá nhân' })).toHaveCount(key === 'f' ? 0 : 1);
      await expect(navigation.getByRole('link', { name: key === 'f' ? 'Tài khoản' : 'Tổng quan', exact: true })).toHaveAttribute('aria-current', 'page');
      if (width < 1024) {
        await page.keyboard.press('Escape');
        await expect(page.getByRole('button', { name: 'Mở menu' })).toBeFocused();
      }
    }
  }
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(root + '/system?view=overview');
    await expect(page.getByRole('link', { name: 'Cổng công khai', exact: true })).toHaveCount(0);
    await page.getByRole('link', { name: 'CM UTE — Trang chủ', exact: true }).click();
    await expect(page).toHaveURL(root + '/');
  }
  discoveryExamples = true;
  await signIn('e');
  await page.context().addCookies([{ name: 'cm_theme', value: 'light', url: root }]);
  await page.setViewportSize({ width: 1440, height: 960 });
  const cardStyles = [];
  for (const [name, suffix, file] of [
    ['Tất cả hoạt động', '', 'discover'],
    ['Đã đăng ký', '&group=registered', 'registered'],
  ]) {
    await page.goto(root + '/system?view=activities' + suffix);
    await expect(page.getByRole('heading', { name: 'Khám phá hoạt động', exact: true })).toBeVisible();
    const tabs = page.getByRole('navigation', { name: 'Nhóm hoạt động' });
    await expect(tabs.getByRole('link', { name, exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByText('Hoạt động của tôi', { exact: true })).toHaveCount(0);
    const cards = page.locator('main article');
    await expect(page.getByText(/^Khả dụng \d+ hoạt động/)).toHaveCount(0);
    await expect(cards).toHaveCount(suffix ? 3 : 10);
    const first = cards.first();
    await expect(cards.locator('footer :is(button, a)')).toHaveCount(0);
    await expect(cards.locator('h3 a')).toHaveCount(suffix ? 3 : 10);
    if (!suffix) await expect(first.locator('[data-status="published"]')).toHaveCSS('border-radius', '20px');
    await expect(first.locator('progress')).toHaveAttribute('max', '25');
    const rail = await page.locator('aside[aria-label="Thanh bên"]').boundingBox();
    const card = await first.boundingBox();
    assert.ok(Math.abs(card.x - rail.width - 43.2) < 1);
    const list = await page.getByRole('region', { name: 'Kết quả hoạt động' }).boundingBox();
    await expect(page.getByRole('contentinfo')).toHaveCount(0);
    const main = await page.getByRole('main').boundingBox();
    assert.ok(main.y + main.height - list.y - list.height >= 47);
    await expect(cards.locator('.status-label, .button:not(dialog button), .activity-result-actions')).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    if (process.env.CM_ACTIVITY_PAIR) await page.screenshot({ path: join(process.env.CM_ACTIVITY_PAIR, `${file}.png`) });
    await expect(back).toHaveCount(0);
    const activityName = first.getByRole('heading', { name: suffix ? 'Chủ nhật xanh tại bán đảo Sơn Trà' : 'Kết nối cộng đồng', exact: true });
    await expect(activityName).toHaveCSS('text-decoration-line', 'none');
    await activityName.getByRole('link').click();
    await expect(page).toHaveURL(root + `/system?view=activities&activity=${suffix ? 100 : 63}${suffix}`);
    await expect(page.getByRole('button', { name: suffix ? 'Hủy đăng ký' : 'Đăng ký ngay', exact: true })).toBeEnabled();
    await expect(back).toBeVisible();
    await back.click();
    await expect(page).toHaveURL(root + '/system?view=activities' + suffix);
    await expect(page.locator('#activity-filters')).toBeHidden();
    await page.getByRole('button', { name: 'Tìm kiếm và bộ lọc' }).click();
    await page.getByRole('searchbox').fill('Chủ nhật xanh');
    await expect(cards).toHaveCount(1);
    cardStyles.push(await cards.first().evaluate(card =>
      [card, ...card.querySelectorAll('h3, p, [data-status], a, button:not(dialog button)')].map(element => {
        const style = getComputedStyle(element);
        return [style.font, style.color, style.backgroundColor, style.padding, style.border, style.borderRadius, style.gap, element.getBoundingClientRect().toJSON()];
      })));
  }
  assert.deepEqual(cardStyles[0], cardStyles[1]);
  await page.goto(root + '/system?view=activities');
  await expect(page.getByRole('heading', { name: 'Khám phá hoạt động' })).toBeVisible();
  const studentSearch = page.getByRole('searchbox', { name: 'Tìm kiếm' });
  await page.getByRole('button', { name: 'Tìm kiếm và bộ lọc' }).click();
  for (const width of [1440, 320, 390, 550, 768, 960, 1024, 1150, 1280, 1920]) {
    await page.setViewportSize({ width, height: 960 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(width));
    assert.ok(await studentSearch.evaluate(input => parseFloat(getComputedStyle(input).paddingLeft) >= 36));
    if (width === 320) {
      await page.getByRole('button', { name: /^Thông báo:/ }).click();
      const panel = page.getByRole('region', { name: 'Thông báo', exact: true });
      await expect(panel).toBeVisible();
      const bounds = await panel.boundingBox();
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width);
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
    }
    if (process.env.CM_STUDENT_PREVIEW) await page.screenshot({ path: join(process.env.CM_STUDENT_PREVIEW, `student-${width}.png`) });
  }
  await expect(page.getByRole('button', { name: 'Thu gọn thanh bên' })).toHaveCount(0);
  await expect(page.getByRole('banner').getByRole('link', { name: 'CM UTE — Trang chủ' })).toHaveText('CM UTE');
  const desktopRail = page.locator('aside[aria-label="Thanh bên"]');
  await expect(desktopRail).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mở thanh bên' })).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 720 });
  await expect(desktopRail).toBeHidden();
  await page.getByRole('button', { name: 'Mở menu' }).click();
  const mobileMenu = page.getByRole('dialog', { name: 'Điều hướng không gian làm việc' });
  await expect(mobileMenu).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(mobileMenu).toBeHidden();
  await expect(page.getByRole('button', { name: 'Mở menu' })).toBeHidden();
  await expect(desktopRail).toBeVisible();
  await expect(desktopRail.getByText('Tài khoản thử')).toHaveCount(0);
  assert.ok(await desktopRail.evaluate(rail => rail.scrollWidth <= rail.clientWidth &&
    rail.scrollHeight <= rail.clientHeight &&
    rail.querySelector('nav').getBoundingClientRect().bottom <= rail.querySelector('section').getBoundingClientRect().top));
  await studentSearch.fill('không khớp');
  await page.getByRole('button', { name: 'Xóa tìm kiếm' }).click();
  await studentSearch.fill('kết nối');
  await expect(page.locator('main article')).toHaveCount(1);
  await page.locator('main article h3 a').click();
  await page.getByRole('button', { name: 'Đăng ký ngay', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Xác nhận đăng ký hoạt động' })).toBeVisible();
  await page.keyboard.press('Escape');
  await back.click();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator('main article')).toHaveCount(12);
  await page.getByRole('article', { name: attendanceActivity.name }).getByRole('link', { name: attendanceActivity.name }).click();
  await page.getByRole('button', { name: 'Mở trình điểm danh' }).click();
  const attendanceDialog = page.getByRole('dialog', { name: attendanceActivity.name });
  await expect(attendanceDialog.getByRole('button', { name: 'Tiến hành xác thực' })).toBeEnabled();
  await expect(attendanceDialog.getByRole('button', { name: 'Xác thực GPS' })).toHaveAttribute('aria-pressed', 'true');
  const faceMethod = attendanceDialog.getByRole('button', { name: 'Xác thực khuôn mặt' });
  await expect(attendanceDialog.getByText('Bán kính điểm danh: 100 m')).toBeVisible();
  await faceMethod.click();
  await expect(attendanceDialog.getByText('Bán kính điểm danh: 100 m')).toBeVisible();
  await expect(faceMethod).toHaveAttribute('aria-pressed', 'true');
  await expect(attendanceDialog.getByRole('button', { name: 'Hoàn tất điểm danh' })).toHaveCount(0);
  await attendanceDialog.getByRole('button', { name: 'Check-out' }).click();
  await expect(attendanceDialog.getByRole('button', { name: 'Check-out' })).toHaveAttribute('aria-pressed', 'true');
  await expect(attendanceDialog.getByText('Bán kính điểm danh: 150 m')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(attendanceDialog).toBeHidden();
  await back.click();
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const mode of ['dark', 'eye-care']) {
    await page.context().addCookies([{ name: 'cm_theme', value: mode, url: root }]);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
    await expect(page.getByRole('button', { name: 'Tìm kiếm và bộ lọc' })).toHaveAttribute('aria-expanded', 'false');
    await page.getByRole('button', { name: 'Tìm kiếm và bộ lọc' }).click();
    await expect(studentSearch).toBeVisible();
    if (process.env.CM_STUDENT_PREVIEW) await page.screenshot({ path: join(process.env.CM_STUDENT_PREVIEW, `student-${mode}.png`) });
    await page.evaluate(() => { document.body.style.zoom = '2'; });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  discoveryExamples = false;
  await signIn('f');
  await page.goto(root + '/system?view=accounts');
  await expect(page.getByRole('cell', { name: 'Sinh viên kiểm thử' })).toBeVisible();
  const logout = page.getByRole('button', { name: 'Đăng xuất', exact: true });
  await page.route('**/api/backend/auth/logout', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await logout.click();
  await expect(page.getByText('Không thể đăng xuất. Vui lòng thử lại.', { exact: true })).toBeVisible();
  await expect(logout).toBeVisible();
  const afterLogout = [];
  await page.route('**/api/backend/auth/logout', async route => {
    await page.route('**/api/backend/**/options', rejectReload);
    await page.route('**/api/backend/activities/scope-options', rejectReload);
    await route.fulfill({ json: { success: true }, headers: { 'set-cookie': 'cm_sid=; Path=/; Max-Age=0' } });
  });
  function rejectReload(route) {
    afterLogout.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 401, json: { code: 'AUTH_REQUIRED' } });
  }
  await logout.click();
  await expect(page).toHaveURL(root + '/login');
  assert.deepEqual(afterLogout, []);
  await expect(page.getByText('Không thể tải danh mục khoa và đơn vị công tác.')).toHaveCount(0);
  await page.context().clearCookies();
  assert.ok(requests.every(({ method, path }) => method === 'GET' || /^notifications\/[1-3]\/read$/.test(path) || path === 'activities/1/tasks/2/complete' || path === 'proposals/public'));
});
