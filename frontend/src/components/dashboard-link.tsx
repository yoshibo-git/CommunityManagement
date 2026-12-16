import Link from 'next/link';

export function DashboardLink({ name, onNavigate }: { name: string; onNavigate?: () => void }) {
  return <Link className="button button-outline dashboard-link" href="/system?view=overview"
    aria-label={name} title="Mở trang tổng quan" prefetch={false} onClick={onNavigate}>
    <span>{name}</span>
  </Link>;
}
