'use client';

import { DialogCloseButton } from './dialog-close-button';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRecordSearch } from './record-search';
import { ActivityDisclosure } from './activity-row';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { SelectField } from './select-field';
import { useToast } from './toast';
import { AccountImport, type ImportRow } from './account-import';
import { AdminActionDialog } from './admin-action-dialog';
import { AdminDepartments } from './admin-departments';
import type { SystemActivity } from '@/lib/workspace';

const roles: Record<string, string> = { user: 'Người dùng', sinh_vien: 'Sinh viên', staff: 'Quản lý', can_bo_chuc_nang: 'Cán bộ chức năng', can_bo_khoa: 'Cán bộ khoa', admin: 'Quản trị viên' };
const creatableRoles = ['sinh_vien', 'staff', 'can_bo_chuc_nang', 'can_bo_khoa'] as const;
const accountTabs = [
  { role: 'sinh_vien', label: 'Sinh viên' },
  { role: 'staff', label: 'Quản lý' },
  { role: 'can_bo_khoa', label: 'Chuyên môn' },
  { role: 'can_bo_chuc_nang', label: 'Chức năng' },
] as const;
const statuses: Record<string, string> = {
  pending_activation: 'Chờ kích hoạt', pending_faceio: 'Chờ đăng ký khuôn mặt', active: 'Đang hoạt động', locked: 'Đã khóa',
};
const positions = {
  can_bo_chuc_nang: { head: 'Trưởng phòng', deputy: 'Phó phòng' },
  can_bo_khoa: { head: 'Trưởng khoa', deputy: 'Phó khoa' },
};
type Account = {
  id_nguoi_dung: number;
  ten_dang_nhap: string;
  ho_ten: string;
  email: string;
  so_dien_thoai: string | null;
  trang_thai: string;
  loai_nguoi_dung: string | null;
  id_khoa: string | null;
  id_phong_ban: string | null;
  id_khoa_hoc?: number | null;
  khoa_hoc?: { ten_khoa_hoc: string } | null;
  khoa: { ten_khoa: string } | null;
  phong_ban: { ten_phong_ban: string } | null;
  vai_tro: { ten_vai_tro: string };
};
type AccountPage = { items: Account[]; total: number; page: number; pageSize: number };

function accountListParams(role: string, query: string, page = 1) {
  const params = new URLSearchParams(query);
  params.set('role', role);
  params.set('page', String(page));
  params.sort();
  return params.toString();
}

async function fetchAccountPage(params: string, signal: AbortSignal) {
  const response = await fetch(`/api/backend/users?${params}`, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Accounts unavailable');
  return await response.json() as AccountPage;
}

export function AdminAccounts({ activities, creating = false }: { activities: SystemActivity[]; creating?: boolean }) {
  const router = useRouter();
  const currentCategory = useSearchParams().get('category');
  const category = currentCategory === 'faculties' || currentCategory === 'points' ? currentCategory : 'accounts';
  const pointSearch = useRecordSearch('Tìm tên hoạt động');
  const pointRows = category === 'points' ? activities.filter(activity => pointSearch.matches(activity.name)) : [];
  const [accountRole, setAccountRole] = useState<(typeof accountTabs)[number]['role']>('sinh_vien');
  const [cohorts, setCohorts] = useState<{ id_khoa_hoc: number; ten_khoa_hoc: string }[]>([]);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<AccountPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const firstPages = useRef(new Map<string, AccountPage>());
  const lockDialog = useRef<HTMLDialogElement>(null);
  const [lockTarget, setLockTarget] = useState<Account | null>(null);
  const [detail, setDetail] = useState<Account | null>(null);
  const [opening, setOpening] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editFaculty, setEditFaculty] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [editUnit, setEditUnit] = useState('');
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importRows, setImportRows] = useState<ImportRow[] | null>(null);
  const [importEdits, setImportEdits] = useState(new Map<number, Record<string, FormDataEntryValue>>());
  const [selectedLine, setSelectedLine] = useState<number>();
  const selectedImport = importRows?.find(({ line }) => line === selectedLine);
  const [createRole, setCreateRole] = useState<string>(creatableRoles[0]);
  const [createDepartment, setCreateDepartment] = useState('');
  const rolePositions = createRole === 'can_bo_khoa' || (createRole === 'can_bo_chuc_nang' && !!createDepartment) ? positions[createRole] : null;
  const dialog = useRef<HTMLDialogElement>(null);
  const more = useRef<HTMLDivElement>(null);
  const [faculties, setFaculties] = useState<{ id_khoa: string; ten_khoa: string }[] | null>(null);
  const [departments, setDepartments] = useState<{ id_phong_ban: string; ten_phong_ban: string }[]>([]);
  const [loadingFaculties, setLoadingFaculties] = useState(true);
  const toast = useToast();

  useEffect(() => {
    if (creating) return;
    const controller = new AbortController();
    const cache = firstPages.current;
    const { signal } = controller;
    const timer = setTimeout(async () => {
      try {
        const params = accountListParams(accountRole, query, page);
        const data = await fetchAccountPage(params, signal);
        if (signal.aborted || cache !== firstPages.current) return;
        if (page === 1 && !query) {
          cache.set(params, data);
          for (const { role } of accountTabs) {
            const key = accountListParams(role, '');
            if (cache.has(key)) continue;
            void fetchAccountPage(key, signal).then((prefetched) => {
              if (!signal.aborted) cache.set(key, prefetched);
            }).catch(() => {});
          }
        }
        setResult((previous) =>
          page === 1 || !previous ? data : {
            ...data, items: [...previous.items, ...data.items.filter((account) =>
              !previous.items.some((item) => item.id_nguoi_dung === account.id_nguoi_dung))],
          });
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, page === 1 && new URLSearchParams(query).has('search') ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [accountRole, creating, page, query, reload]);

  const hasMore = result !== null && page * result.pageSize < result.total;
  useEffect(() => {
    const sentinel = more.current;
    if (!hasMore || loading || failed || !sentinel) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      setLoading(true);
      setPage(page + 1);
    }, { rootMargin: '120px' });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loading, failed, page, category]);

  async function openAccount(id: number) {
    setOpening(true);
    try {
      const response = await fetch(`/api/backend/users/${id}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('Account unavailable');
      setDetail(await response.json() as Account);
      setEditing(false);
      dialog.current?.showModal();
    } catch {
      toast('error', 'Không thể tải thông tin tài khoản. Vui lòng thử lại.');
    } finally {
      setOpening(false);
    }
  }

  function loadPage(next: number, filters = query, role = accountRole) {
    setLoading(true);
    setFailed(false);
    setQuery(filters);
    if (next === 1) setResult(firstPages.current.get(accountListParams(role, filters)) ?? null);
    setPage(next);
    setReload((value) => value + 1);
  }

  function refreshAccounts() {
    firstPages.current = new Map();
    loadPage(1);
  }

  const loadFaculties = useCallback(async (signal?: AbortSignal) => {
    setLoadingFaculties(true);
    try {
      const [response, departmentResponse] = await Promise.all([
        fetch('/api/backend/activities/scope-options', { cache: 'no-store', signal }),
        fetch('/api/backend/users/departments/options', { cache: 'no-store', signal }),
      ]);
      if (!response.ok || !departmentResponse.ok) throw new Error('Account options unavailable');
      const [options, departmentOptions] = await Promise.all([
        response.json() as Promise<{ faculties: NonNullable<typeof faculties>; cohorts: typeof cohorts }>,
        departmentResponse.json() as Promise<typeof departments>,
      ]);
      if (signal?.aborted) return;
      setFaculties(options.faculties);
      setCohorts(options.cohorts);
      setDepartments(departmentOptions);
    } catch {
      if (!signal?.aborted) toast('error', 'Không thể tải danh mục khoa và đơn vị công tác.');
    } finally {
      if (!signal?.aborted) setLoadingFaculties(false);
    }
  }, [toast]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => void loadFaculties(controller.signal), 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [loadFaculties]);

  async function runImport(action: 'preview' | 'commit', edits = importEdits) {
    if (!importFile || saving || importing) return;
    if (action === 'commit' && (!importRows?.length || importRows.some(({ errors }) => errors.length))) return;
    setImporting(true);
    try {
      const form = new FormData();
      form.set('file', importFile);
      if (edits.size) form.set('edits', JSON.stringify(Array.from(edits, ([line, fields]) => ({ line, ...fields }))));
      const response = await fetch(`/api/backend/users/import/${action}`, { method: 'POST', body: form });
      const data = await response.json() as { message?: string; items?: ImportRow[]; created?: number };
      if (!response.ok) {
        toast('error', data.message ?? 'Không thể nhập tài khoản.');
      } else if (action === 'preview' && data.items) {
        setImportRows(data.items);
        setImportEdits(edits);
        if (edits !== importEdits) toast('success', 'Đã cập nhật dòng trong danh sách.');
      } else if (action === 'commit' && typeof data.created === 'number') {
        router.replace('/system?view=accounts');
        toast('success', `Đã tạo ${data.created} tài khoản.`);
      }
    } catch {
      toast('error', 'Không thể kết nối dịch vụ nhập tài khoản.');
    } finally {
      setImporting(false);
    }
  }

  async function confirmAccount(form: HTMLFormElement) {
    if (saving || importing) return;
    const { position, ...fields } = Object.fromEntries(new FormData(form));
    const payload = { ...fields, ...(position && { position }) };
    if (importFile) {
      if (!selectedImport) return;
      const edits = new Map(importEdits);
      edits.set(selectedImport.line, { ...payload, faculty: fields.faculty ?? selectedImport.faculty ?? '' });
      await runImport('preview', edits);
      return;
    }
    setSaving(true);
    try {
      const response = await fetch('/api/backend/users', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const { message } = await response.json() as { message?: string };
        toast('error', message ?? 'Không thể tạo tài khoản.');
        return;
      }
      router.replace('/system?view=accounts');
      toast('success', fields.role === 'sinh_vien' ? 'Đã tạo tài khoản. Sinh viên cần đăng ký khuôn mặt khi đăng nhập lần đầu.' : 'Đã tạo tài khoản.');
    } catch {
      toast('error', 'Không thể kết nối dịch vụ quản lý tài khoản.');
    } finally {
      setSaving(false);
    }
  }

  const unlocking = lockTarget?.trang_thai === 'locked';

  async function changeAccountLock() {
    if (!lockTarget) return 'Không tìm thấy tài khoản.';
    const response = await fetch(`/api/backend/users/${lockTarget.id_nguoi_dung}/${unlocking ? 'unlock' : 'lock'}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null) as { message?: string } | null;
      return data?.message ?? (unlocking ? 'Không thể mở tài khoản.' : 'Không thể khóa tài khoản.');
    }
    refreshAccounts();
    toast('success', unlocking ? 'Đã mở tài khoản.' : 'Đã khóa tài khoản.');
    return null;
  }

  async function saveAccount(form: FormData) {
    if (!detail || saving) return;
    setSaving(true);
    const isManager = detail.vai_tro.ten_vai_tro === 'staff';
    const unit = form.get('unit');
    const [kind, code] = typeof unit === 'string' ? [unit.slice(0, unit.indexOf(':')), unit.slice(unit.indexOf(':') + 1)] : [];
    const faculty = isManager ? (kind === 'faculty' && (code !== detail.id_khoa || detail.id_phong_ban) ? code : undefined) : form.get('faculty');
    const department = isManager ? (kind === 'department' ? code : undefined) : form.get('department');
    try {
      const response = await fetch(`/api/backend/users/${detail.id_nguoi_dung}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.get('name'), email: form.get('email'), phone: String(form.get('phone') ?? '').trim() || null,
          ...(faculty && { faculty }),
          ...(department && department !== detail.id_phong_ban && { department }),
        }),
      });
      if (!response.ok) {
        const { message } = await response.json() as { message?: string };
        toast('error', message ?? 'Không thể cập nhật tài khoản.');
        return;
      }
      setDetail(await response.json() as Account);
      setEditing(false);
      refreshAccounts();
      toast('success', 'Đã cập nhật thông tin tài khoản.');
    } catch {
      toast('error', 'Không thể kết nối dịch vụ quản lý tài khoản.');
    } finally {
      setSaving(false);
    }
  }

  const facultyOptions = faculties?.map((item) => <option key={item.id_khoa} value={item.id_khoa}>{item.ten_khoa}</option>);
  const departmentOptions = departments.map((item) => <option key={item.id_phong_ban} value={item.id_phong_ban}>{item.ten_phong_ban}</option>);
  const detailRole = detail?.vai_tro.ten_vai_tro;
  const usesDepartment = detailRole === 'staff' || detailRole === 'can_bo_chuc_nang';
  const filtersByUnit = accountRole === 'staff' || accountRole === 'can_bo_chuc_nang';
  const unitOptions = <>
    {departments.length > 0 && <hr />}
    {departments.map((item) => <option key={item.id_phong_ban} value={`department:${item.id_phong_ban}`}>{item.ten_phong_ban}</option>)}
    {!!faculties?.length && <hr />}
    {faculties?.map((item) => <option key={item.id_khoa} value={`faculty:${item.id_khoa}`}>{item.ten_khoa}</option>)}
  </>;
  const cohortOptions = cohorts.map((item) => <option key={item.id_khoa_hoc} value={item.id_khoa_hoc}>{item.ten_khoa_hoc}</option>);
  const facultyPlaceholder = loadingFaculties ? 'Đang tải danh sách khoa…' : faculties?.length === 0 ? 'Chưa có dữ liệu khoa' : 'Chọn khoa';
  const facultyRetry = !faculties && !loadingFaculties && <button type="button" className="text-button" onClick={() => void loadFaculties()}>Tải lại danh sách khoa</button>;

  if (creating) return <div className="container system-workspace account-creation">
    <div className="workspace-heading"><h1>Tạo tài khoản</h1></div>
    <div className="account-create-grid">
    <section className="surface activity-detail" aria-labelledby="account-management-title">
    <div className="activity-detail-section-heading"><h2 id="account-management-title">Quản lý tài khoản</h2></div>
      <form key={selectedImport?.line ?? (importFile ? 'import' : 'manual')} onSubmit={(event) => { event.preventDefault(); void confirmAccount(event.currentTarget); }}>
        <fieldset className="account-form-grid" disabled={saving || importing || (!!importFile && !selectedImport)}>
          <label className="field">Mã số định danh<input name="username" defaultValue={selectedImport?.username} maxLength={100} required /></label>
          <label className="field">Họ và tên<input name="name" defaultValue={selectedImport?.name} maxLength={150} required /></label>
          <label className="field">Email<input name="email" defaultValue={selectedImport?.email} type="email" maxLength={150} required /></label>
          <label className="field">Vai trò<SelectField name="role" value={createRole} onChange={(event) => setCreateRole(event.target.value)} required>
            <option value="" disabled>Chọn vai trò</option>{creatableRoles.map((role) => <option key={role} value={role}>{roles[role]}</option>)}
          </SelectField></label>
          <label className="field">Đơn vị chức năng<SelectField name="department" value={createRole === 'can_bo_chuc_nang' ? createDepartment : ''} onChange={(event) => setCreateDepartment(event.target.value)} disabled={createRole !== 'can_bo_chuc_nang'} required={createRole === 'can_bo_chuc_nang'}>
            <option value="" disabled>Chọn đơn vị chức năng</option>
            {createDepartment && !departments.some(({ id_phong_ban }) => id_phong_ban === createDepartment) && <option value={createDepartment}>{createDepartment}</option>}
            {departmentOptions}
          </SelectField></label>
          <label className="field">Khoa<SelectField name="faculty" defaultValue={selectedImport?.faculty ?? ''} disabled={createRole === 'can_bo_chuc_nang' || loadingFaculties || !faculties?.length}>
            <option value="">Chưa gán khoa</option>
            {selectedImport?.faculty && !faculties?.some(({ id_khoa }) => id_khoa === selectedImport.faculty) && <option value={selectedImport.faculty}>{selectedImport.faculty}</option>}
            {facultyOptions}
          </SelectField></label>
          <label className="field">Chức trách<SelectField key={`${createRole}:${createDepartment}`} name="position" defaultValue={selectedImport?.role === createRole ? selectedImport.position ?? '' : ''} disabled={!rolePositions}>
            <option value="">Chưa gán chức trách</option>
            {rolePositions && <><option value="head">{rolePositions.head}</option><option value="deputy">{rolePositions.deputy}</option></>}
          </SelectField></label>
        </fieldset>
        {loadingFaculties && <p role="status">Đang tải danh sách khoa…</p>}
        {facultyRetry}
        <div className="face-guide-actions">
          <button className="button button-primary" disabled={saving || importing || (!!importFile && !selectedImport)}>{saving ? 'Đang tạo…' : 'Xác nhận'}</button>
        </div>
      </form>
    </section>
    <AccountImport file={importFile} rows={importRows} editedLines={importEdits} pending={importing}
      disabled={saving} selectedLine={selectedLine} onRun={runImport}
      onFileChange={(file) => {
        setImportFile(file);
        setImportRows(null);
        setImportEdits(new Map());
        setSelectedLine(undefined);
        setCreateRole(creatableRoles[0]);
        setCreateDepartment('');
      }}
      onSelect={(row) => {
        const next = row.line === selectedLine ? null : row;
        setSelectedLine(next?.line);
        setCreateRole(next ? (creatableRoles.some((role) => role === next.role) ? next.role : '') : creatableRoles[0]);
        setCreateDepartment(next?.department ?? '');
      }} />
    </div>
  </div>;

  return <>
    {category === 'accounts' && <section className="account-directory directory-workbench" aria-label="Quản lý tài khoản">
    <div className="account-tab-toolbar">
    <div className="account-tabs" role="group" aria-label="Nhóm tài khoản">
      {accountTabs.map(({ role, label }) => (
        <button key={role} type="button" className="button button-outline" aria-pressed={accountRole === role} onClick={() => {
          if (accountRole === role) return;
          setAccountRole(role);
          const filters = new URLSearchParams(query);
          filters.delete('faculty');
          filters.delete('department');
          loadPage(1, filters.toString(), role);
        }}>{label}</button>
      ))}
    </div>
    <Link className="button button-primary" href="/system?view=accounts&action=create">Tạo tài khoản</Link>
    </div>
    <div className="accounts-controls">
    <form className="workspace-toolbar accounts-toolbar" role="search" onSubmit={(event) => event.preventDefault()} onChange={(event) => {
      const params = new URLSearchParams();
      for (const [field, value] of new FormData(event.currentTarget)) {
        if (typeof value !== 'string' || !value.trim()) continue;
        if (field === 'unit') {
          const separator = value.indexOf(':');
          params.set(value.slice(0, separator), value.slice(separator + 1));
        } else params.set(field, value.trim());
      }
      loadPage(1, params.toString());
    }}>
      <label className="field">Tìm tài khoản<input type="search" name="search" maxLength={150} placeholder="Mã, họ tên, email hoặc trạng thái" /></label>
      <label className="field" key={accountRole}>{filtersByUnit ? 'Đơn vị' : 'Khoa'}<SelectField
        name={accountRole === 'staff' ? 'unit' : filtersByUnit ? 'department' : 'faculty'} disabled={loadingFaculties}>
        <option value="">{filtersByUnit ? 'Tất cả đơn vị' : 'Tất cả khoa'}</option>
        {accountRole === 'staff' ? unitOptions : filtersByUnit ? departmentOptions : facultyOptions}
      </SelectField></label>
      <label className="field">Khóa học<SelectField name="cohortId" disabled={loadingFaculties}>
        <option value="">Tất cả khóa học</option>{cohortOptions}
      </SelectField></label>
      <label className="field">Trạng thái<SelectField name="status">
        <option value="">Tất cả</option>
        {Object.entries(statuses).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
      </SelectField></label>
    </form>
    </div>

    {facultyRetry}
    <div className="accounts-list-content" aria-busy={loading}>
    {result?.items.length ? <>
        <div className="surface workspace-table accounts-table" role="region" aria-label="Danh sách tài khoản" tabIndex={0}>
          <table><caption>Tài khoản hệ thống ({result.total})</caption><thead><tr>
            <th scope="col">Mã số định danh</th><th scope="col">Họ và tên</th><th scope="col">Email</th>
            <th scope="col">{filtersByUnit ? 'Đơn vị' : 'Khoa'}</th><th scope="col">Trạng thái</th><th scope="col">Thao tác</th>
          </tr></thead><tbody>{result.items.map((account) => {
          const canManageLock = ['staff', 'user', 'sinh_vien'].includes(account.vai_tro.ten_vai_tro);
          const canChangeStatus = ['active', 'locked'].includes(account.trang_thai);
          return <tr key={account.id_nguoi_dung}>
            <td><span className="cell-key" aria-hidden="true">Mã số</span><button className="text-button" type="button" disabled={opening} aria-haspopup="dialog"
              onClick={() => void openAccount(account.id_nguoi_dung)}>{account.ten_dang_nhap}</button></td>
            <td>{account.ho_ten}</td><td><span className="cell-key" aria-hidden="true">Email</span>{account.email}</td>
            <td><span className="cell-key" aria-hidden="true">{filtersByUnit ? 'Đơn vị' : 'Khoa'}</span>{(filtersByUnit
              ? account.phong_ban?.ten_phong_ban ?? (accountRole === 'staff' ? account.khoa?.ten_khoa : null)
              : account.khoa?.ten_khoa) ?? 'Chưa gán'}</td>
            <td><span className="status-label" data-status={account.trang_thai}>{statuses[account.trang_thai] ?? 'Chưa xác định'}</span></td>
            <td><button type="button" className="text-button admin-table-action" data-unlock={account.trang_thai === 'locked'}
              aria-haspopup={canManageLock && canChangeStatus ? 'dialog' : undefined} onClick={() => {
                if (!canManageLock) {
                  toast('error', 'Chỉ có thể khóa hoặc mở tài khoản Quản lý hoặc Người dùng.');
                  return;
                }
                if (!canChangeStatus) {
                  toast('error', 'Chỉ có thể khóa tài khoản đang hoạt động.');
                  return;
                }
                setLockTarget(account);
                lockDialog.current?.showModal();
              }}>{account.trang_thai === 'locked' ? 'Mở tài khoản' : 'Khóa tài khoản'}</button></td>
          </tr>;
          })}</tbody></table>
        </div>
      </> : (result || (!loading && !failed)) && <div className="surface workspace-empty"><p>Không tìm thấy tài khoản phù hợp.</p></div>}
    {hasMore && <div ref={more} className="accounts-scroll-end" />}
    {loading && (!result || page > 1) && <p role="status">Đang tải danh sách tài khoản…</p>}
    {failed && <div className="surface workspace-empty"><p role="alert">Không thể tải danh sách tài khoản.</p><button type="button" className="button button-outline" onClick={() => loadPage(page)}>Thử lại</button></div>}
    </div>
    </section>}

    {category === 'accounts' && <>
    <AdminActionDialog dialog={lockDialog} title={unlocking ? 'Mở tài khoản' : 'Khóa tài khoản'} message={unlocking
      ? `Mở tài khoản ${lockTarget?.ho_ten ?? ''} (${lockTarget?.ten_dang_nhap ?? ''}) để khôi phục trạng thái trước khi khóa.`
      : `Khóa tài khoản ${lockTarget?.ho_ten ?? ''} (${lockTarget?.ten_dang_nhap ?? ''}) sẽ chặn đăng nhập và thu hồi quyền truy cập từ các phiên hiện tại.`
    } onConfirm={changeAccountLock} />
    <dialog ref={dialog} className="surface account-detail-dialog" aria-labelledby="account-detail-title" onCancel={(event) => { if (saving) event.preventDefault(); }}>
      <h2 id="account-detail-title">{editing ? 'Chỉnh sửa tài khoản' : 'Chi tiết tài khoản'}</h2>
      {!editing && <DialogCloseButton onClose={() => dialog.current?.close()} />}
      {detail && editing ? <form onSubmit={(event) => { event.preventDefault(); void saveAccount(new FormData(event.currentTarget)); }}>
        <fieldset className="account-form-grid" disabled={saving}>
          <label className="field">Họ và tên<input name="name" defaultValue={detail.ho_ten} maxLength={150} required /></label>
          <label className="field">Email<input type="email" name="email" defaultValue={detail.email} maxLength={150} required readOnly={detail.trang_thai === 'pending_activation'} /></label>
          <label className="field">Số điện thoại<input type="tel" name="phone" defaultValue={detail.so_dien_thoai ?? ''} maxLength={20} /></label>
          {!usesDepartment && <label className="field">Khoa<SelectField name="faculty" value={editFaculty} disabled={loadingFaculties || !faculties?.length} onChange={(event) => setEditFaculty(event.target.value)}>
            <option value="" disabled>{facultyPlaceholder}</option>
            {detail.id_khoa && !faculties?.some((item) => item.id_khoa === detail.id_khoa) && <option value={detail.id_khoa}>{detail.khoa?.ten_khoa ?? detail.id_khoa}</option>}
            {facultyOptions}
          </SelectField></label>}
          {detailRole === 'staff' && <label className="field">Đơn vị<SelectField name="unit" value={editUnit} onChange={(event) => setEditUnit(event.target.value)} disabled={loadingFaculties}>
            <option value="" disabled>Chọn đơn vị</option>
            {detail.id_phong_ban && !departments.some(({ id_phong_ban }) => id_phong_ban === detail.id_phong_ban) &&
              <option value={`department:${detail.id_phong_ban}`}>{detail.phong_ban?.ten_phong_ban ?? detail.id_phong_ban}</option>}
            {detail.id_khoa && !faculties?.some(({ id_khoa }) => id_khoa === detail.id_khoa) &&
              <option value={`faculty:${detail.id_khoa}`}>{detail.khoa?.ten_khoa ?? detail.id_khoa}</option>}
            {unitOptions}
          </SelectField></label>}
          {detailRole === 'can_bo_chuc_nang' && <label className="field">Đơn vị<SelectField name="department" value={editDepartment} onChange={(event) => setEditDepartment(event.target.value)}
            disabled={loadingFaculties} required={detailRole === 'can_bo_chuc_nang'}>
            <option value="" disabled>Chọn đơn vị</option>
            {detail.id_phong_ban && !departments.some(({ id_phong_ban }) => id_phong_ban === detail.id_phong_ban) &&
              <option value={detail.id_phong_ban}>{detail.phong_ban?.ten_phong_ban ?? detail.id_phong_ban}</option>}
            {departmentOptions}
          </SelectField></label>}
        </fieldset>
        {facultyRetry}
        <div className="face-guide-actions">
          <button type="button" className="button button-outline" disabled={saving} onClick={() => setEditing(false)}>Hủy</button>
          <button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu'}</button>
        </div>
        {saving && <p role="status">Đang cập nhật tài khoản…</p>}
      </form> : detail && <dl className="activity-facts account-detail-grid">
        <div><dt>Mã số định danh</dt><dd>{detail.ten_dang_nhap}</dd></div><div><dt>Họ và tên</dt><dd>{detail.ho_ten}</dd></div>
        <div><dt>Email</dt><dd>{detail.email}</dd></div>
        <div><dt>Số điện thoại</dt><dd>{detail.so_dien_thoai ?? 'Chưa có'}</dd></div>
        {usesDepartment
          ? <div><dt>Đơn vị</dt><dd>{detail.phong_ban?.ten_phong_ban ?? (detailRole === 'staff' ? detail.khoa?.ten_khoa : null) ?? 'Chưa gán'}</dd></div>
          : <div><dt>Khoa</dt><dd>{detail.khoa?.ten_khoa ?? 'Chưa có'}</dd></div>}
        <div><dt>Vai trò</dt><dd>{roles[detail.vai_tro.ten_vai_tro] ?? 'Chưa xác định'}</dd></div>
        {!usesDepartment && detailRole !== 'can_bo_khoa' && <div><dt>Khóa học</dt><dd>{detail.khoa_hoc?.ten_khoa_hoc ?? 'Chưa gán'}</dd></div>}
        <div><dt>Trạng thái</dt><dd><span className="status-label" data-status={detail.trang_thai}>{statuses[detail.trang_thai] ?? 'Chưa xác định'}</span></dd></div>
      </dl>}
      {!editing && <form method="dialog" className="face-guide-actions">
        {detail && <button type="button" className="button button-primary" onClick={() => {
          setEditFaculty(detail.id_khoa ?? '');
          setEditDepartment(detail.id_phong_ban ?? '');
          setEditUnit(detail.id_phong_ban ? `department:${detail.id_phong_ban}` : detail.id_khoa ? `faculty:${detail.id_khoa}` : '');
          setEditing(true);
          void loadFaculties();
        }}>Chỉnh sửa</button>}
      </form>}
    </dialog>
    </>}

    {category === 'faculties' && <AdminDepartments onChanged={loadFaculties} />}
    {category === 'points' && (activities.length ? <>
      {pointSearch.control}
      <div className="surface workspace-table" role="region" aria-label="Điểm theo hoạt động" tabIndex={0}>
        <table>
          <caption>Điểm theo hoạt động · {pointRows.length} kết quả</caption>
          <thead><tr><th scope="col">Hoạt động</th><th scope="col">Điểm hoạt động</th></tr></thead>
          <tbody>{!pointRows.length && <tr><td colSpan={2}>Không tìm thấy hoạt động phù hợp.</td></tr>}
          {pointRows.map((activity) => <tr key={activity.id}><td><ActivityDisclosure activity={activity} /></td><td>{activity.points}</td></tr>)}</tbody>
        </table>
      </div>
    </> : <p>Chưa có hoạt động để tra cứu điểm.</p>)}
  </>;
}
