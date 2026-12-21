'use client';

import { useRecordSearch } from './record-search';
import { SelectField } from './select-field';
import { useEffect, useRef, useState } from 'react';
import { AdminActionDialog } from './admin-action-dialog';
import { useToast } from './toast';
import { Icon } from './icon';
import styles from './workspace.module.css';

type AttendanceResult = {
  registrationId?: number;
  username: string; name: string; faculty: string | null; checkIn: boolean; checkOut: boolean;
};
const sessionLabels = { check_in: 'Check-in', check_out: 'Check-out' };
type SessionType = keyof typeof sessionLabels;
type Review = { items: AttendanceResult[]; revision?: string; availableTypes?: SessionType[] };

function AttendanceMark({ present }: { present: boolean }) {
  return <span className={styles.attendanceMark} data-present={present}>
    {present && <Icon name="check" />}{present ? 'Có mặt' : 'Chưa ghi nhận'}
  </span>;
}

export function ActivityAttendanceResults({ activityId, readOnly = false }: { activityId: number; readOnly?: boolean }) {
  const [review, setReview] = useState<Review>();
  const items = review?.items;
  const [refresh, setRefresh] = useState(0);
  const [selection, setSelection] = useState<{ item: AttendanceResult; type: SessionType }>();
  const dialog = useRef<HTMLDialogElement>(null);
  const toast = useToast();
  const endpoint = `/api/backend/activities/${activityId}/attendance-review`;
  const [failed, setFailed] = useState(false);
  const [forbidden, setForbidden] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        const response = await fetch(endpoint, {
          cache: 'no-store', signal: abort.signal,
        });
        if (response.status === 403 && readOnly && !abort.signal.aborted) return setForbidden(true);
        if (!response.ok) throw new Error();
        const result = await response.json() as Review;
        if (!abort.signal.aborted) setReview(result);
      } catch {
        if (!abort.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => abort.abort();
  }, [endpoint, refresh, readOnly]);

  function reload() {
    setReview(undefined);
    setFailed(false);
    setRefresh(value => value + 1);
  }

  async function confirm() {
    if (!selection?.item.registrationId || !review?.revision) return 'Vui lòng tải lại kết quả.';
    const response = await fetch(endpoint, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ registrationId: selection.item.registrationId, type: selection.type, revision: review.revision }),
    });
    if (!response.ok && response.status !== 409) return 'Không thể bổ sung điểm danh. Vui lòng tải lại kết quả.';
    reload();
    if (response.ok) toast('success', `Đã bổ sung ${sessionLabels[selection.type]} cho ${selection.item.name}.`);
    else toast('error', 'Dữ liệu đã thay đổi hoặc không còn được phép bổ sung. Vui lòng kiểm tra lại danh sách.');
    return null;
  }

  function mark(item: AttendanceResult, type: SessionType) {
    const present = type === 'check_in' ? item.checkIn : item.checkOut;
    if (readOnly || present || !item.registrationId || !review?.revision || !review.availableTypes?.includes(type)) {
      return <AttendanceMark present={present} />;
    }
    return <button type="button" className={styles.addAttendance}
      aria-label={`Bổ sung ${sessionLabels[type]} cho ${item.name} · ${item.username}`}
      onClick={() => { setSelection({ item, type }); dialog.current?.showModal(); }}>Bổ sung</button>;
  }

  const search = useRecordSearch('Tìm mã số, họ tên hoặc khoa');
  const [filter, setFilter] = useState('');
  if (forbidden) return <p className={styles.detailPanel} role="status">Bạn không có quyền xem kết quả điểm danh của hoạt động này.</p>;
  const visible = items?.filter(item => search.matches(item.username, item.name, item.faculty) &&
    (!filter || (filter === 'entry' ? !item.checkIn : filter === 'exit' ? !item.checkOut : !item.checkIn && !item.checkOut)));
  return <section className={styles.assignmentPanel} aria-busy={!items && !failed}>
    <div className={styles.resultHeader}>
      <h2>Kết quả điểm danh</h2>
      {items && <span>{items.length} người đăng ký</span>}
    </div>
    {!!items?.length && <div className={styles.resultFilters}>
      {search.control}
      <SelectField aria-label="Ghi nhận điểm danh" value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="">Tất cả trạng thái</option>
        <option value="entry">Chưa ghi nhận Check-in</option>
        <option value="exit">Chưa ghi nhận Check-out</option>
        <option value="both">Thiếu cả hai lượt</option>
      </SelectField>
    </div>}
    {visible?.length ? <div className={`${styles.assignmentTable} ${styles.resultTable}`} tabIndex={0} role="region" aria-label="Kết quả điểm danh">
    <table>
      <thead><tr>{['Mã số sinh viên', 'Họ và tên', 'Khoa', 'Check-in', 'Check-out'].map((label) =>
        <th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>
        {visible?.map((item) => <tr key={item.username}>
          <th scope="row" data-label="Mã số sinh viên">{item.username}</th>
          <td data-label="Họ và tên"><strong>{item.name}</strong></td>
          <td data-label="Khoa">{item.faculty ?? 'Chưa phân khoa'}</td>
          <td data-label="Check-in">{mark(item, 'check_in')}</td>
          <td data-label="Check-out">{mark(item, 'check_out')}</td>
        </tr>)}
      </tbody>
    </table>
    </div> : <p role={failed ? 'alert' : 'status'}>
      {failed ? 'Không thể tải kết quả điểm danh.' : items?.length ? 'Không có kết quả phù hợp.'
        : items ? 'Chưa có người đăng ký.' : 'Đang tải kết quả điểm danh…'}
      {failed && <button type="button" className={styles.addAttendance} onClick={reload}>Thử lại</button>}
    </p>}
    {!readOnly && <AdminActionDialog closeInHeader dialog={dialog} title="Xác nhận điểm danh hộ" confirmLabel="Xác nhận" onConfirm={confirm}
      confirmClass="button button-primary"
      message={selection ? `Bạn xác nhận ${selection.item.name} (${selection.item.username}) có mặt và muốn bổ sung lượt ${sessionLabels[selection.type]}? Lượt này sẽ được tính khi chốt kết quả.` : ''} />}
  </section>;
}
