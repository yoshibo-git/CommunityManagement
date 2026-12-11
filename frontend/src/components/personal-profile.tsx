'use client';

import { useState } from 'react';
import type { WorkspaceData } from '@/lib/workspace';
import { useToast } from './toast';

function profileUserType(user: WorkspaceData['user']) {
  if (user.role === 'staff') return 'Nhân viên quản lý';
  if (user.role === 'can_bo_chuc_nang') {
    if (user.type === 'truong_phong' || user.type === 'truong_phong_ctsv') return 'Trưởng phòng';
    if (user.type === 'pho_phong' || user.type === 'pho_phong_ctsv') return 'Phó phòng';
    const unit = (user.departmentName || user.departmentId || '').trim().replace(/^phòng\s+/iu, '');
    return unit ? `Cán bộ phòng ${unit}` : 'Cán bộ chức năng';
  }
  if (user.role === 'can_bo_khoa') {
    if (user.type === 'truong_khoa') return 'Trưởng khoa';
    if (user.type === 'pho_khoa') return 'Phó khoa';
    const unit = (user.faculty || user.facultyId || '').trim().replace(/^khoa\s+/iu, '');
    return unit ? `Cán bộ khoa ${unit}` : 'Cán bộ chuyên môn';
  }
  return user.type === 'student' ? 'Sinh viên' : user.type === 'staff' ? 'Cán bộ' : 'Chưa xác định';
}

export function PersonalProfile({ user }: { user: WorkspaceData['user'] }) {
  const toast = useToast();
  const [phone, setPhone] = useState(user.phone);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  return <section className="surface profile-card">
    <div className="profile-header"><h2>Thông tin cá nhân</h2></div>
    <form onSubmit={async (event) => {
      event.preventDefault();
      if (!editing || pending) return;
      setPending(true);
      setError('');
      try {
        const response = await fetch('/api/backend/users/me', {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: draft.trim() || null }),
        });
        const result = await response.json() as { phone?: string | null; message?: string };
        if (!response.ok || (result.phone !== null && typeof result.phone !== 'string')) {
          const message = result.message ?? 'Không thể lưu số điện thoại. Vui lòng thử lại.';
          if (response.status === 400 || response.status === 422) setError(message);
          else toast('error', message);
          return;
        }
        setPhone(result.phone);
        setEditing(false);
        toast('success', 'Đã lưu số điện thoại.');
      } catch {
        toast('error', 'Không thể kết nối dịch vụ. Vui lòng thử lại.');
      } finally {
        setPending(false);
      }
    }}>
      <dl className="activity-facts">
        <div><dt>Họ và tên</dt><dd>{user.name}</dd></div>
        <div><dt>Email</dt><dd>{user.email}</dd></div>
        <div>
          <dt>{editing ? <label htmlFor="profile-phone">Số điện thoại</label> : 'Số điện thoại'}</dt>
          <dd>{editing
            ? <input id="profile-phone" type="tel" autoComplete="tel" maxLength={20} value={draft} disabled={pending} onChange={(event) => setDraft(event.target.value)} />
            : phone || 'Chưa cập nhật'}</dd>
        </div>
        <div><dt>Chức vụ</dt><dd>{profileUserType(user)}</dd></div>
        {user.role === 'can_bo_chuc_nang' || user.role === 'staff'
          ? <div><dt>Đơn vị</dt><dd>{user.departmentName || (user.role === 'staff' && user.faculty) || 'Chưa phân đơn vị'}</dd></div>
          : <div><dt>Khoa</dt><dd>{user.faculty || 'Chưa phân khoa'}</dd></div>}
      </dl>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="activity-card-actions profile-form-actions">
        {editing ? <>
          <button className="button button-primary" type="submit" disabled={pending}>{pending ? 'Đang lưu…' : 'Lưu'}</button>
          <button className="button button-outline" type="button" disabled={pending} onClick={() => {
            setError('');
            setEditing(false);
          }}>Đóng</button>
        </> : <button type="button" className="button button-primary" onClick={(event) => {
          event.preventDefault();
          setDraft(phone ?? '');
          setEditing(true);
        }}>Chỉnh sửa</button>}
      </div>
    </form>
  </section>;
}
