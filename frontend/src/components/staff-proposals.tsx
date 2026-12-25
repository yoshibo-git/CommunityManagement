import Link from 'next/link';
import { backendUrl } from '@/lib/backend';
import { StaffProposalsBoard, type StaffProposalSummary } from './staff-proposals-board';
import { PageHeader } from './workspace-layout';

export async function StaffProposals({ headers, before }: { headers: HeadersInit; before?: string }) {
  const url = backendUrl('proposals');
  if (before) url.searchParams.set('before', before);
  const response = await fetch(url, {
    headers,
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  const proposals = response?.ok ? ((await response.json()) as StaffProposalSummary[]) : null;

  return (
    <section className="container system-workspace">
      <PageHeader cover>
        <h1>Đề xuất hoạt động bên ngoài</h1>
      </PageHeader>
      {!proposals ? (
        <p className="surface workspace-empty" role="alert">
          Không thể tải đề xuất. Vui lòng thử lại.
        </p>
      ) : proposals.length === 0 ? (
        <div className="surface workspace-empty">
          <p>Chưa có đề xuất.</p>
        </div>
      ) : (
        <StaffProposalsBoard proposals={proposals} />
      )}
      {proposals?.length === 50 && (
        <Link className="button button-outline" href={`/system?view=proposals&before=${proposals[49].id_de_xuat}`}>
          Xem đề xuất cũ hơn
        </Link>
      )}
    </section>
  );
}
