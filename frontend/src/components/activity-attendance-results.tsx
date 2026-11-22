'use client';

import { useEffect, useState } from 'react';

type AttendanceResult = {
  username: string; name: string; faculty: string | null; checkIn: boolean; checkOut: boolean;
};

export function ActivityAttendanceResults({ activityId, requiresCheckout }: { activityId: number; requiresCheckout: boolean }) {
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

  return <div className="surface workspace-table" tabIndex={0} role="region" aria-label="Kết quả điểm danh">
    <table>
      <caption>Kết quả điểm danh</caption>
      <thead><tr>{['Mã số sinh viên', 'Họ và tên', 'Khoa', 'Check-in', 'Check-out'].map((label) =>
        <th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>
        {items?.map((item) => <tr key={item.username}>
          <td>{item.username}</td><td>{item.name}</td><td>{item.faculty ?? 'Chưa phân khoa'}</td>
          <td>{item.checkIn ? 'Có mặt' : 'Chưa ghi nhận'}</td>
          <td>{item.checkOut ? 'Có mặt' : requiresCheckout ? 'Chưa ghi nhận' : 'Không bắt buộc'}</td>
        </tr>)}
        {!items?.length && <tr><td colSpan={5}>
          {failed ? <span role="alert">Không thể tải kết quả điểm danh.</span>
            : items ? 'Chưa có người đăng ký.' : <span role="status">Đang tải kết quả điểm danh…</span>}
        </td></tr>}
      </tbody>
    </table>
  </div>;
}
