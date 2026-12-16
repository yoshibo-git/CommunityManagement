import Link from 'next/link';
import { backendUrl } from '@/lib/backend';

export async function StaffProposals({ headers, before }: { headers: HeadersInit; before?: string }) {
  const url = backendUrl('proposals');
  if (before) url.searchParams.set('before', before);
  const response = await fetch(url, {
    headers, cache: 'no-store', signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  const proposals = response?.ok ? await response.json() as {
    id_de_xuat: number; ten_hoat_dong: string; trang_thai: string;
    don_vi_ben_ngoai: { ten_don_vi: string }; hoat_dong: { id_hoat_dong: number } | null;
  }[] : null;

  return <section className="container system-workspace">
    <header className="workspace-heading"><div><h1>Đề xuất hoạt động bên ngoài</h1>
      <p className="workspace-description">Xem kế hoạch được gửi và chuẩn bị hồ sơ trước khi chuyển xét duyệt.</p></div></header>
    {!proposals ? <p role="alert">Không thể tải đề xuất. Vui lòng thử lại.</p>
      : proposals.length === 0 ? <p className="surface workspace-empty">Chưa có đề xuất.</p>
      : <section className="proposal-inbox" aria-label="Danh sách đề xuất">
        <div className="activity-results-summary"><h2>Hồ sơ tiếp nhận</h2><span>{proposals.length} đề xuất</span></div>
        <ul>{proposals.map((item) => <li key={item.id_de_xuat}>
          <div><h3>{item.hoat_dong
            ? <Link className="activity-title" href={`/system?view=activities&activity=${item.hoat_dong.id_hoat_dong}`}>{item.ten_hoat_dong}</Link>
            : item.ten_hoat_dong}</h3><p>{item.don_vi_ben_ngoai.ten_don_vi}</p></div>
          <span className="status-label" data-status={item.trang_thai === 'pending' ? 'pending' : undefined}>{item.trang_thai === 'pending' ? 'Chờ xử lý' : 'Đã xử lý'}</span>
          {!item.hoat_dong && item.trang_thai === 'pending' ? <Link className="button button-outline" href={`/system?view=activities&editor=new&proposal=${item.id_de_xuat}`}>Chuẩn bị hồ sơ</Link> : null}
        </li>)}</ul>
      </section>}
    {proposals?.length === 50 && <Link className="button button-outline" href={`/system?view=proposals&before=${proposals[49].id_de_xuat}`}>Xem đề xuất cũ hơn</Link>}
  </section>;
}
