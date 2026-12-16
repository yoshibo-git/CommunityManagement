import { expect, test } from '@playwright/test';

test('proposal section links preserve entered values and focus the requested group', async ({ page }) => {
  await page.goto('/proposals');
  const organization = page.locator('#organizationName');
  await organization.fill('Đơn vị kiểm thử');
  const index = page.getByRole('navigation', { name: 'Các phần của đề xuất' });
  await index.getByRole('link', { name: /Kế hoạch và xác nhận/ }).click();
  await expect(page.locator('#ke-hoach')).toBeFocused();
  await index.getByRole('link', { name: /Thông tin đơn vị/ }).click();
  await expect(organization).toHaveValue('Đơn vị kiểm thử');
});

test('forgot password shows the shared maintenance toast', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Quên mật khẩu?' }).click();
  const stack = page.getByRole('list', { name: 'Thông báo thao tác' });
  await expect(stack).toContainText('Hệ thống đang cập nhật. Vui lòng thử lại sau.');
  await expect(stack).toContainText('Thông tin');
  const bounds = await stack.boundingBox();
  expect(bounds?.y).toBe(16);
  expect(bounds!.x + bounds!.width).toBe(await page.evaluate(() => document.documentElement.clientWidth - 16));
  await stack.getByRole('button', { name: /^Đóng thông báo/ }).click();
  await expect(stack).toHaveCount(0);
  await expect(page).toHaveURL('/login');
});

const widths = [320, 375, 390, 768, 1024, 1280, 1440, 1920];
const pages = [
  { path: '/', title: 'Hoạt động cộng đồng UTE', name: 'home' },
  { path: '/login', title: 'Đăng nhập', name: 'login' },
  { path: '/proposals', title: 'Cùng xây dựng hoạt động ý nghĩa', name: 'proposals' },
];

for (const route of pages) {
  test(`${route.name}: responsive layout and unavailable state`, async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      const response = await page.goto(route.path);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(route.title);
      if (route.name === 'proposals') await expect(page.getByLabel('Tệp kế hoạch hoạt động')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      if (route.name === 'proposals') {
        expect(await page.locator('.form-grid').first().evaluate((grid) => {
          const columns = getComputedStyle(grid).gridTemplateColumns.split(' ');
          return columns.length === 1 || columns.every((column) => parseFloat(column) >= 280);
        })).toBe(true);
      }
      if (width === 390 || width === 1440) {
        await page.screenshot({ path: testInfo.outputPath(`${route.name}-${width}.png`), fullPage: true });
      }
    }
    expect(errors).toEqual([]);
  });
}

test('header links navigate to login and proposals on desktop', async ({ page }) => {
  const sessionRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/backend/auth/session') sessionRequests.push(request.url());
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('banner').getByRole('link', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL('/login');
  await expect(page.getByRole('banner')).toHaveCount(0);
  await expect(page.getByRole('contentinfo')).toHaveCount(0);
  const recovery = page.getByRole('button', { name: 'Quên mật khẩu?' });
  await expect(recovery).toHaveCSS('text-decoration-line', 'none');
  const background = await recovery.evaluate((button) => getComputedStyle(button).backgroundColor);
  const submit = page.getByRole('button', { name: 'Đăng nhập', exact: true });
  const home = page.getByRole('link', { name: 'Quay về trang chủ' });
  await expect(recovery).toHaveCSS('font-size', await submit.evaluate(button => getComputedStyle(button).fontSize));
  await expect(submit.locator('svg')).toHaveCount(0);
  await expect(home.locator('svg')).toHaveCount(1);
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('Đăng nhập - Sử dụng tài khoản do nhà trường cấp');
  await expect(recovery).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  expect((await recovery.boundingBox())!.y).toBeGreaterThan((await submit.boundingBox())!.y);
  const family = await page.locator('body').evaluate(body => getComputedStyle(body).fontFamily);
  await expect(heading).toHaveCSS('font-family', family);
  for (const input of ['#username', '#password']) {
    await expect(page.locator(input)).toHaveCSS('font-family', family);
    expect(await page.locator(input).evaluate(field => getComputedStyle(field, '::placeholder').fontFamily)).toBe(family);
  }
  await recovery.hover();
  await expect(recovery).toHaveCSS('background-color', background);
  await expect(recovery).not.toHaveCSS('box-shadow', 'none');
  await expect(recovery).toHaveCSS('text-decoration-line', 'none');
  await page.getByRole('link', { name: 'Quay về trang chủ' }).click();
  await expect(page).toHaveURL('/');
  await page.getByRole('banner').getByRole('link', { name: 'Đề xuất hoạt động', exact: true }).click();
  await expect(page).toHaveURL('/proposals');
  await page.goto('/system');
  await expect(page).toHaveURL('/login');
  expect(sessionRequests).toEqual([]);
});

test('mobile menu traps focus, closes on Escape and navigation, and preserves form input', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/proposals');
  await page.getByLabel('Tên đơn vị').fill('Đơn vị cộng đồng');
  const trigger = page.getByRole('button', { name: 'Mở menu' });
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('dialog') !== null)).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await expect(page.getByLabel('Tên đơn vị')).toHaveValue('Đơn vị cộng đồng');
  await trigger.click();
  await dialog.getByRole('link', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL('/login');
  await expect(dialog).not.toBeVisible();
});


test('login does not remember account credentials after success', async ({ page }) => {
  const user = { id: 42, role: 'student' };
  await page.route('**/api/backend/auth/session', route => route.fulfill({ json: user }));
  await page.route('**/api/backend/auth/login/password', route => route.fulfill({ json: user }));
  await page.goto('/login');
  const remember = page.getByLabel('Ghi nhớ tài khoản');
  const username = page.getByLabel('Mã số định danh');
  const password = page.getByLabel('Mật khẩu', { exact: true });
  await expect(remember).toHaveCount(0);
  await username.fill('test-student');
  await password.fill('test-only-password');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL('/');
  await page.goto('/login');
  await expect(username).toHaveValue('');
  await expect(password).toHaveValue('');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('test-student');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('test-only-password');
  await page.reload();
  await expect(username).toHaveValue('');
  await expect(remember).toHaveCount(0);
});

test('password visibility works before typing, after blur/refocus and with the keyboard', async ({ page }, testInfo) => {
  await page.goto('/login');
  const password = page.getByLabel('Mật khẩu', { exact: true });
  const toggle = page.locator('.password-input button');
  await expect(toggle).toHaveCount(1);
  await toggle.click();
  await expect(password).toHaveAttribute('type', 'text');
  await expect(toggle).toHaveAccessibleName('Ẩn mật khẩu');
  await toggle.click();
  await page.reload();
  await password.pressSequentially('test-password');
  await expect(password).toHaveAttribute('type', 'password');
  await page.locator('.password-input').screenshot({ path: testInfo.outputPath('password-control.png') });
  for (let i = 0; i < 3; i++) {
    await page.getByRole('heading', { level: 1 }).click();
    await password.click();
    await toggle.click();
    await expect(password).toHaveAttribute('type', 'text');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await toggle.click();
    await expect(password).toHaveAttribute('type', 'password');
    await expect(password).toHaveValue('test-password');
  }
  await password.focus();
  await page.keyboard.press('Tab');
  await expect(toggle).toBeFocused();
  await page.keyboard.press('Space');
  await expect(password).toHaveAttribute('type', 'text');
  await page.keyboard.press('Enter');
  await expect(password).toHaveAttribute('type', 'password');
});

test('proposal rejects a past local time under the date controls before upload', async ({ page }) => {
  let requests = 0;
  await page.route('**/api/backend/proposals/public', route => {
    requests++;
    return route.fulfill({ json: { received: true } });
  });
  await page.goto('/proposals');
  await page.getByLabel('Tên đơn vị').fill('Đơn vị kiểm thử');
  await page.getByLabel('Tên hoạt động').fill('Hoạt động kiểm thử');
  const schedule = page.getByRole('group', { name: 'Thời gian dự kiến' });
  const date = schedule.getByLabel('Ngày');
  await date.fill('2000-01-01');
  await schedule.getByLabel('Giờ').selectOption('12');
  await schedule.getByLabel('Phút').selectOption('00');
  await expect(page.getByText('PDF, XLS, XLSX · Tối đa 5 MB')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Tải mẫu kế hoạch' })).toHaveAttribute('href', '/api/activity-plan-template');
  await page.getByLabel('Tệp kế hoạch hoạt động').setInputFiles({ name: 'lich.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('test') });
  await expect(page.getByText('lich.xlsx', { exact: true })).toBeVisible();
  await page.getByLabel('Tôi xác nhận').check();
  await expect(schedule.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Gửi đề xuất' }).click();
  await expect(schedule.getByRole('alert')).toHaveText('Thời gian dự kiến phải nằm trong tương lai.');
  await expect(date).toBeFocused();
  await expect(date).toHaveAttribute('aria-invalid', 'true');
  expect(requests).toBe(0);
  await date.fill('2099-01-01');
  await expect(schedule.getByRole('alert')).toHaveCount(0);
  await expect(page.getByText('lich.xlsx', { exact: true })).toBeVisible();
});

test('proposal form submits a plan and confirmation without a scope', async ({ page }) => {
  await page.route('**/api/backend/proposals/public', async (route) => {
    const body = route.request().postData() ?? '';
    expect(body).toContain('name="confirmation"');
    expect(body).toContain('filename="ke-hoach.pdf"');
    expect(body).not.toContain('name="scope"');
    await route.fulfill({ status: 201, json: { received: true } });
  });
  await page.goto('/proposals');
  for (const label of ['Tên đơn vị', 'Loại đơn vị', 'Người liên hệ', 'Số điện thoại', 'Email liên hệ', 'Tên hoạt động', 'Mô tả hoạt động', 'Địa điểm dự kiến']) {
    await expect(page.getByLabel(label)).toBeVisible();
  }
  const schedule = page.getByRole('group', { name: 'Thời gian dự kiến' });
  await expect(schedule.getByLabel('Phút').locator('option')).toHaveText(['—', '00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55']);
  await schedule.getByLabel('Ngày').fill('2030-12-02');
  await schedule.getByLabel('Giờ').selectOption('00');
  await expect(page.locator('[name="proposedAt"]')).toHaveValue('invalid');
  await schedule.getByLabel('Phút').selectOption('05');
  await expect(page.locator('[name="proposedAt"]')).toHaveValue('2030-12-01T17:05:00.000Z');
  await page.getByLabel('Tên đơn vị').fill('Tên đơn vị rất dài '.repeat(10));
  await page.getByLabel('Tên hoạt động').fill('Hoạt động cộng đồng');
  await page.getByLabel('Tôi xác nhận').check();
  await page.getByLabel('Tệp kế hoạch hoạt động').setInputFiles({ name: 'ke-hoach.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await page.getByRole('button', { name: 'Gửi đề xuất', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã tiếp nhận đề xuất' })).toBeVisible();
});

test('keyboard skip link, reduced motion and narrow reflow remain usable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Chuyển đến nội dung chính' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe('auto');
  for (const route of pages) {
    await page.goto(route.path);
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), route.path).toBe(true);
  }
});

test('development preview cannot be opened in production', async ({ page }) => {
  await page.goto('/preview/user');
  await expect(page.getByRole('heading', { name: 'Trang bạn tìm hiện không tồn tại' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Chức năng Người dùng cuối' })).toHaveCount(0);
  await page.goto('/login');
  await expect(page.getByRole('link', { name: 'Xem trước giao diện Người dùng cuối' })).toHaveCount(0);
});

for (const [step, title] of [
  ['face_verification_required', 'Xác thực khuôn mặt'],
  ['face_enrollment_required', 'Đăng ký khuôn mặt'],
] as const) {
  test(`login dialog: ${step}`, async ({ page }) => {
    await page.setViewportSize({ width: step === 'face_verification_required' ? 320 : 1440, height: 680 });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', { value: {
        getUserMedia: async () => { throw new DOMException('Blocked', 'NotAllowedError'); },
      } });
    });
    await page.route('**/api/backend/auth/login/password', route => route.fulfill({ json: { step, ticket: 'isolated-test' } }));
    await page.goto('/login');
    await page.getByLabel('Mã số định danh').fill('student-test');
    const password = page.locator('#password');
    await password.fill('test-only');
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: title });
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL('/login');
    await expect(page.locator('form[aria-label="Đăng nhập"]')).toBeVisible();
    await expect(password).toHaveValue('');
    expect(await dialog.evaluate(el => el.matches(':modal') && el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(dialog.getByRole('button', { name: 'Quay về đăng nhập' })).toHaveCount(0);
    const camera = dialog.getByRole('button', { name: 'Mở camera' });
    expect(await camera.evaluate(button => Math.abs(button.getBoundingClientRect().width - button.parentElement!.clientWidth) < 1)).toBe(true);
    await camera.click();
    await expect(dialog.getByRole('list')).toContainText('Camera bị chặn');
    await expect(dialog.getByRole('button', { name: 'Thử mở lại camera' })).toBeEnabled();
    if (step === 'face_verification_required') await page.keyboard.press('Escape');
    else await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(password).toBeFocused();
    await expect(page.getByLabel('Mã số định danh')).toHaveValue('student-test');
  });
}
