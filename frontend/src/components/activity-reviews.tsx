'use client';

import Link from 'next/link';
import { BackLink } from './back-link';
import { useEffect, useState } from 'react';
import { ActivityAttendanceResults } from './activity-attendance-results';
import { OngoingActivityAction } from './ongoing-activity-action';
import type { SystemActivity } from '@/lib/workspace';

type Review = {
  id_yeu_cau_duyet: number; id_hoat_dong: number; lan_gui: number; trang_thai: string;
  name: string;
};
type Detail = Review & {
  name: string; description: string | null; scope: string; audience: string;
  detail: { thoi_gian_bat_dau: string; thoi_gian_ket_thuc: string; dia_diem: string; ghi_chu_dia_diem: string | null };
  points: number; capacity: number | null;
  ly_do_tu_choi: string | null; planName: string; letterName: string | null; activityStatus: string;
};
const labels: Record<string, string> = { pending: 'Chờ xét duyệt', approved: 'Đã duyệt', rejected: 'Từ chối', khoa: 'Khoa', khoa_hoc: 'Khóa học', toan_truong: 'Toàn trường' };
const date = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });

export function ActivityReviews({ reviewId, officer, activities }: { reviewId: number | null; officer: boolean; activities: SystemActivity[] | null }) {
  const [list, setList] = useState<Review[]>();
  const [item, setItem] = useState<Detail>();
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [results, setResults] = useState<number>();
  const endpoint = '/api/backend/activities/reviews';
  useEffect(() => {
    const controller = new AbortController();
    void fetch(reviewId === null ? endpoint : `${endpoint}/${reviewId}`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        if (reviewId === null) setList(await response.json() as Review[]);
        else setItem(await response.json() as Detail);
      })
      .catch(() => { if (!controller.signal.aborted) setError('Không thể tải hồ sơ xét duyệt.'); });
    return () => controller.abort();
  }, [reviewId]);
  async function decide(decision: 'approved' | 'rejected') {
    if (!item || saving) return;
    if (decision === 'rejected' && !reason.trim()) { setError('Nhập lý do từ chối.'); return; }
    setSaving(true);
    setError('');
    try {
      const response = await fetch(`${endpoint}/${item.id_yeu_cau_duyet}/decision`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision, reason }),
      });
      if (!response.ok) throw new Error();
      setItem({ ...item, trang_thai: decision, ly_do_tu_choi: decision === 'rejected' ? reason.trim() : null });
    } catch { setError('Không thể xử lý hồ sơ. Hãy tải lại và kiểm tra trạng thái.'); }
    finally { setSaving(false); }
  }
  return <div className="container workspace">
    <h1>Xét duyệt hoạt động</h1>
    {error && <p role="alert">{error}</p>}
    {reviewId === null ? <>
      <Link href={officer ? '/system?view=profile' : '/system?view=activities'}>{officer ? 'Hồ sơ cá nhân' : 'Quản lý hoạt động'}</Link>
      {list ? list.length ? <ul>{list.map((row) => <li key={row.id_yeu_cau_duyet}>
        <Link href={`/system?review=${row.id_yeu_cau_duyet}`}>{row.name} · Lần {row.lan_gui} · {labels[row.trang_thai]}</Link>
      </li>)}</ul> : <p>Chưa có hồ sơ xét duyệt.</p> : !error && <p role="status">Đang tải hồ sơ…</p>}
      {activities && <section className="surface">
        <h2>Xác nhận hoàn thành</h2>
        {activities.length === 0 && <p>Chưa có hoạt động chờ xác nhận.</p>}
        {activities.map((activity) => <article key={activity.id}>
          <h3>{activity.name}</h3>
          <button className="button button-outline" type="button" aria-expanded={results === activity.id} onClick={() => setResults(results === activity.id ? undefined : activity.id)}>Kết quả điểm danh</button>
          {results === activity.id && <ActivityAttendanceResults activityId={activity.id} />}
          <OngoingActivityAction activity={activity} action="finalize" enabled />
        </article>)}
      </section>}
    </> : <>
      <BackLink href="/system?view=reviews">Danh sách xét duyệt</BackLink>
      {item ? <section className="surface">
        <h2>{item.name}</h2>
        <p>Lần {item.lan_gui} · {labels[item.trang_thai]}</p>
        <p>{item.description}</p>
        <dl>
          <dt>Phạm vi</dt><dd>{item.audience || labels[item.scope]}</dd>
          <dt>Thời gian</dt><dd>{date.format(new Date(item.detail.thoi_gian_bat_dau))} – {date.format(new Date(item.detail.thoi_gian_ket_thuc))}</dd>
          <dt>Địa điểm</dt><dd>{item.detail.dia_diem}</dd>
          {item.detail.ghi_chu_dia_diem && <><dt>Ghi chú địa điểm</dt><dd>{item.detail.ghi_chu_dia_diem}</dd></>}
          <dt>Điểm hoạt động</dt><dd>{item.points}</dd>
          <dt>Giới hạn đăng ký</dt><dd>{item.capacity ?? 'Không giới hạn'}</dd>
          {item.ly_do_tu_choi && <><dt>Lý do từ chối</dt><dd>{item.ly_do_tu_choi}</dd></>}
        </dl>
        <ul><li><a href={`${endpoint}/${reviewId}/documents/plan?preview=1`} target="_blank" rel="noreferrer">Xem hoặc tải kế hoạch</a></li>
          {item.letterName && <li><a href={`${endpoint}/${reviewId}/documents/letter?preview=1`} target="_blank" rel="noreferrer">Xem hoặc tải công văn</a></li>}</ul>
        {officer && item.trang_thai === 'pending' && <div>
          <label htmlFor="rejection-reason">Lý do từ chối</label>
          <textarea id="rejection-reason" value={reason} maxLength={1000} onChange={(event) => setReason(event.target.value)} />
          <div className="activity-card-actions">
            <button className="button button-primary" type="button" disabled={saving} onClick={() => void decide('approved')}>Duyệt</button>
            <button className="button button-outline" type="button" disabled={saving} onClick={() => void decide('rejected')}>Từ chối</button>
          </div>
        </div>}
        {!officer && item.activityStatus === 'draft' && <Link href={`/system?view=activities&editor=${item.id_hoat_dong}`}>Mở hoạt động</Link>}
      </section> : !error && <p role="status">Đang tải hồ sơ…</p>}
    </>}
  </div>;
}
