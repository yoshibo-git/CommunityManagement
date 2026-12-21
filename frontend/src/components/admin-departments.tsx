'use client';

import styles from './workspace.module.css';
import admin from './admin.module.css';

import { useRecordSearch } from './record-search';

import { DialogCloseButton } from './dialog-close-button';

import { useEffect, useRef, useState } from 'react';
import { useToast } from './toast';
import { AdminActionDialog } from './admin-action-dialog';
import { SelectField } from './select-field';

type Department = {
  kind: 'faculty' | 'department'; code: string; name: string; heads: string[]; deputies: string[];
  headId: number | null; deputyId: number | null;
  candidates: { id: number; name: string; active: boolean }[];
};

const unitLabels = { faculty: 'Đơn vị chuyên môn', department: 'Đơn vị chức năng' } as const;
const unitKinds = ['faculty', 'department'] as const;
const leadershipFields = { headId: 'Trưởng đơn vị', deputyId: 'Phó đơn vị' } as const;

export function AdminDepartments({ onChanged }: { onChanged: () => Promise<void> }) {
  const toast = useToast();
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const [deleteTarget, setDeleteTarget] = useState<Department | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState<Department[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [kind, setKind] = useState<Department['kind']>('faculty');
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Department | null>(null);

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/backend/users/departments', { signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json() as Department[];
        if (!controller.signal.aborted) setRows(data);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  async function removeDepartment() {
    if (!deleteTarget) return 'Không tìm thấy đơn vị.';
    const { kind, code } = deleteTarget;
    const response = await fetch('/api/backend/users/departments', {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, code }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null) as { message?: string } | null;
      return data?.message ?? 'Không thể xóa đơn vị.';
    }
    setRows((current) => current?.filter((row) => row.kind !== kind || row.code !== code) ?? null);
    void onChanged();
    toast('success', 'Đã xóa đơn vị.');
    return null;
  }

  async function save(form: HTMLFormElement) {
    if (saving || (!creating && !selected)) return;
    const values = new FormData(form);
    const headId = Number(values.get('headId')) || null;
    const deputyId = Number(values.get('deputyId')) || null;
    if (headId !== null && headId === deputyId) {
      toast('warning', 'Chọn 2 cán bộ khác nhau.', dialog.current);
      return;
    }
    setSaving(true);
    try {
      const response = await fetch('/api/backend/users/departments', {
        method: creating ? 'POST' : 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(creating
          ? { kind: values.get('kind'), code: values.get('code'), name: values.get('name') }
          : { kind: selected?.kind, code: selected?.code, newCode: values.get('code'), name: values.get('name'), headId, deputyId }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null) as { message?: string } | null;
        toast('error', typeof data?.message === 'string' ? data.message : (creating ? 'Không thể tạo đơn vị.' : 'Không thể lưu thông tin đơn vị.'), dialog.current);
        return;
      }
      const updated = await response.json() as Department;
      if (creating) {
        setRows((current) => [...(current ?? []), updated].sort((a, b) => a.name.localeCompare(b.name, 'vi')));
        setKind(updated.kind);
        void onChanged();
      } else {
        setRows((current) => current?.map((row) => row.kind === updated.kind && row.code === selected?.code ? updated : row)
          .sort((a, b) => a.name.localeCompare(b.name, 'vi')) ?? null);
        if (updated.name !== selected?.name || updated.code !== selected?.code) void onChanged();
      }
      dialog.current?.close();
      toast('success', creating ? 'Đã tạo đơn vị.' : 'Đã cập nhật thông tin đơn vị.');
    } catch {
      toast('error', 'Không thể kết nối dịch vụ quản lý phòng ban.', dialog.current);
    } finally {
      setSaving(false);
    }
  }


  const search = useRecordSearch('Tìm mã, tên đơn vị hoặc cán bộ');
  const visibleRows = rows?.filter(row => row.kind === kind && search.matches(row.code, row.name, ...row.heads, ...row.deputies));

  return <>
    <section className="account-directory" aria-label="Quản lý đơn vị">
    <div className={admin.toolbar}>
      <div className={styles.activityTabs} role="group" aria-label="Loại đơn vị">
        {unitKinds.map((type) => <button key={type} type="button" aria-pressed={kind === type}
          onClick={() => setKind(type)}>{unitLabels[type]}</button>)}
      </div>
      <div className={admin.actions}>
        {search.control}
        <button type="button" className="button button-primary" aria-haspopup="dialog" disabled={!rows} onClick={() => {
          setCreating(true);
          dialog.current?.showModal();
        }}>Tạo đơn vị</button>
      </div>
    </div>

    <div className="workspace-table department-table" role="region" aria-label="Danh sách phòng ban" aria-busy={!rows && !failed} tabIndex={0}>
      <table>
        <caption>{unitLabels[kind]}{visibleRows && ` (${visibleRows.length})`}</caption>
        <thead><tr><th scope="col">Mã đơn vị</th><th scope="col">Tên đơn vị</th><th scope="col">Trưởng đơn vị</th><th scope="col">Phó đơn vị</th><th scope="col">Thao tác</th></tr></thead>
        <tbody>
          {visibleRows?.map((row) => <tr key={`${row.kind}:${row.code}`}>
            <th scope="row"><button type="button" className="text-button" aria-haspopup="dialog" onClick={() => {
              setSelected(row);
              dialog.current?.showModal();
            }}>{row.code}</button></th>
            <td>{row.name}</td>
            <td>{row.heads.join(', ') || 'Chưa có'}</td>
            <td>{row.deputies.join(', ') || 'Chưa có'}</td>
            <td><button type="button" className="text-button admin-table-action" aria-haspopup="dialog" onClick={() => {
              setDeleteTarget(row);
              deleteDialog.current?.showModal();
            }}>Xóa</button></td>
          </tr>)}
          {!rows && !failed && <tr><td colSpan={5}>Đang tải danh sách phòng ban…</td></tr>}
          {failed && <tr><td colSpan={5}>Không thể tải danh sách phòng ban. <button type="button" className="text-button" onClick={() => {
            setFailed(false);
            setAttempt((current) => current + 1);
          }}>Thử lại</button></td></tr>}
          {visibleRows?.length === 0 && <tr><td colSpan={5}>{search.term ? 'Không tìm thấy đơn vị phù hợp.' : 'Chưa có đơn vị.'}</td></tr>}
        </tbody>
      </table>
    </div>
    </section>
    <AdminActionDialog dialog={deleteDialog} title="Xóa đơn vị" message={
      `Xóa đơn vị ${deleteTarget?.name ?? ''} (${deleteTarget?.code ?? ''}) khỏi danh mục. Chỉ có thể xóa đơn vị chưa có dữ liệu liên kết.`
    } onConfirm={removeDepartment} />
    <dialog ref={dialog} id="department-details" className="surface face-guide department-dialog" aria-labelledby="department-details-title"
      onCancel={(event) => { if (saving) event.preventDefault(); }} onClose={() => { setSelected(null); setCreating(false); }}>
      <h2 id="department-details-title">{creating ? 'Tạo đơn vị' : 'Thông tin đơn vị'}</h2>
      <DialogCloseButton disabled={saving} onClose={() => dialog.current?.close()} />
      {(creating || selected) && <form className="department-grid" aria-busy={saving} onSubmit={(event) => {
        event.preventDefault();
        void save(event.currentTarget);
      }}>
        <label className="field department-wide">Tên đơn vị<input name="name" defaultValue={selected?.name} readOnly={saving} required maxLength={150} /></label>
        <label className="field">Mã đơn vị<input name="code" defaultValue={selected?.code} readOnly={saving || (selected?.kind === 'department' && selected.code.toUpperCase() === 'CTSV')} required maxLength={20} /></label>
        <label className="field">Loại đơn vị
          {selected ? <input value={unitLabels[selected.kind]} disabled /> :
            <SelectField name="kind" defaultValue={kind} disabled={saving}>
              {unitKinds.map((type) => <option key={type} value={type}>{unitLabels[type]}</option>)}
            </SelectField>}
        </label>
        {(['headId', 'deputyId'] as const).map((field) => {
          const holders = (field === 'headId' ? selected?.heads : selected?.deputies) ?? [];
          const candidates = selected?.candidates.filter(({ id, active }) => active || id === selected[field]) ?? [];
          return <label className="field" key={field}>
            <span>{leadershipFields[field]}</span>
            <SelectField name={field} defaultValue={holders.length > 1 ? '' : (selected?.[field] ?? 'none')} disabled={creating || saving} required>
              {holders.length > 1 && <option value="" disabled>Chọn lại ({holders.join(', ')})</option>}
              <option value="none">{candidates.length ? 'Chưa có' : 'Chưa có tài khoản'}</option>
              {candidates.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </SelectField>
          </label>;
        })}
        <div className="face-guide-actions">
          <button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Đang lưu…' : creating ? 'Tạo đơn vị' : 'Lưu'}</button>
        </div>
      </form>}
    </dialog>
  </>;
}
