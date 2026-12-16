import { expect, test } from '@playwright/test';

test('public grids preserve the ten activity limit and cursor pages across hash navigation', async ({ page }, info) => {
  const cursors: (string | null)[] = [];
  let reads = 0;
  await page.clock.setFixedTime(new Date('2026-12-10T00:00:00Z'));
  const startAt = '2026-12-18T02:00:00.000Z';
  await page.route('**/api/backend/activities', route => {
    reads++;
    return route.fulfill({ json: { items: Array.from({ length: 10 }, (_, i) => ({
      id: i + 1, name: `Hoạt động kiểm thử ${i + 1}`, status: 'published', startAt,
      endAt: '2026-12-18T04:30:00.000Z', scopeLabel: 'Toàn trường', points: 8, registrations: 12, capacity: 30,
      location: i ? 'Hội trường' : 'Thư viện', imageUrl: i ? null : '/images/ute-banner.png',
    })) } });
  });
  await page.route('**/api/backend/posts/public*', route => {
    const cursor = new URL(route.request().url()).searchParams.get('cursor');
    cursors.push(cursor);
    return route.fulfill({ json: { items: Array.from({ length: cursor ? 2 : 10 }, (_, i) => ({
      id: i + (cursor ? 11 : 1), title: `Bản tin ${i + (cursor ? 11 : 1)}`,
      author: 'CM UTE', publishedAt: startAt, editedAt: null, html: '<p>Nội dung kiểm thử</p>',
    })), nextCursor: cursor ? null : 'page2' } });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const activities = page.getByRole('region', { name: 'Danh sách hoạt động cộng đồng' });
  const news = page.getByRole('region', { name: 'Danh sách tin tức' });
  const articles = page.getByRole('article');
  const switcher = page.getByRole('group', { name: 'Chọn nội dung' });
  await expect(articles).toHaveCount(10);
  await expect(news).toBeHidden();
  await expect(page.getByText('Hoạt động nổi bật')).toHaveCount(0);
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  const registration = activities.getByRole('link', { name: 'Tham gia ngay', exact: true });
  await expect(registration).toHaveCount(10);
  await expect(registration.first()).toHaveAttribute('href', '/login');
  for (const [width, count, theme] of [[1440, 2, 'light'], [768, 2, 'dark'], [320, 1, 'eye-care']] as const) {
    await page.setViewportSize({ width, height: 900 });
    if (theme !== 'light') {
      await page.getByRole('button', { name: /^Giao diện:/ }).click();
      await page.getByRole('menuitemradio', { name: theme === 'dark' ? 'Tối' : 'Dịu mắt' }).click();
    }
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect.poll(() => activities.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(count);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator('main img').first().evaluate(image => (image as HTMLImageElement).decode());
    if (process.env.CM_NO_SCREENSHOTS !== '1') await page.screenshot({ path: info.outputPath(`portal-${width}.png`) });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await articles.nth(8).scrollIntoViewIfNeeded();
  await page.keyboard.press('End');
  await expect(articles).toHaveCount(10);
  await expect(page.getByRole('banner').getByRole('link', { name: 'CM UTE — Trang chủ' })).toHaveText('CM UTE');
  await expect(page.getByText('Tìm và lọc hoạt động')).toHaveCount(0);
  await expect(activities.getByRole('heading', { name: 'Hoạt động kiểm thử 10', exact: true })).toHaveCount(1);
  const library = articles.filter({ hasText: 'Thư viện' });
  await expect(library).toHaveCount(1);
  await expect(activities.getByRole('button', { name: 'Chi tiết' })).toHaveCount(0);
  await expect(library.getByText('Toàn trường', { exact: true })).toBeVisible();
  await expect(library).not.toContainText('Phạm vi:');
  await expect(library.locator('time')).toHaveText('18/12/2026 09:00 — 11:30');
  await expect(library).toContainText('Thư viện');
  await expect(library.getByRole('progressbar')).toHaveAttribute('value', '12');
  await expect(library).toContainText('12/30 chỗ');
  await expect(library.getByText('+8 điểm', { exact: true })).toBeVisible();
  await expect(page.getByRole('banner').getByRole('navigation')).toHaveCount(0);
  await switcher.getByText('Tin tức').click();
  await expect(page).toHaveURL(/#tin-tuc$/);
  await expect(news).toBeVisible();
  await expect(activities).toBeHidden();
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  for (const [width, columns] of [[320, 1], [768, 2], [1440, 3]]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => articles.first().evaluate(el => getComputedStyle(el.parentElement!).gridTemplateColumns.split(' ').length)).toBe(columns);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.getByRole('button', { name: 'Xem thêm' }).click();
  await expect(articles).toHaveCount(12);
  await articles.first().getByText('Đọc thêm').click();
  await expect(articles.first()).toContainText('Nội dung kiểm thử');
  await switcher.getByText('Hoạt động').click();
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  await expect(articles).toHaveCount(10);
  await page.goBack();
  await expect(articles).toHaveCount(12);
  expect(cursors).toEqual([null, 'page2']);
  expect(reads).toBe(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Mở menu' }).click();
  const menu = page.getByRole('navigation', { name: 'Điều hướng di động' });
  await expect(menu.getByRole('link')).toHaveText(['Trang chủ', 'Tin tức', 'Hoạt động', 'Liên hệ']);
  await menu.getByText('Liên hệ').click();
  await expect(page.getByRole('contentinfo')).toBeInViewport();
  await switcher.getByText('Hoạt động').click();
  await registration.first().click();
  await expect(page).toHaveURL('/login');
});

test('public feeds retry independently and show empty states', async ({ page }) => {
  await page.route('**/api/backend/activities', route => route.fulfill({ json: { items: [] } }));
  await page.route('**/api/backend/posts/public*', route => route.fulfill({ json: { items: [], nextCursor: null } }));
  await page.route('**/api/backend/posts/public*', route => route.fulfill({ status: 503 }), { times: 1 });
  await page.goto('/#tin-tuc');
  await expect(page.getByRole('region', { name: 'Danh sách tin tức' }).getByRole('alert')).toContainText('Không thể tải bài đăng');
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(page.getByText('Chưa có bài đăng')).toBeVisible();
  await page.getByRole('group', { name: 'Chọn nội dung' }).getByText('Hoạt động').click();
  await expect(page.getByText('Chưa có hoạt động công khai.')).toBeVisible();
});

test('a new first activity displaces the tenth on the next load', async ({ page }) => {
  let newest = 11;
  await page.route('**/api/backend/activities', route => route.fulfill({ json: {
    items: Array.from({ length: 11 }, (_, index) => ({
      id: newest - index, name: 'Sự kiện ' + (newest - index), status: 'published',
      startAt: new Date(Date.UTC(2026, 11, newest - index)).toISOString(), location: null,
    })),
  } }));
  await page.goto('/#hoat-dong');
  const titles = page.locator('#activities-panel article h3');
  await expect(titles).toHaveCount(10);
  await expect(titles.last()).toHaveText('Sự kiện 2');
  newest++;
  await page.reload();
  await expect(titles).toHaveCount(10);
  await expect(titles.first()).toHaveText('Sự kiện 12');
  await expect(titles.last()).toHaveText('Sự kiện 3');
  await expect(page.getByText('Sự kiện 2', { exact: true })).toHaveCount(0);
});

test('guest cards show scope and totals and only open activities link to login', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-17T00:00:00Z') });
  const base = {
    startAt: '2026-12-18T00:30:00Z', endAt: '2026-12-19T04:30:00Z',
    location: '48 Cao Thắng', locationNote: 'Hội trường A', scopeLabel: 'Khoa Công nghệ số',
    points: 0, registrations: 0, capacity: 30, status: 'published',
  };
  const items = [{}, { status: 'completed' }, { status: 'pending' }, { status: 'progress' },
    { status: 'cancelled' }, { registrations: 30 }, { endAt: null },
    { scopeLabel: 'Khóa 22', startAt: '2026-12-10T01:00:00Z', endAt: '2026-12-10T02:00:00Z' }]
    .map((changes, id) => ({ ...base, ...changes, id: id + 1, name: 'Hoạt động ' + id }));
  await page.route('**/api/backend/activities', route => route.fulfill({ json: { items } }));
  await page.goto('/');
  const cards = page.locator('#activities-panel article');
  await expect(cards).toHaveCount(items.length);
  await expect(cards.first()).toContainText('Khoa Công nghệ số');
  await expect(cards.last()).toContainText('Khóa 22');
  await expect(cards.first()).toContainText('Hội trường A — 48 Cao Thắng');
  await expect(cards.first()).toContainText('18/12/2026 07:30 — 19/12/2026 11:30');
  await expect(cards.first()).toContainText('0/30 chỗ');
  await expect(cards.first().getByText('0 điểm', { exact: true })).toBeVisible();
  const join = cards.getByRole('link', { name: 'Tham gia ngay' });
  await expect(join).toHaveCount(1);
  await expect(cards.first().getByRole('link', { name: 'Tham gia ngay' })).toHaveAttribute('href', '/login');
  await expect(cards.first().getByRole('link', { name: 'Hoạt động 0' })).toHaveAttribute('href', '/login');
  await page.clock.fastForward(3 * 86400000);
  await expect(join).toHaveCount(0);
});

test('guest opens a card by its surface or keyboard and can still preview its image', async ({ page }) => {
  await page.route('**/api/backend/activities', route => route.fulfill({ json: { items: [{
    id: 23, name: 'Ngày hội', status: 'progress', scopeLabel: 'Toàn trường',
    imageUrl: '/images/ute-banner.png', location: 'Hội trường A',
  }] } }));
  await page.goto('/');
  const card = page.locator('#activities-panel article');
  await card.getByRole('button', { name: 'Xem ảnh minh họa' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await card.click({ position: { x: 30, y: 40 } });
  await expect(page).toHaveURL('/login');
  await page.goto('/');
  await card.getByRole('link', { name: 'Ngày hội' }).press('Enter');
  await expect(page).toHaveURL('/login');
});
