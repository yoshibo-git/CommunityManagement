import { expect, test, type Locator, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const fixturePassword = 'Review-fixtures-only-28';
const plan = Buffer.from('%PDF-1.4\n%%EOF');
const localDate = (at: number) => new Date(at + 7 * 3600000).toISOString().slice(0, 16);

async function fillSchedule(field: Locator, timestamp: number) {
  const value = localDate(timestamp);
  await field.getByLabel('Ngày').fill(value.slice(0, 10));
  await field.getByLabel('Giờ').selectOption(value.slice(11, 13));
  await field.getByLabel('Phút').selectOption(value.slice(14, 16));
}

async function login(page: Page, username: string) {
  await page.goto('/login');
  await page.getByLabel('Mã số định danh').fill(username);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(fixturePassword);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL('/');
}

test('the functional department head can switch between all three activity review tabs on mobile', async ({ page }) => {
  test.skip(!process.env.CM_REVIEW_TEST_DATABASE_URL, 'Requires the isolated review fixtures.');
  await page.setViewportSize({ width: 320, height: 900 });
  await login(page, 'officer');
  await page.goto('/system?view=reviews');
  const tabs = page.getByRole('navigation', { name: 'Các mục xét duyệt' });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Xét duyệt hoạt động');
  await expect(tabs.getByRole('link', { name: 'Chờ xét duyệt' })).toHaveAttribute('aria-current', 'page');
  await expect(tabs.getByRole('link')).toHaveText(['Chờ xét duyệt', 'Lịch sử xét duyệt']);
  await tabs.getByRole('link', { name: 'Lịch sử xét duyệt' }).click();
  await expect(tabs.getByRole('link', { name: 'Lịch sử xét duyệt' })).toHaveAttribute('aria-current', 'page');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('officer profiles show the job title and organizational unit', async ({ browser, baseURL }) => {
  test.skip(!process.env.CM_REVIEW_TEST_DATABASE_URL, 'Requires the isolated review fixtures.');
  for (const [username, title] of [
    ['officer', 'Trưởng phòng CTSV'], ['clerk', 'Cán bộ phòng CTSV'],
    ['facultyA', 'Trưởng khoa A'], ['deputyA', 'Cán bộ khoa A'],
  ]) {
    const page = await browser.newPage({ baseURL });
    try {
      await login(page, username);
      await page.goto('/system?view=profile');
      await expect(page.locator('dd').filter({ hasText: title })).toHaveText(title);
    } finally { await page.close(); }
  }
});

test('staff submits a plan and the reviewer opens its exact attempt from the notification', async ({ page, browser }) => {
  test.skip(!process.env.CM_REVIEW_TEST_DATABASE_URL, 'Requires the isolated fixtures from internal-activity-review.test.cjs.');
  const name = 'Hồ sơ UI ' + randomUUID();
  const origin = new URL(process.env.CM_REVIEW_TEST_DATABASE_URL ?? '');
  expect(origin.hostname).toBe('127.0.0.1');
  expect(origin.pathname).toBe('/cm_review_test');
  await page.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({
    contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWZkAAAAASUVORK5CYII=', 'base64'),
  }));
  await page.route('https://photon.komoot.io/api/**', (route) => route.fulfill({ json: { features: [{
    type: 'Feature', geometry: { type: 'Point', coordinates: [108.23, 16.08] },
    properties: { name: 'Cơ sở kiểm thử', city: 'Đà Nẵng' },
  }] } }));
  await login(page, 'staff');
  const principal = await (await page.request.get('/api/backend/auth/session')).json() as { id: number };
  await page.evaluate((actorId) => {
    localStorage.setItem(`cm:assignment-draft:${actorId}:new`, JSON.stringify({
      v: 1, assignments: [{ key: 'member', userId: String(actorId), name: 'Chuẩn bị hậu cần', description: '', type: 'member' }],
    }));
  }, principal.id);
  await page.goto('/system?view=activities&editor=new');
  const submit = page.getByRole('button', { name: 'Gửi xét duyệt', exact: true });
  const submitConfirmation = page.getByRole('dialog', { name: 'Xác nhận gửi xét duyệt' });
  await expect(page.getByRole('button', { name: 'Công bố', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Nháp', exact: true })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: /check.?out/i })).toHaveCount(0);
  expect(await page.getByLabel('Phạm vi tham gia').evaluate((field) =>
    field.closest('.activity-scope-fields')?.previousElementSibling?.querySelector('textarea')?.id)).toBe('activity-description');
  expect(await page.getByLabel('Phạm vi tham gia').evaluate((field) =>
    field.closest('fieldset')?.querySelector('h2')?.textContent)).toBe('Thông tin chung');
  await expect(page.getByRole('heading', { name: 'Kế hoạch hoạt động' })).toBeVisible();
  await page.getByLabel('Tên hoạt động', { exact: true }).fill(name);
  const scope = page.getByLabel('Phạm vi tham gia');
  const faculty = page.getByLabel('Khoa', { exact: true });
  await expect(faculty).toBeDisabled();
  await expect(page.getByRole('combobox', { name: 'Khóa học', exact: true })).toBeDisabled();
  await scope.selectOption('khoa_hoc');
  const cohorts = page.locator('.activity-cohort-picker > summary');
  await cohorts.click();
  await page.getByLabel('K24', { exact: true }).check();
  await page.getByLabel('K25', { exact: true }).check();
  await expect(cohorts).toHaveText('Đã chọn 2 khóa');
  await page.keyboard.press('Escape');
  await expect(cohorts).toBeFocused();
  await faculty.selectOption('A');
  await scope.selectOption('toan_truong');
  await expect(faculty).toBeDisabled();
  await expect(page.getByRole('combobox', { name: 'Khóa học', exact: true })).toBeDisabled();
  await scope.selectOption('khoa');
  await expect(cohorts).toHaveText('Tất cả khóa học');
  await cohorts.click();
  await page.getByLabel('K24', { exact: true }).check();
  await page.getByLabel('Khoa', { exact: true }).selectOption('A');
  await submit.click();
  await expect(page.getByText('Đính kèm kế hoạch hoạt động để gửi xét duyệt.')).toBeVisible();
  const letter = page.getByLabel('Chọn tệp công văn');
  await letter.setInputFiles({ name: 'cong-van.pdf', mimeType: 'application/pdf', buffer: plan });
  await expect(page.getByLabel('Tên tệp công văn')).toHaveValue('cong-van.pdf');
  await expect(page.getByRole('link', { name: 'Xem tệp công văn' })).toBeVisible();
  await page.getByRole('button', { name: 'Gỡ tệp công văn' }).click();
  await expect(page.getByLabel('Tên tệp công văn')).toBeEmpty();
  await page.getByLabel('Chọn tệp kế hoạch').setInputFiles({
    name: 'ke-hoach.pdf', mimeType: 'application/pdf', buffer: plan,
  });
  await page.getByRole('button', { name: 'Lịch và địa điểm', exact: true }).click();
  const dayOffset = 9 + parseInt(name.split(' ').at(-1)!.slice(0, 8), 16) % 1000;
  const start = Math.ceil(Date.now() / 300000) * 300000 + dayOffset * 86400000;
  const end = start + 2 * 86400000 + 3600000;
  await fillSchedule(page.getByRole('group', { name: 'Bắt đầu', exact: true }), start);
  await fillSchedule(page.getByRole('group', { name: 'Kết thúc', exact: true }), end);
  await page.getByLabel('Địa điểm', { exact: true }).fill('Cơ sở kiểm thử');
  await page.getByRole('list', { name: 'Địa điểm tìm thấy' }).getByRole('button', { name: /Cơ sở kiểm thử/ }).click();
  await expect(page.getByRole('button', { name: 'Bỏ ghim', exact: true })).toBeEnabled();
  await submit.click();
  await expect(submitConfirmation).toBeVisible();
  await submitConfirmation.getByRole('button', { name: 'Kiểm tra lại' }).click();
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.getByRole('button', { name: 'Điểm danh', exact: true }).click();
  for (const [label, from, to] of [['Check-in', start, start + 300000], ['Check-out', end, end + 300000]] as const) {
    const session = page.getByRole('group', { name: label, exact: true });
    await fillSchedule(session.getByRole('group', { name: 'Bắt đầu' }), from);
    await fillSchedule(session.getByRole('group', { name: 'Kết thúc' }), to);
  }
  await submit.click();
  await expect(submitConfirmation).toBeVisible();
  await submitConfirmation.getByRole('button', { name: 'Kiểm tra lại' }).click();
  await expect(submitConfirmation).not.toBeVisible();
  await expect(page).toHaveURL('/system?view=activities&editor=new');
  await submit.click();
  const created = page.waitForResponse((response) =>
    new URL(response.url()).pathname === '/api/backend/activities' && response.request().method() === 'POST');
  await submitConfirmation.getByRole('button', { name: 'Xác nhận gửi' }).click();
  const { id, reviewId } = await (await created).json() as { id: number; reviewId: number };
  const staffDetail = `/system?view=activities&activity=${id}`;
  await expect(page).toHaveURL(staffDetail);
  await expect(page.getByRole('button', { name: 'Công bố', exact: true })).toBeDisabled();
  await expect(page.getByRole('cell', { name: 'Chuẩn bị hậu cần', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Đánh dấu hoàn thành' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Điểm danh', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Check-in', exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Check-out', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Lưu', exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Lưu', exact: true })).toBeEnabled();
  const staffCard = page.locator('main article').filter({ has: page.getByRole('heading', { name, exact: true }) });
  await page.goto('/system?view=activities');
  await expect(staffCard.getByRole('button', { name: 'Công bố', exact: true })).toBeDisabled();
  await staffCard.getByRole('link', { name, exact: true }).click();
  const reviewUrl = `/system?review=${reviewId}`;
  const officer = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const reviewerPage = await officer.newPage();
    await login(reviewerPage, 'facultyA');
    await reviewerPage.goto('/system?view=reviews');
    const pendingEntry = reviewerPage.getByRole('link', { name: new RegExp(name) });
    await expect(pendingEntry).toContainText('Lần gửi 1');
    await expect(pendingEntry.locator('time')).toHaveAttribute('datetime', /^\d{4}-/);
    const filterToggle = reviewerPage.getByRole('button', { name: 'Tìm kiếm và bộ lọc' });
    await expect(filterToggle).toHaveAttribute('aria-expanded', 'false');
    await filterToggle.click();
    const dateFilter = reviewerPage.getByLabel('Ngày tổ chức');
    await reviewerPage.getByRole('searchbox', { name: 'Tìm hoạt động' }).fill(`ho so ui ${name.split(' ').at(-1)}`);
    await dateFilter.fill(localDate(start - 86400000).slice(0, 10));
    await expect(pendingEntry).toHaveCount(0);
    await dateFilter.fill(localDate(start + 86400000).slice(0, 10));
    await expect(pendingEntry).toBeVisible();
    await reviewerPage.getByRole('button', { name: /^Thông báo:/ }).click();
    const notice = reviewerPage.locator('.notification-panel li').filter({ hasText: name });
    await notice.getByRole('link', { name: 'Có yêu cầu xét duyệt hoạt động' }).click();
    await expect(reviewerPage).toHaveURL(reviewUrl);
    await expect(reviewerPage.getByRole('heading', { name })).toBeVisible();
    await expect(reviewerPage.getByText('ke-hoach.pdf', { exact: true })).toHaveCount(0);
    const fileLink = reviewerPage.getByRole('link', { name: 'Xem kế hoạch hoạt động' });
    const preview = await officer.request.get((await fileLink.getAttribute('href'))!);
    expect(preview.headers()['content-disposition']).toMatch(/^inline/);
    const downloadLink = reviewerPage.getByRole('link', { name: 'Tải xuống kế hoạch hoạt động' });
    const download = await officer.request.get((await downloadLink.getAttribute('href'))!);
    expect(download.status()).toBe(200);
    expect(download.headers()['content-disposition']).toMatch(/^attachment/);
    expect(await download.body()).toEqual(plan);
    await expect(reviewerPage.getByText('Chưa đính kèm', { exact: true })).toBeVisible();
    await expect(reviewerPage.getByRole('link', { name: 'Xem công văn' })).toHaveCount(0);
    for (const width of [360, 768, 1440]) {
      await reviewerPage.setViewportSize({ width, height: 900 });
      expect(await reviewerPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    const reject = reviewerPage.getByRole('button', { name: 'Từ chối', exact: true });
    const rejectDialog = reviewerPage.getByRole('dialog', { name: 'Từ chối hồ sơ' });
    await expect(reviewerPage.getByLabel('Lý do từ chối')).not.toBeVisible();
    await reject.click();
    await rejectDialog.getByRole('button', { name: 'Đóng' }).click();
    await expect(rejectDialog).not.toBeVisible();
    await reject.click();
    const confirmRejection = rejectDialog.getByRole('button', { name: 'Xác nhận', exact: true });
    await confirmRejection.click();
    await expect(rejectDialog.getByRole('alert')).toHaveText('Nhập lý do từ chối.');
    await rejectDialog.getByLabel('Lý do từ chối').fill('Bổ sung kế hoạch tổ chức');
    await confirmRejection.click();
    await expect(rejectDialog).not.toBeVisible();
    const rejectedStatus = reviewerPage.getByText('Lần 1 · Từ chối');
    await expect(rejectedStatus.locator('time')).toHaveAttribute('datetime', /\S+/);
    await expect(reviewerPage.locator('.review-overview').getByText('Bổ sung kế hoạch tổ chức', { exact: true })).toBeVisible();
    await rejectedStatus.hover();
    await expect(rejectedStatus).toHaveCSS('text-decoration-line', 'underline');
    await expect(rejectedStatus).toHaveCSS('color', 'rgb(195, 63, 67)');
    const reviewerNavigation = reviewerPage.getByRole('navigation', { name: 'Điều hướng workspace' });
    const reviewTabs = reviewerPage.getByRole('navigation', { name: 'Các mục xét duyệt' });
    const openHistory = async () => {
      await reviewerNavigation.getByRole('link', { name: 'Xét duyệt', exact: true }).click();
      await reviewTabs.getByRole('link', { name: 'Lịch sử xét duyệt', exact: true }).click();
    };
    await openHistory();
    await expect(reviewerPage.getByRole('heading', { level: 1 })).toHaveText('Xét duyệt hoạt động');
    await expect(reviewTabs.getByRole('link')).toHaveText(['Chờ xét duyệt', 'Lịch sử xét duyệt']);
    await expect(reviewTabs.getByRole('link', { name: 'Lịch sử xét duyệt' })).toHaveAttribute('aria-current', 'page');
    const historyEntry = reviewerPage.getByRole('link', { name: new RegExp(name) });
    await filterToggle.click();
    const search = reviewerPage.getByRole('searchbox', { name: 'Tìm hoạt động' });
    const reviewKind = reviewerPage.getByRole('combobox', { name: 'Loại xét duyệt' });
    const reviewStatus = reviewerPage.getByRole('combobox', { name: 'Trạng thái duyệt' });
    await search.fill(`ho so ui ${name.split(' ').at(-1)}`);
    await expect(reviewKind).toHaveCount(0);
    await expect(historyEntry).toBeVisible();
    await expect(historyEntry.getByText('Công bố', { exact: true })).toHaveCount(0);
    await reviewStatus.selectOption('approved');
    await expect(reviewerPage.getByText('Không tìm thấy hồ sơ phù hợp.')).toBeVisible();
    await reviewStatus.selectOption('rejected');
    await expect(historyEntry).toBeVisible();
    await search.fill('Không trùng tên hồ sơ');
    await expect(historyEntry).toHaveCount(0);
    await search.clear();
    await expect(historyEntry).not.toContainText('Xem chi tiết');
    await expect(historyEntry.locator('time')).toHaveAttribute('datetime', /^\d{4}-/);
    await historyEntry.click();
    await expect(reviewerPage.getByRole('link', { name: 'Tải xuống kế hoạch hoạt động' })).toBeVisible();
    await openHistory();
    await reviewTabs.getByRole('link', { name: 'Chờ xét duyệt' }).click();
    await expect(reviewerPage.getByRole('link', { name: new RegExp(name) })).toHaveCount(0);
    await expect(reviewTabs.getByRole('link', { name: 'Chờ xét duyệt' })).toHaveAttribute('aria-current', 'page');
    await filterToggle.click();
    await expect(reviewerPage.getByRole('searchbox', { name: 'Tìm hoạt động' })).toBeVisible();
    await expect(dateFilter).toBeVisible();
    await page.reload();
    await expect(page.getByText('Bổ sung kế hoạch tổ chức')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Công bố', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: /^Thông báo:/ }).click();
    await expect(page.locator('.notification-panel li').filter({ hasText: name })
      .getByRole('link', { name: 'Hồ sơ hoạt động bị từ chối' })).toHaveAttribute('href', staffDetail);
    await page.keyboard.press('Escape');
    await page.goto('/system?view=activities');
    await expect(staffCard.getByRole('button', { name: 'Công bố', exact: true })).toBeDisabled();
    await staffCard.getByRole('link', { name, exact: true }).click();
    await page.getByRole('link', { name: 'Chỉnh sửa', exact: true }).click();
    await expect(page.getByLabel('Tên tệp kế hoạch')).toHaveValue('ke-hoach.pdf');
    await expect(page.getByRole('button', { name: 'Công bố', exact: true })).toHaveCount(0);
    await expect(submit).toBeDisabled();
    await page.getByRole('button', { name: 'Điểm danh', exact: true }).click();
    const configuration = page.locator('.attendance-configuration-grid');
    await configuration.getByRole('button', { name: 'Check-out', exact: true }).click();
    await expect(configuration.getByRole('group', { name: 'Bắt đầu' }).locator('.select-field select')).toHaveCount(2);
    await expect(configuration.locator('input[name="startAt"]')).toHaveValue(new Date(end).toISOString());
    await page.getByRole('button', { name: 'Tổng quan', exact: true }).click();
    const description = page.getByLabel('Mô tả', { exact: true });
    const originalDescription = await description.inputValue();
    await description.fill('Nội dung tạm');
    await expect(submit).toBeEnabled();
    await description.fill(originalDescription);
    await expect(submit).toBeDisabled();
    await description.fill('Kế hoạch đã bổ sung');
    await page.getByLabel('Chọn tệp công văn').setInputFiles({ name: 'cong-van.pdf', mimeType: 'application/pdf', buffer: plan });
    await page.getByRole('button', { name: 'Lịch và địa điểm' }).click();
    await expect(page.locator('input[name="startAt"]')).toHaveValue(new Date(start).toISOString());
    const resent = page.waitForResponse((response) =>
      new URL(response.url()).pathname === `/api/backend/activities/${id}` && response.request().method() === 'PATCH');
    await submit.click();
    await submitConfirmation.getByRole('button', { name: 'Xác nhận gửi' }).click();
    const { reviewId: secondReviewId } = await (await resent).json() as { reviewId: number };
    await expect(page).toHaveURL(staffDetail);
    await reviewerPage.goto(`/system?review=${secondReviewId}`);
    await expect(reviewerPage.getByText('cong-van.pdf', { exact: true })).toHaveCount(0);
    await expect(reviewerPage.getByRole('link', { name: 'Xem công văn' })).toHaveAttribute('href', /\/documents\/letter\?preview=1$/);
    await expect(reviewerPage.getByRole('link', { name: 'Tải xuống công văn' })).toHaveAttribute('download', 'cong-van.pdf');
    await reviewerPage.getByRole('button', { name: 'Duyệt', exact: true }).click();
    const approved = reviewerPage.getByRole('button', { name: /^Lần 2 · Đã duyệt/ });
    await expect(approved).toContainText('Lần 2 · Đã duyệt');
    await expect(approved.locator('time')).toHaveAttribute('datetime', /^\d{4}-/);
    const timestamp = await approved.locator('time').getAttribute('datetime');
    await reviewerPage.reload();
    await expect(approved.locator('time')).toHaveAttribute('datetime', timestamp!);
    const latestReviewUrl = reviewerPage.url();
    await openHistory();
    await expect(historyEntry).toHaveCount(1);
    await expect(historyEntry).toContainText('Lần gửi 2');
    await historyEntry.click();
    await expect(reviewerPage).toHaveURL(latestReviewUrl);
    await page.goto(reviewUrl);
    await expect(page).toHaveURL('/system?view=activities');
    await page.goto('/system?view=reviews');
    await expect(page).toHaveURL('/system?view=activities');
    await page.getByRole('searchbox', { name: 'Tìm kiếm' }).fill(name);
    const staffFilter = page.getByRole('combobox', { name: 'Trạng thái xét duyệt' });
    await staffFilter.selectOption('pending');
    await expect(staffCard).toHaveCount(0);
    await staffFilter.selectOption('approved');
    await expect(staffCard.getByRole('button', { name: 'Công bố', exact: true })).toBeEnabled();
    await staffCard.getByRole('link', { name, exact: true }).click();
    await expect(page).toHaveURL(staffDetail);
    await expect(page.getByRole('link', { name: 'Chỉnh sửa', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Gỡ', exact: true })).toBeDisabled();
    await page.getByRole('link', { name: 'Chỉnh sửa', exact: true }).click();
    const editorPublish = page.getByRole('button', { name: 'Công bố', exact: true });
    await expect(editorPublish).toBeEnabled();
    await page.getByLabel('Tên hoạt động').fill(`${name} đã sửa`);
    await expect(editorPublish).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Gửi xét duyệt', exact: true })).toBeEnabled();
    await page.getByLabel('Tên hoạt động').fill(name);
    await expect(editorPublish).toBeEnabled();
    await page.goto(staffDetail);
    await page.getByRole('button', { name: 'Công bố', exact: true }).click();
    const publish = page.getByRole('dialog', { name: 'Công bố hoạt động?' });
    await publish.getByRole('button', { name: 'Xác nhận công bố' }).click();
    await expect(publish.getByRole('list', { name: 'Thông báo thao tác' })).toContainText('Chọn đúng một Chủ toạ');
    const assignmentsSaved = await page.evaluate(async ({ activityId, actorId }) => {
      const endpoint = `/api/backend/activities/${activityId}`;
      const { name, revision } = await (await fetch(`${endpoint}/editor`)).json();
      return (await fetch(endpoint, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, revision, saveAssignments: true, assignments: [{ userId: actorId, name: 'Trưởng BTC', type: 'leader' }] }),
      })).ok;
    }, { activityId: id, actorId: principal.id });
    expect(assignmentsSaved).toBe(true);
    const publishEndpoint = `**/api/backend/activities/${id}`;
    await page.route(publishEndpoint, (route) => route.fulfill({
      status: 400, json: { message: 'Hoạt động đã đến giờ bắt đầu và hết hạn công bố.' },
    }), { times: 1 });
    await publish.getByRole('button', { name: 'Xác nhận công bố' }).click();
    await expect(publish.getByRole('list', { name: 'Thông báo thao tác' })).toContainText('Hoạt động đã đến giờ bắt đầu và hết hạn công bố.');
    await expect(publish).toBeVisible();
    await publish.getByRole('button', { name: 'Xác nhận công bố' }).click();
    await expect(page).toHaveURL('/system?view=activities&group=upcoming');
    await page.getByRole('button', { name: 'Xét duyệt', exact: true }).click();
    await expect(staffCard.getByText('Đã duyệt', { exact: true })).toBeVisible();
    await expect(staffCard.getByRole('button', { name: 'Công bố', exact: true })).toHaveCount(0);
    await expect(staffCard.getByRole('button', { name: 'Đã công bố', exact: true })).toBeDisabled();
    await approved.click();
    const attempts = reviewerPage.getByRole('dialog');
    const day = (value: number) => new Intl.DateTimeFormat('en-GB', { dateStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(value);
    const started = day(start), ended = day(end);
    await expect(attempts.getByRole('heading')).toHaveText(`${name} [${started}${started === ended ? '' : ` - ${ended}`}]`);
    await expect(attempts.getByRole('listitem')).toHaveCount(2);
    await expect(attempts.getByRole('link')).toHaveCount(0);
    await expect(attempts.getByRole('button')).toHaveCount(1);
    await attempts.getByText('Lần gửi 1', { exact: true }).click();
    await expect(attempts).toBeVisible();
    await expect(reviewerPage).toHaveURL(latestReviewUrl);
    await attempts.getByRole('button', { name: 'Đóng', exact: true }).click();
    await expect(attempts).not.toBeVisible();
    await expect(reviewerPage).toHaveURL(latestReviewUrl);
  } finally { await officer.close(); }
});
