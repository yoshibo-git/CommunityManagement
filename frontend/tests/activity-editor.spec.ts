import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const fixturePassword = 'Review-fixtures-only-28';
const plan = Buffer.from('%PDF-1.4\n%%EOF');
const localDate = (at: number) => new Date(at + 7 * 3600000).toISOString().slice(0, 16);

async function login(page: Page, username: string) {
  await page.goto('/login');
  await page.getByLabel('Mã số định danh').fill(username);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(fixturePassword);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL('/');
}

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
  await page.goto('/system?view=activities&editor=new');
  const submit = page.getByRole('button', { name: 'Gửi xét duyệt', exact: true });
  await expect(page.getByRole('button', { name: 'Công bố', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Nháp', exact: true })).toHaveCount(0);
  await page.getByLabel('Tên hoạt động', { exact: true }).fill(name);
  await page.getByLabel('Phạm vi tham gia').selectOption('khoa');
  await page.getByLabel('Khoa', { exact: true }).selectOption('A');
  await submit.click();
  await expect(page.getByText('Đính kèm kế hoạch hoạt động để gửi xét duyệt.')).toBeVisible();
  await page.locator('input[type=file][accept=".pdf,.xls,.xlsx"]').last().setInputFiles({
    name: 'ke-hoach.pdf', mimeType: 'application/pdf', buffer: plan,
  });
  await page.getByRole('button', { name: 'Lịch và địa điểm', exact: true }).click();
  await page.locator('#activity-start').fill(localDate(Date.now() + 9 * 86400000));
  await page.locator('#activity-end').fill(localDate(Date.now() + 9 * 86400000 + 3600000));
  await page.getByLabel('Địa điểm', { exact: true }).fill('Cơ sở kiểm thử');
  await page.getByRole('list', { name: 'Địa điểm tìm thấy' }).getByRole('button', { name: /Cơ sở kiểm thử/ }).click();
  await expect(page.getByRole('button', { name: 'Bỏ ghim', exact: true })).toBeEnabled();
  await submit.click();
  await expect(page).toHaveURL(/\/system\?review=\d+$/);
  const reviewUrl = page.url();
  const officer = await browser.newContext({ baseURL: new URL(reviewUrl).origin });
  try {
    const reviewerPage = await officer.newPage();
    await login(reviewerPage, 'facultyA');
    await reviewerPage.getByRole('button', { name: /^Thông báo:/ }).click();
    const notice = reviewerPage.locator('.notification-panel li').filter({ hasText: name });
    await notice.getByRole('link', { name: 'Có yêu cầu xét duyệt hoạt động' }).click();
    await expect(reviewerPage).toHaveURL(reviewUrl);
    await expect(reviewerPage.getByRole('heading', { name })).toBeVisible();
    const fileLink = reviewerPage.getByRole('link', { name: 'Xem hoặc tải kế hoạch' });
    const download = await officer.request.get((await fileLink.getAttribute('href'))!);
    expect(download.status()).toBe(200);
    expect(await download.body()).toEqual(plan);
    await expect(reviewerPage.getByRole('link', { name: 'Xem hoặc tải công văn' })).toHaveCount(0);
    for (const width of [360, 768, 1440]) {
      await reviewerPage.setViewportSize({ width, height: 900 });
      expect(await reviewerPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await reviewerPage.getByRole('button', { name: 'Từ chối', exact: true }).click();
    await expect(reviewerPage.getByRole('alert').filter({ hasText: 'Nhập lý do từ chối.' })).toBeVisible();
    await reviewerPage.getByLabel('Lý do từ chối').fill('Bổ sung kế hoạch tổ chức');
    await reviewerPage.getByRole('button', { name: 'Từ chối', exact: true }).click();
    await expect(reviewerPage.getByText('Lần 1 · Từ chối')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Bổ sung kế hoạch tổ chức')).toBeVisible();
  } finally { await officer.close(); }
});
