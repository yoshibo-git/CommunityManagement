'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { WorkspaceData } from '@/lib/workspace';
import { ActivityDocumentField, type ActivityDocument } from './activity-document-field';
import { DialogCloseButton } from './dialog-close-button';
import { Icon } from './icon';
import { SelectField } from './select-field';
import { useToast } from './toast';
import styles from './workspace.module.css';

const statusLabels: Record<string, string> = { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối' };
type Evidence = WorkspaceData['evidence'][number];
const fileUrl = (item: Evidence) => `/api/backend/evidence/${item.id}/file`;

export function EvidenceRecords({ items, manager = false, canSubmit = false }: { manager?: boolean; canSubmit?: boolean; items: WorkspaceData['evidence'] }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(manager ? 'pending' : '');
  const [active, setActive] = useState<Evidence | 'new' | null>(null);
  const keyword = search.trim().toLocaleLowerCase('vi');
  const visible = items.filter(item => (!status || item.status === status) &&
    [item.name, item.organization, item.sender].some(value => value?.toLocaleLowerCase('vi').includes(keyword)));

  return <section className={styles.activityList} aria-label="Minh chứng bên ngoài">
    <div className={`${styles.toolbar} ${styles.evidenceTools}`}>
      <label className={styles.evidenceSearch}>
        <Icon name="search" />
        <input type="search" aria-label="Tìm kiếm minh chứng" placeholder={manager ? "Tìm người nộp, hoạt động hoặc đơn vị" : "Tìm hoạt động hoặc đơn vị tổ chức"}
          value={search} onChange={event => setSearch(event.target.value)} />
      </label>
      <SelectField aria-label="Trạng thái minh chứng" value={status} onChange={event => setStatus(event.target.value)}>
        <option value="">Tất cả trạng thái</option>
        {['pending', 'approved', 'rejected'].map(value => <option key={value} value={value}>{statusLabels[value]}</option>)}
      </SelectField>
      {canSubmit && <button type="button" className="button button-primary" aria-haspopup="dialog" onClick={() => setActive('new')}>
        <Icon name="upload" />Nộp minh chứng
      </button>}
    </div>
    <section className={styles.history} aria-labelledby="evidence-records-title">
      <header><h2 id="evidence-records-title">{manager ? 'Minh chứng tiếp nhận' : 'Minh chứng đã gửi'}</h2><span role="status">{visible.length} minh chứng</span></header>
      {visible.length ? <ul>{visible.map(item => <li key={item.id} className={styles.evidenceRow}>
        <div>
        <div className={styles.historyMeta}>
          {item.date ? <time dateTime={item.date}>{item.date.split('-').reverse().join('/')}</time> : 'Chưa có ngày tham gia'}
          <span>Bên ngoài</span>
        </div>
        <h3>{item.name}</h3>
        {item.sender && <p>Người nộp: {item.sender}</p>}
        <p>Ghi nhận <strong>{item.points > 0 && '+'}{item.points} điểm</strong>
          <span aria-hidden="true">•</span><span data-status={item.status}>{statusLabels[item.status] ?? 'Chưa xác định'}</span>
        </p>
        {item.reason && <p>Lý do xử lý: {item.reason}</p>}
        </div>
        <button type="button" className={`button ${styles.evidenceAction}`} data-manager={manager}
          aria-haspopup="dialog" onClick={() => setActive(item)}>{manager ? 'Chi tiết' : 'Chỉnh sửa'}</button>
      </li>)}</ul> : <p>{items.length ? 'Không tìm thấy minh chứng phù hợp.' : manager ? 'Chưa có minh chứng nào được gửi đến.' : 'Bạn chưa gửi minh chứng nào.'}</p>}
    </section>
    {active && (manager && active !== 'new'
      ? <EvidenceReview item={active} onClose={() => setActive(null)} />
      : <EvidenceSubmission item={active === 'new' ? null : active} canSubmit={canSubmit}
          onClose={() => setActive(null)} onSent={() => { setSearch(''); setStatus(''); }} />)}
  </section>;
}

function EvidenceReview({ item, onClose }: { item: Evidence; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const rejection = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [reason, setReason] = useState('');
  const [points, setPoints] = useState('');
  const toast = useToast();
  const router = useRouter();
  const pending = item.status === 'pending';
  const url = fileUrl(item);
  useEffect(() => { dialog.current?.showModal(); }, []);

  async function decide(action: 'approve' | 'reject') {
    if (!pending || saving) return;
    const approving = action === 'approve';
    const target = approving ? dialog.current : rejection.current;
    if (approving && (!Number.isInteger(Number(points)) || Number(points) <= 0)) {
      return toast('error', 'Vui lòng nhập số điểm nguyên dương.', target);
    }
    if (!approving && !reason.trim()) return toast('error', 'Vui lòng nhập lý do từ chối.', target);
    setSaving(true);
    try {
      const response = await fetch(`/api/backend/evidence/${item.id}/${action}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(approving ? { points: Number(points) } : { reason: reason.trim() }),
      });
      const result = await response.json();
      if (!response.ok || result?.status !== (approving ? 'approved' : 'rejected')) {
        if (response.status === 409) {
          rejection.current?.close();
          dialog.current?.close();
          router.refresh();
        }
        toast('error', result?.message || 'Không thể xử lý minh chứng.', response.status === 409 ? null : target);
        return;
      }
      rejection.current?.close();
      dialog.current?.close();
      toast('success', approving ? 'Đã duyệt minh chứng thành công.' : 'Đã từ chối minh chứng.');
      router.refresh();
    } catch {
      toast('error', 'Không thể xác nhận kết quả. Vui lòng kiểm tra lại danh sách.', target);
    } finally {
      setSaving(false);
    }
  }

  return <>
    <dialog ref={dialog} className={`surface task-detail-dialog ${styles.taskDialog}`} aria-labelledby="review-title"
      onClose={onClose} onCancel={event => { if (saving) event.preventDefault(); }}>
      <header><h2 id="review-title">Xác nhận minh chứng</h2><DialogCloseButton disabled={saving} onClose={() => dialog.current?.close()} /></header>
      <dl className={`activity-facts ${styles.reviewFacts}`}>
        <div><dt>Tên hoạt động</dt><dd>{item.name}</dd></div>
        <div><dt>Người nộp</dt><dd>{item.sender}</dd></div>
        <div><dt>Đơn vị tổ chức</dt><dd>{item.organization || 'Chưa có thông tin'}</dd></div>
        <div><dt>Ngày tham gia</dt><dd>{item.date?.split('-').reverse().join('/') || 'Chưa có thông tin'}</dd></div>
        <div><dt>Trạng thái</dt><dd>{statusLabels[item.status]}</dd></div>
        <div><dt>Mô tả hoạt động</dt><dd>{item.description || 'Chưa có mô tả'}</dd></div>
        {item.proposedPoints != null && <div><dt>Điểm đề xuất</dt><dd>{item.proposedPoints} điểm</dd></div>}
        {item.reason && <div><dt>Lý do từ chối</dt><dd>{item.reason}</dd></div>}
        {item.status === 'approved' && <div><dt>Điểm đã ghi nhận</dt><dd>+{item.points} điểm</dd></div>}
      </dl>
      <div className="field">
        <label className="field-label" htmlFor="review-evidence-file">Tệp minh chứng</label>
        <div className="activity-plan-upload">
          <input id="review-evidence-file" readOnly value="Minh chứng đã nộp" />
          <div className="activity-file-actions">
            <a href={url + '?download=1'} download className="button button-outline" aria-label="Tải xuống tệp minh chứng" title="Tải xuống"><Icon name="download" /></a>
            <a href={url} target="_blank" rel="noopener noreferrer" className="button button-outline" aria-label="Xem tệp minh chứng" title="Xem"><Icon name="eye" /></a>
          </div>
        </div>
      </div>
      {pending && <form className={styles.reviewActions} onSubmit={event => { event.preventDefault(); void decide('approve'); }}>
        <label className="field">Điểm hoạt động<input type="number" inputMode="numeric" min="1" max="2147483647" step="1"
          required disabled={saving} value={points} onChange={event => setPoints(event.target.value)} placeholder="Nhập số điểm" /></label>
        <button className="button" type="submit" disabled={saving}>Duyệt</button>
        <button className={`button ${styles.reject}`} type="button" disabled={saving} onClick={() => rejection.current?.showModal()}>Từ chối</button>
      </form>}
    </dialog>
    <dialog ref={rejection} className={`surface ${styles.taskDialog}`} aria-labelledby="reject-title" aria-describedby="reject-description"
      onCancel={event => { if (saving) event.preventDefault(); }}>
      <header><h2 id="reject-title">Xác nhận từ chối</h2><DialogCloseButton disabled={saving} onClose={() => rejection.current?.close()} /></header>
      <p id="reject-description" className={styles.evidenceDetails}>Bạn chắc chắn từ chối minh chứng <b>“{item.name} - {item.sender}”</b>?</p>
      <form onSubmit={event => { event.preventDefault(); void decide('reject'); }}>
        <label className="field">Lý do từ chối<textarea rows={4} required maxLength={2000} disabled={saving}
          value={reason} onChange={event => setReason(event.target.value)} /></label>
        <button type="submit" className={`button ${styles.reject}`} disabled={saving || !reason.trim()}>Xác nhận từ chối</button>
      </form>
    </dialog>
  </>;
}

function EvidenceSubmission({ item, canSubmit, onClose, onSent }: {
  item: Evidence | null; canSubmit: boolean; onClose: () => void; onSent: () => void;
}) {
  const editable = canSubmit && (!item || item.status === 'rejected');
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<ActivityDocument | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [today] = useState(() => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10));
  useEffect(() => { dialog.current?.showModal(); }, []);
  const toast = useToast();
  const router = useRouter();

  useEffect(() => () => {
    if (selected) URL.revokeObjectURL(selected.url);
  }, [selected]);

  async function submit(form: HTMLFormElement) {
    if (!editable || saving) return;
    if (!selected && !item) return setError('Vui lòng tải lên tệp minh chứng.');
    const body = new FormData(form);
    for (const field of ['name', 'organization', 'description']) {
      if (!String(body.get(field) ?? '').trim()) return setError('Vui lòng nhập đầy đủ thông tin hoạt động.');
    }
    setSaving(true);
    setError('');
    try {
      if (selected) body.set('evidence', selected.file);
      else if (item) {
        const original = await fetch(fileUrl(item), { cache: 'no-store' });
        const filename = original.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1];
        if (!original.ok || !filename) return setError('Không thể đọc tệp cũ. Vui lòng tải lên tệp mới.');
        body.set('evidence', await original.blob(), filename);
      }
      const response = await fetch('/api/backend/evidence', { method: 'POST', body });
      const result = await response.json();
      if (!response.ok || result?.status !== 'pending') {
        setError(typeof result?.message === 'string' ? result.message : 'Không thể gửi minh chứng. Vui lòng thử lại.');
        return;
      }
      dialog.current?.close();
      form.reset();
      setSelected(null);
      onSent();
      toast('success', 'Đã gửi minh chứng đến nhân viên quản lý.');
      router.refresh();
    } catch {
      setError('Không thể xác nhận kết quả gửi. Vui lòng kiểm tra danh sách trước khi thử lại.');
    } finally {
      setSaving(false);
    }
  }

  return <dialog className={`surface task-detail-dialog ${styles.taskDialog}`} ref={dialog} aria-labelledby="evidence-title" onClose={onClose}
      onCancel={event => { if (saving) event.preventDefault(); }}>
      <header><h2 id="evidence-title">{item ? 'Chỉnh sửa minh chứng' : 'Nộp minh chứng'}</h2><DialogCloseButton disabled={saving} onClose={() => dialog.current?.close()} /></header>
      {item && <p className={styles.evidenceDetails}>{editable
        ? `Lý do từ chối: ${item.reason || 'Chưa có thông tin'}. Khi xác nhận, bạn sẽ gửi một hồ sơ mới.`
        : `${statusLabels[item.status]}. Bạn chỉ có thể chỉnh sửa hồ sơ bị từ chối.`}</p>}
      <form onSubmit={event => { event.preventDefault(); void submit(event.currentTarget); }}>
        <fieldset disabled={saving} className={styles.evidenceFields}>
          <label className="field">Tên hoạt động<input name="name" defaultValue={item?.name} readOnly={!editable} maxLength={255} required /></label>
          <label className="field">Đơn vị tổ chức<input name="organization" defaultValue={item?.organization ?? ''} readOnly={!editable} maxLength={200} required /></label>
          <label className="field">Ngày tham gia<input name="date" type="date" defaultValue={item?.date ?? ''} readOnly={!editable} max={today} required /></label>
          <label className="field">Mô tả hoạt động<textarea name="description" defaultValue={item?.description ?? ''} readOnly={!editable} rows={3} maxLength={65535} required /></label>
          <label className="field">Điểm đề xuất
            <input name="proposedPoints" type="number" inputMode="numeric" min={1} max={2147483647} step={1}
              defaultValue={item?.proposedPoints ?? ''} readOnly={!editable} placeholder={editable ? 'Không bắt buộc' : 'Không có đề xuất'} />
          </label>
          <ActivityDocumentField external label="Tệp minh chứng" documentLabel="minh chứng" selected={selected}
            savedName={item && 'Minh chứng đã nộp'} savedUrl={item && fileUrl(item)}
            removed={false} disabled={saving || !editable} onSelect={value => { setSelected(value); setError(''); }} onRemove={() => setSelected(null)} />
        </fieldset>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className={styles.taskActions}><button type="submit" className="button" disabled={saving || !editable}>{saving ? 'Đang gửi…' : item ? 'Xác nhận' : 'Nộp minh chứng'}</button></div>
      </form>
    </dialog>;
}
