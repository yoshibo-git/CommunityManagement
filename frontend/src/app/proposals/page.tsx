import type { Metadata } from 'next';
import { ProposalForm } from '@/components/proposal-form';
import { redirect } from 'next/navigation';
import { backendUrl, sessionHeaders } from '@/lib/backend';

export const metadata: Metadata = { title: 'Đề xuất hoạt động' };

export default async function ProposalsPage() {
  const headers = await sessionHeaders();
  if (headers.Cookie) {
    let status: number | undefined;
    try { status = (await fetch(backendUrl('auth/session'), { headers, cache: 'no-store', signal: AbortSignal.timeout(10000) })).status; } catch { /* Do not render a guest form when session verification is unavailable. */ }
    if (status === 200) redirect('/');
    if (status !== 401) return <div className="container proposals-page"><h1>Đề xuất hoạt động</h1><p role="alert">Không thể xác minh phiên truy cập. Vui lòng thử lại.</p></div>;
  }
  return <div className="container proposals-page">
    <header className="page-heading">
      <span className="campus-label">Đề xuất hoạt động</span>
      <h1>Cùng xây dựng hoạt động ý nghĩa</h1>
      <p>Gửi kế hoạch hoạt động của đơn vị để nhà trường tiếp nhận và xem xét.</p>
      <nav className="proposal-index" aria-label="Các phần của đề xuất">
        <a href="#don-vi">Thông tin đơn vị</a>
        <a href="#noi-dung-hoat-dong">Nội dung hoạt động</a>
        <a href="#ke-hoach">Kế hoạch và xác nhận</a>
      </nav>
    </header>
    <ProposalForm />
  </div>;
}
