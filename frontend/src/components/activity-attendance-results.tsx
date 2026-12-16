'use client';

import { useRecordSearch } from './record-search';
import { SelectField } from './select-field';
import { useEffect, useState } from 'react';

type AttendanceResult = {
  username: string; name: string; faculty: string | null; checkIn: boolean; checkOut: boolean;
};

export function ActivityAttendanceResults({ activityId }: { activityId: number }) {
  const [items, setItems] = useState<AttendanceResult[]>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/backend/activities/${activityId}/attendance-review`, {
          cache: 'no-store', signal: abort.signal,
        });
        if (!response.ok) throw new Error();
        const result = await response.json() as { items: AttendanceResult[] };
        if (!abort.signal.aborted) setItems(result.items);
      } catch {
        if (!abort.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => abort.abort();
  }, [activityId]);

  const search = useRecordSearch('Tìm mã số, họ tên hoặc khoa');
  const [filter, setFilter] = useState('');
  const visible = items?.filter(item => search.matches(item.username, item.name, item.faculty) &&
    (!filter || (filter === 'entry' ? !item.checkIn : !item.checkOut)));
  return <section className="record-register" aria-busy={!items && !failed}>
    <header className="record-register-heading"><h2>Kết quả điểm danh</h2>{items && <span>{items.length} người đăng ký</span>}</header>
    {!!items?.length && <div className="workspace-toolbar">
      {search.control}
      <label className="field">Ghi nhận điểm danh
        <SelectField value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">Tất cả</option>
          <option value="entry">Chưa ghi nhận Check-in</option>
          <option value="exit">Chưa ghi nhận Check-out</option>
        </SelectField>
      </label>
      <span role="status">{visible?.length} kết quả</span>
    </div>}
    <div className="workspace-table" tabIndex={0} role="region" aria-label="Kết quả điểm danh">
    <table>
      <thead><tr>{['Mã số sinh viên', 'Họ và tên', 'Khoa', 'Check-in', 'Check-out'].map((label) =>
        <th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>
        {visible?.map((item) => <tr key={item.username}>
          <td>{item.username}</td><td>{item.name}</td><td>{item.faculty ?? 'Chưa phân khoa'}</td>
          <td><span className="status-label" data-status={item.checkIn ? 'completed' : undefined}>{item.checkIn ? 'Có mặt' : 'Chưa ghi nhận'}</span></td>
          <td><span className="status-label" data-status={item.checkOut ? 'completed' : undefined}>{item.checkOut ? 'Có mặt' : 'Chưa ghi nhận'}</span></td>
        </tr>)}
        {!visible?.length && <tr><td colSpan={5}>
          {failed ? <span role="alert">Không thể tải kết quả điểm danh.</span>
            : items?.length ? 'Không có kết quả phù hợp.' : items ? 'Chưa có người đăng ký.' : <span role="status">Đang tải kết quả điểm danh…</span>}
        </td></tr>}
      </tbody>
    </table>
    </div>
  </section>;
}
