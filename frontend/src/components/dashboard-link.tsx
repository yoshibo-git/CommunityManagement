import Link from 'next/link';

import type { WorkspaceData } from '@/lib/workspace';

export function DashboardLink({ user, onNavigate }: { user: Pick<WorkspaceData['user'], 'role' | 'name'>; onNavigate?: () => void }) {
  const admin = user.role === 'admin';
  return <Link className="button button-outline dashboard-link" href={admin ? '/system?view=accounts' : '/system?view=overview'}
    aria-label={user.name} title={admin ? 'Mở trang tài khoản' : 'Mở trang tổng quan'} prefetch={false} onClick={onNavigate}>
    <span>{user.name}</span>
  </Link>;
}
