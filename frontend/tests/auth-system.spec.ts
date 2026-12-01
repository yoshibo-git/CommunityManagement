import { expect, test } from '@playwright/test';

const password = process.env.TEST_ACCOUNT_PASSWORD;
test.beforeAll(() => { expect(password, 'TEST_ACCOUNT_PASSWORD is required').toBeTruthy(); });

for (const account of [
  { username: 'sinhvien1', name: 'Sinh viên 1', role: 'sinh_vien' },
  { username: 'canbo1', name: 'Cán bộ 1', role: 'staff' },
  { username: 'admin1', name: 'Quản trị viên', role: 'admin' },
]) {
  test(`${account.role}: account navigation retains public header/footer and exposes correct tabs`, async ({ page, context }, testInfo) => {
    await page.goto('/login');
    await page.getByLabel('Mã số định danh').fill(account.username);
    await page.getByLabel('Mật khẩu', { exact: true }).fill(password!);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page).toHaveURL(account.role === 'admin' ? '/system' : '/');
    await page.goto('/');
    const trigger = page.getByRole('banner').getByRole('button', { name: account.name, exact: true });
    const bell = page.getByRole('banner').getByRole('button', { name: /^Thông báo:/ });
    await expect(bell).toBeVisible();
    const bellBox = await bell.boundingBox(), accountBox = await trigger.boundingBox();
    expect(bellBox!.x + bellBox!.width).toBeLessThanOrEqual(accountBox!.x);
    await bell.click(); await expect(page.getByRole('region', { name: 'Thông báo', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await trigger.click();
    const menu = page.getByRole('navigation', { name: 'Tài khoản', exact: true });
    const menuLinkCount = account.role === 'admin' ? 1 : 2;
    await expect(menu.getByRole('link')).toHaveCount(menuLinkCount);
    await expect(menu.locator('svg')).toHaveCount(menuLinkCount + 1);
    const profileLink = menu.getByRole('link', { name: 'Hồ sơ', exact: true });
    await expect(menu.getByRole('link', { name: 'Xét duyệt hoạt động' })).toHaveCount(0);
    const destination = account.role === 'admin' ? 'Danh mục' : 'Hoạt động';
    await expect(menu.getByRole('link', { name: destination, exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).not.toBeVisible(); await expect(trigger).toBeFocused();
    await trigger.click();
    await page.getByRole('heading', { level: 1 }).click();
    await expect(menu).not.toBeVisible();
    await trigger.click(); await menu.getByRole('link', { name: destination, exact: true }).click();
    await expect(page.getByRole('banner')).toBeVisible(); await expect(page.getByRole('contentinfo')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(destination);
    await expect(page.getByRole('link', { name: 'Đề xuất hoạt động', exact: true })).toHaveCount(0);
    if (account.role === 'admin') {
      const accountTabs = page.getByRole('group', { name: 'Nhóm tài khoản' });
      await expect(accountTabs.getByRole('button')).toHaveText(['Sinh viên', 'Quản lý', 'Chuyên môn', 'Chức năng']);
      await expect(accountTabs.getByRole('button', { name: 'Sinh viên', pressed: true })).toBeVisible();
      await expect(page.getByRole('cell', { name: 'sinhvien1', exact: true })).toBeVisible();
      await expect(page.getByRole('cell', { name: 'canbo1', exact: true })).toHaveCount(0);
      await expect(page.getByRole('cell', { name: 'admin1', exact: true })).toHaveCount(0);
      for (const [label, role] of [['Chuyên môn', 'can_bo_khoa'], ['Chức năng', 'can_bo_chuc_nang'], ['Quản lý', 'staff']]) {
        const response = page.waitForResponse((candidate) => {
          const url = new URL(candidate.url());
          return url.pathname === '/api/backend/users' && url.searchParams.get('role') === role && url.searchParams.get('page') === '1';
        });
        await accountTabs.getByRole('button', { name: label, exact: true }).click();
        expect((await response).ok()).toBeTruthy();
        await expect(accountTabs.getByRole('button', { name: label, pressed: true })).toBeVisible();
      }
      const accountsTable = page.getByRole('region', { name: 'Danh sách tài khoản' });
      await expect(accountsTable.getByRole('columnheader')).toHaveText(['Mã số định danh', 'Họ và tên', 'Email', 'Trạng thái', 'Thao tác']);
      await accountsTable.getByRole('button', { name: 'canbo1', exact: true }).click();
      const accountDetail = page.getByRole('dialog', { name: 'Chi tiết tài khoản' });
      await expect(accountDetail.locator('dt')).toHaveText(['Mã số định danh', 'Họ và tên', 'Email', 'Số điện thoại', 'Khoa', 'Vai trò', 'Khóa học', 'Trạng thái']);
      await accountDetail.getByRole('button', { name: 'Chỉnh sửa', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Chỉnh sửa tài khoản' }).getByLabel('Số điện thoại')).toBeVisible();
      await page.getByRole('button', { name: 'Hủy', exact: true }).click();
      await accountDetail.getByRole('button', { name: 'Đóng', exact: true }).click();
      await expect(page.getByRole('navigation', { name: 'Các mục hoạt động' })).toHaveCount(0);
      const categories = page.getByRole('group', { name: 'Danh mục quản trị' });
      await expect(categories.getByRole('button')).toHaveText(['Tài khoản', 'Phòng ban', 'Điểm hoạt động']);
      await expect(page.getByRole('combobox', { name: 'Khoa', exact: true })).toBeVisible();
      await expect(page.getByRole('combobox', { name: 'Khóa học', exact: true })).toBeVisible();
      await expect(page.getByRole('combobox', { name: 'Vai trò' })).toHaveCount(0);
      await page.getByRole('searchbox', { name: 'Tìm tài khoản' }).fill('canbo1');
      await expect(page.getByRole('cell', { name: 'sinhvien1', exact: true })).toHaveCount(0);
      await expect(page.getByRole('cell', { name: 'canbo1', exact: true })).toBeVisible();
      const filter = page.getByRole('combobox', { name: 'Trạng thái', exact: true });
      const filtered = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === '/api/backend/users' && url.searchParams.get('status') === 'locked' &&
          url.searchParams.get('role') === 'staff' && url.searchParams.get('search') === 'canbo1';
      });
      await filter.selectOption('locked');
      expect((await filtered).ok()).toBeTruthy();
      await expect(page.getByText('Không tìm thấy tài khoản phù hợp.')).toBeVisible();
      await accountTabs.locator('..').getByRole('link', { name: 'Tạo tài khoản', exact: true }).click();
      await expect(page).toHaveURL('/system?view=accounts&action=create');
      await expect(page.getByRole('heading', { name: 'Tạo tài khoản', exact: true })).toBeVisible();
      await expect(page.getByRole('dialog', { name: 'Tạo tài khoản' })).toHaveCount(0);
      const create = page.getByRole('main');
      await expect(create.getByLabel('Mật khẩu tạm')).toHaveCount(0);
      await expect(create.getByRole('link', { name: 'Quay lại danh sách tài khoản' }).locator('svg')).toHaveCount(1);
      await expect(create.getByRole('region', { name: 'Quản lý tài khoản' })).toBeVisible();
      const uploads = create.getByRole('region', { name: 'Danh sách tải lên' });
      await uploads.getByRole('button', { name: 'Hướng dẫn', exact: true }).click();
      const guide = uploads.getByRole('dialog', { name: 'Hướng dẫn' });
      await expect(guide).not.toContainText('mau_du_lieu_tai_khoan.xlsx');
      const download = page.waitForEvent('download');
      await guide.getByRole('link', { name: 'Mẫu tài khoản', exact: true }).click();
      const template = await download;
      expect(template.suggestedFilename()).toBe('mau_du_lieu_tai_khoan.xlsx');
      expect(await template.failure()).toBeNull();
      await expect(guide).toContainText('Tối đa 250 tài khoản và 5 MiB mỗi tệp');
      await expect(guide).toContainText('PDF tối đa 50 trang');
      await guide.getByRole('button', { name: 'Đóng', exact: true }).click();
      await expect(guide).not.toBeVisible();
      await expect(uploads.getByRole('button', { name: 'Tải lên', exact: true })).toBeVisible();
      const checkFile = uploads.getByRole('button', { name: 'Kiểm tra', exact: true });
      await expect(checkFile).toBeDisabled();
      await expect(create.getByRole('combobox', { name: 'Chức trách' })).toBeDisabled();
      await expect(create.getByRole('combobox', { name: 'Đơn vị chức năng' })).toBeVisible();
      await expect(create.getByRole('combobox', { name: 'Đơn vị chức năng' })).toBeDisabled();
      const management = create.getByRole('region', { name: 'Quản lý tài khoản' });
      const confirmAccount = management.getByRole('button', { name: 'Xác nhận', exact: true });
      await expect(confirmAccount).toBeEnabled();
      const importedRow = { line: 4, username: 'ctsv_test', name: 'Cán bộ thử', email: 'ctsv@example.invalid', faculty: 'CNTT', facultyName: 'Công nghệ thông tin', department: 'CTSV', departmentName: 'Phòng CTSV', cohortName: null, role: 'can_bo_chuc_nang', errors: [] };
      await page.route('**/api/backend/users/import/preview', (route) => {
        const body = route.request().postData() ?? '';
        const item = body.includes('name="edits"') ? { ...importedRow, username: 'ctsv_updated' } : importedRow;
        return route.fulfill({ json: { items: [item] } });
      });
      await uploads.getByLabel('Tệp tài khoản').setInputFiles({ name: 'danh-sach.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
      const filename = uploads.getByRole('textbox', { name: 'Tên tệp tài khoản' });
      await expect(filename).toHaveValue('danh-sach.pdf');
      await expect(confirmAccount).toBeDisabled();
      await checkFile.click();
      await expect(uploads.getByRole('columnheader', { name: 'STT', exact: true })).toBeVisible();
      await expect(uploads.getByRole('cell', { name: '1', exact: true })).toBeVisible();
      await expect(uploads.getByRole('cell', { name: 'Công nghệ thông tin · Phòng CTSV', exact: true })).toBeVisible();
      await expect(confirmAccount).toBeDisabled();
      await uploads.getByRole('button', { name: 'ctsv_test', exact: true }).click();
      await expect(create.getByRole('textbox', { name: 'Mã số định danh' })).toHaveValue('ctsv_test');
      await expect(create.getByRole('combobox', { name: 'Vai trò' })).toHaveValue('can_bo_chuc_nang');
      await expect(create.getByRole('combobox', { name: 'Đơn vị chức năng' })).toBeEnabled();
      await expect(create.getByRole('combobox', { name: 'Đơn vị chức năng' })).toHaveValue('CTSV');
      await expect(management.getByRole('combobox', { name: 'Khoa', exact: true })).toBeDisabled();
      await expect(create.getByRole('combobox', { name: 'Chức trách' }).locator('option[value="deputy"]')).toHaveText('Phó phòng');
      await management.getByRole('textbox', { name: 'Mã số định danh' }).fill('ctsv_updated');
      const editPreview = page.waitForRequest('**/api/backend/users/import/preview');
      await confirmAccount.click();
      expect((await editPreview).postData()).toContain('"line":4,"username":"ctsv_updated"');
      await expect(uploads.getByRole('button', { name: 'ctsv_updated', exact: true })).toBeVisible();
      await uploads.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      const confirmImport = uploads.getByRole('dialog', { name: 'Xác nhận nhập tài khoản' });
      await expect(confirmImport).toBeVisible();
      await expect(confirmImport).toContainText('Đã chỉnh sửa dữ liệu ở STT 1.');
      await confirmImport.getByRole('button', { name: 'Quay lại', exact: true }).click();
      await uploads.getByRole('button', { name: 'Gỡ', exact: true }).click();
      await expect(filename).toHaveValue('');
      await expect(confirmAccount).toBeEnabled();
      await expect(create.getByRole('button', { name: 'Hủy', exact: true })).toHaveCount(0);
      await create.getByRole('link', { name: 'Quay lại danh sách tài khoản' }).click();
      await expect(page).toHaveURL('/system?view=accounts');
    } else {
      const tabs = page.getByRole('navigation', { name: 'Các mục hoạt động' });
      const labels = account.role === 'sinh_vien' ? ['Hoạt động', 'Kết quả tham gia', 'Minh chứng'] : ['Hoạt động', 'Điểm danh', 'Lịch sử hoạt động', 'Minh chứng'];
      await expect(tabs.getByRole('link')).toHaveText(labels);
      if (account.role === 'staff') {
        const group = page.getByRole('group', { name: 'Nhóm hoạt động' });
        await expect(group.getByRole('button', { name: 'Xét duyệt', exact: true })).toHaveAttribute('aria-pressed', 'true');
        await expect(group.getByRole('link', { name: 'Hồ sơ xét duyệt' })).toHaveCount(0);
      }
      for (const label of labels) {
        await tabs.getByRole('link', { name: label, exact: true }).click();
        await expect(tabs.getByRole('link', { name: label, exact: true })).toHaveAttribute('aria-current', 'page');
        await expect(page.getByRole('banner')).toBeVisible(); await expect(page.getByRole('contentinfo')).toBeVisible();
        if (label !== 'Hoạt động') {
          const back = page.getByRole('link', { name: 'Quay lại', exact: true });
          await expect(back).toHaveAttribute('href', '/system?view=activities');
          await expect(back.locator('svg')).toHaveCount(1);
        }
      }
      if (account.role === 'staff') {
        await expect(page.getByRole('button', { name: 'Duyệt', exact: true })).toBeDisabled();
        await expect(page.getByText('Chức năng duyệt minh chứng chưa khả dụng.')).toBeVisible();
      }
      await page.goto('/system?view=accounts');
      await expect(page.getByRole('heading', { name: 'Trang bạn tìm hiện không tồn tại' })).toBeVisible();
    }
    await page.goto(`/system?view=${account.role === 'admin' ? 'accounts' : 'activities'}`);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`system-${width}.png`), fullPage: true });
    }
    await trigger.click();
    if (account.role === 'admin') {
      await expect(profileLink).toHaveCount(0);
      await page.goto('/system?view=profile');
      await expect(page.getByRole('heading', { name: 'Trang bạn tìm hiện không tồn tại' })).toBeVisible();
    } else {
      await profileLink.click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hồ sơ cá nhân');
    }
    await expect(page.getByRole('banner')).toBeVisible(); await expect(page.getByRole('contentinfo')).toBeVisible();
    await page.goto('/proposals'); await expect(page).toHaveURL('/');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Mở menu', exact: true }).click();
    const drawer = page.getByRole('dialog');
    const mobileTrigger = drawer.getByRole('button', { name: account.name, exact: true });
    await mobileTrigger.click(); await page.keyboard.press('Escape');
    await expect(menu).not.toBeVisible(); await expect(drawer).toBeVisible(); await expect(mobileTrigger).toBeFocused();
    await mobileTrigger.press('Enter');
    if (account.role === 'admin') {
      await expect(profileLink).toHaveCount(0);
      await menu.getByRole('link', { name: destination, exact: true }).click();
      await expect(page).toHaveURL('/system?view=accounts');
    } else {
      await profileLink.click();
      await expect(page).toHaveURL('/system?view=profile');
    }
    await expect(drawer).not.toBeVisible();
    const sid = (await context.cookies()).find((cookie) => cookie.name === 'cm_sid');
    expect(sid?.httpOnly).toBe(true);
    await page.setViewportSize({ width: 1440, height: 900 });
    await trigger.click(); await menu.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
    await expect(page).toHaveURL('/login');
    await page.goto('/system'); await expect(page).toHaveURL('/login');
  });
}

test('public feed lists persisted posts without search; login failure never claims success or invokes FaceIO', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.feed-post')).toHaveCount(3);
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Tin tức', exact: true })).toBeVisible();
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Quên mật khẩu?' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Đặt lại FaceIO', exact: true })).toBeDisabled();
  await page.getByLabel('Mã số định danh').fill(`missing-${Date.now()}`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('incorrect-password');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Thông báo thao tác' })).toContainText('không đúng');
  await expect(page).toHaveURL('/login');
  await expect(page.getByRole('button', { name: 'Quét khuôn mặt' })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test('account dropdown logs out directly from the homepage', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Mã số định danh').fill('canbo1');
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL('/');
  await page.getByRole('button', { name: 'Cán bộ 1', exact: true }).click();
  await page.getByRole('navigation', { name: 'Tài khoản', exact: true }).getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await expect(page).toHaveURL('/login');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Đăng nhập', exact: true })).toBeVisible();
  await expect(page.getByRole('banner').getByRole('link', { name: 'Đề xuất hoạt động', exact: true })).toBeVisible();
});

test('same-origin proxy rejects foreign origins and endpoints outside its allowlist', async ({ request }) => {
  const response = await request.post('/api/backend/auth/login/password', { headers: { Origin: 'https://evil.example' }, data: { username: 'sinhvien1', password } });
  expect(response.status()).toBe(403);
  expect(response.headers()['set-cookie']).toBeUndefined();
  expect((await request.get('/api/backend/system/workspace')).status()).toBe(404);
});

test('network failure displays Vietnamese error without navigating or claiming success', async ({ page }) => {
  await page.goto('/login');
  await page.route('**/api/backend/auth/login/password', (route) => route.abort());
  await page.getByLabel('Mã số định danh').fill('sinhvien1');
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Thông báo thao tác' })).toContainText('Không thể kết nối dịch vụ đăng nhập. Vui lòng thử lại.');
  await expect(page).toHaveURL('/login');
});

test('profile edit waits for an explicit save', async ({ page }) => {
  const updates: unknown[] = [];
  await page.route('**/api/backend/users/me', (route) => {
    updates.push(route.request().postDataJSON());
    return route.fulfill({ json: { phone: '0901234567' } });
  });
  await page.goto('/login');
  await page.getByLabel('Mã số định danh').fill('canbo1');
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL('/');
  await page.goto('/system?view=profile');
  const edit = page.getByRole('button', { name: 'Chỉnh sửa', exact: true });
  const close = page.getByRole('button', { name: 'Đóng', exact: true });
  const save = page.getByRole('button', { name: 'Lưu', exact: true });
  await edit.click();
  await expect(save).toBeEnabled();
  await expect(close).toBeVisible();
  await page.getByLabel('Số điện thoại').fill('0901234567');
  await close.click();
  expect(updates).toEqual([]);
  await edit.click();
  await page.getByLabel('Số điện thoại').fill('0901234567');
  await save.click();
  await expect(edit).toBeVisible();
  expect(updates).toEqual([{ phone: '0901234567' }]);
});

test('admin: department leadership can be edited from the unit code', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Mã số định danh').fill('admin1');
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL('/system');
  const categories = page.getByRole('group', { name: 'Danh mục quản trị' });
  const ctsv = {
    kind: 'department', code: 'CTSV', name: 'Phòng CTSV', heads: ['Trưởng phòng mẫu'], deputies: ['Phó phòng mẫu'],
    headId: 1, deputyId: 2,
    candidates: [
      { id: 1, name: 'Trưởng phòng mẫu', username: 'leader', active: true },
      { id: 2, name: 'Phó phòng mẫu', username: 'deputy', active: true },
      { id: 3, name: 'Cán bộ mẫu', username: 'officer', active: true },
    ],
  };
  await page.route('**/api/backend/users/departments', (route) => {
    if (route.request().method() === 'DELETE') {
      expect(route.request().postDataJSON()).toEqual({ kind: 'department', code: 'PTEST' });
      return route.fulfill({ json: { success: true } });
    }
    if (route.request().method() === 'POST') {
      const unit = { kind: 'department', code: 'PTEST', name: 'Phòng thử nghiệm' };
      expect(route.request().postDataJSON()).toEqual(unit);
      return route.fulfill({ status: 201, json: { ...unit, heads: [], deputies: [], headId: null, deputyId: null, candidates: [] } });
    }
    if (route.request().method() === 'PATCH') {
      expect(route.request().postDataJSON()).toEqual({ kind: 'department', code: 'CTSV', name: 'Phòng CTSV mới', headId: 3, deputyId: 2 });
      return route.fulfill({ json: { ...ctsv, name: 'Phòng CTSV mới', heads: ['Cán bộ mẫu'], headId: 3 } });
    }
    return route.fulfill({ json: [
      { kind: 'faculty', code: 'CNTT', name: 'Công nghệ thông tin', heads: ['Trưởng khoa mẫu'], deputies: ['Phó khoa mẫu'], headId: null, deputyId: null, candidates: [] },
      ctsv,
    ] });
  });
  await categories.getByRole('button', { name: 'Phòng ban' }).click();
  const departments = page.getByRole('region', { name: 'Danh sách phòng ban' });
  await expect(departments.getByRole('columnheader')).toHaveText(['Mã đơn vị', 'Tên đơn vị', 'Trưởng đơn vị', 'Phó đơn vị', 'Thao tác']);
  const professional = page.getByRole('button', { name: 'Đơn vị chuyên môn', exact: true });
  const functional = page.getByRole('button', { name: 'Đơn vị chức năng', exact: true });
  await expect(departments.getByRole('button', { name: 'CNTT' })).toBeVisible();
  await expect(departments.getByRole('button', { name: 'CTSV' })).toHaveCount(0);
  await functional.click();
  await expect(departments.getByRole('button', { name: 'CNTT' })).toHaveCount(0);
  await expect(departments.getByRole('row', { name: /Phòng CTSV/ })).toContainText('Trưởng phòng mẫu');
  await expect(departments.getByRole('row', { name: /Phòng CTSV/ })).toContainText('Phó phòng mẫu');
  const code = departments.getByRole('button', { name: 'CTSV', exact: true });
  await code.click();
  const details = page.getByRole('dialog', { name: 'Thông tin đơn vị' });
  await expect(details.getByLabel('Tên đơn vị')).toHaveValue('Phòng CTSV');
  await expect(details.getByRole('combobox', { name: 'Trưởng đơn vị', exact: true })).toHaveValue('1');
  await expect(details.getByRole('combobox', { name: 'Phó đơn vị', exact: true })).toHaveValue('2');
  await page.keyboard.press('Escape');
  await expect(details).toBeHidden();
  await expect(code).toBeFocused();
  await code.click();
  await expect(details.getByLabel('Mã đơn vị')).toHaveAttribute('readonly', '');
  const unitType = details.getByRole('textbox', { name: 'Loại đơn vị' });
  await expect(unitType).toHaveValue('Đơn vị chức năng');
  await expect(unitType).toBeDisabled();
  await details.getByLabel('Tên đơn vị').fill('Phòng CTSV mới');
  await details.getByRole('combobox', { name: 'Trưởng đơn vị', exact: true }).selectOption('3');
  await details.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(details).toBeHidden();
  await expect(departments.getByRole('row', { name: /Phòng CTSV mới/ })).toContainText('Cán bộ mẫu');
  await professional.click();
  await departments.getByRole('button', { name: 'CNTT', exact: true }).click();
  await expect(unitType).toHaveValue('Đơn vị chuyên môn');
  await expect(details.getByRole('option', { name: 'Chưa có tài khoản' })).toHaveCount(2);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Tạo đơn vị', exact: true }).click();
  const create = page.getByRole('dialog', { name: 'Tạo đơn vị' });
  await expect(create.getByLabel('Trưởng đơn vị')).toBeDisabled();
  await expect(create.getByLabel('Phó đơn vị')).toBeDisabled();
  await create.getByLabel('Tên đơn vị').fill('Phòng thử nghiệm');
  await create.getByLabel('Mã đơn vị').fill('PTEST');
  await create.getByLabel('Loại đơn vị').selectOption('department');
  await create.getByRole('button', { name: 'Tạo đơn vị' }).click();
  await expect(functional).toHaveAttribute('aria-pressed', 'true');
  const newUnit = departments.getByRole('row', { name: /PTEST/ });
  await expect(newUnit).toBeVisible();
  await newUnit.getByRole('button', { name: 'Xóa', exact: true }).click();
  const removal = page.getByRole('dialog', { name: 'Xóa đơn vị' });
  await expect(removal).toContainText('PTEST');
  await removal.getByRole('button', { name: 'Xóa đơn vị' }).click();
  await expect(newUnit).toHaveCount(0);
});
