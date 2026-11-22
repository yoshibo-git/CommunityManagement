'use client';

import { useEffect, useState } from 'react';

type RegistrationList = {
  total: number;
  items: { username: string; name: string; faculty: string | null; checkIn: boolean; checkOut: boolean }[];
};

export function ActivityRegistrationList({ activityId, requiresCheckout }: { activityId: number; requiresCheckout: boolean }) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<RegistrationList>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/backend/activities/${activityId}/registrations?page=${page}`, {
      cache: 'no-store', signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) throw new Error();
      const data = await response.json() as RegistrationList;
      if (!controller.signal.aborted) setResult(data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [activityId, page]);

  function goTo(nextPage: number) {
    setFailed(false);
    setLoading(true);
    setPage(nextPage);
  }

  return <div className="surface workspace-table" tabIndex={0} role="region" aria-label="Danh sách đăng ký">
    <table>
      <caption>Danh sách đăng ký{result ? ` (${result.total})` : ''}</caption>
      <thead><tr><th scope="col">Mã số sinh viên</th><th scope="col">Họ và tên</th><th scope="col">Khoa</th><th scope="col">Check-in</th><th scope="col">Check-out</th></tr></thead>
      <tbody>
        {!loading && !failed && result?.items.map((item) => <tr key={item.username}>
          <td>{item.username}</td><td>{item.name}</td><td>{item.faculty ?? 'Chưa phân khoa'}</td>
          <td>{item.checkIn ? 'Có mặt' : 'Chưa ghi nhận'}</td>
          <td>{item.checkOut ? 'Có mặt' : requiresCheckout ? 'Chưa ghi nhận' : 'Không bắt buộc'}</td>
        </tr>)}
        {(loading || failed || !result?.items.length) && <tr><td colSpan={5}>
          {loading ? <span role="status">Đang tải danh sách đăng ký…</span>
            : failed ? <span role="alert">Không thể tải danh sách đăng ký.</span> : 'Chưa có người đăng ký trên trang này.'}
        </td></tr>}
      </tbody>
    </table>
    {result && (result.total > 10 || page > 1) && <div className="workspace-pagination">
      <button type="button" className="button button-outline" disabled={loading || page === 1} onClick={() => goTo(page - 1)}>Trang trước</button>
      <span>Trang {page}</span>
      <button type="button" className="button button-outline" disabled={loading || page * 10 >= result.total} onClick={() => goTo(page + 1)}>Trang sau</button>
    </div>}
  </div>;
}
