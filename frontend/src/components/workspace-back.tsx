'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { activitiesUrl } from '@/lib/officer-activities';
import { isOfficerRole, officerReviewsUrl, officerWorkspaceUrl, type WorkspaceData } from '@/lib/workspace';
import { Icon } from './icon';
import { PageHeader } from './workspace-layout';
import styles from './workspace.module.css';

export function WorkspaceBack({ role }: { role: WorkspaceData['user']['role'] }) {
  const query = useSearchParams();
  const view = query.get('view');
  const editor = query.get('editor');
  const createAccount = role === 'admin' && (!view || view === 'accounts') && query.get('action') === 'create';
  const child = createAccount || editor || query.has('activity') || query.has('review');
  // Keep only the parent within this mounted workspace. Never retain a QR link.
  const [parent, setParent] = useState('');
  if (!child) {
    const source = query.has('qr') ? '' : query.size ? `/system?${query}` : '/system';
    if (source !== parent) setParent(source);
    return null;
  }

  function destination() {
    if (query.get('from') === 'home' && query.has('activity')) {
      return role === 'staff' ? '/system?view=activities' : '/#hoat-dong';
    }
    if (editor && /^\d+$/.test(editor)) return `/system?view=activities&activity=${editor}`;
    if (query.get('from') === 'tasks' && isOfficerRole(role)) return `${officerWorkspaceUrl}&section=tasks&tab=mine`;
    if (isOfficerRole(role) && query.has('activity') && (query.get('search') || query.get('status'))) {
      const filters = new URLSearchParams({ search: query.get('search') ?? '', status: query.get('status') ?? '' });
      return `${activitiesUrl}&${filters}`;
    }
    if (parent) return parent;
    if (createAccount) return '/system?view=accounts';
    if (query.has('proposal')) return '/system?view=proposals';
    if (isOfficerRole(role)) {
      if (!query.has('review')) return activitiesUrl;
      return query.get('tab') === 'history' ? `${officerReviewsUrl}&tab=history` : officerReviewsUrl;
    }
    if (view === 'attendance' || view === 'published') return `/system?view=${view}`;
    if (role === 'staff' && query.get('group') === 'review') return '/system?view=activities&group=review';
    if (role === 'staff' && query.get('group') === 'completed') return '/system?view=activities&group=completed';
    if (editor || query.get('group') === 'upcoming') return '/system?view=activities&group=upcoming';
    if (query.get('group') === 'registered') return '/system?view=activities&group=registered';
    return '/system?view=activities';
  }

  const creatingActivity = role === 'staff' && editor === 'new';
  const reviewTitle = !query.has('review') ? null : role === 'staff' ? 'Xét duyệt hoạt động'
    : isOfficerRole(role) ? 'Chi tiết xét duyệt' : null;
  if (reviewTitle || creatingActivity || createAccount || (query.has('activity') && !editor && !query.has('review') &&
    (['activities', 'published', 'attendance'].includes(view ?? '') ||
      (view === 'officer' && !['tasks', 'reviews'].includes(query.get('section') ?? ''))))) {
    return <PageHeader cover>
      <div className={styles.detailTitle}>
        <Link href={destination()} prefetch={false} aria-label="Quay lại" title="Quay lại">
          <Icon name="chevronDown" />
        </Link>
        {creatingActivity ? <h1 id="create-activity-title" tabIndex={-1}>{query.has('proposal') ? 'Tạo hoạt động đề xuất' : 'Tạo hoạt động'}</h1>
          : <h1>{createAccount ? 'Tạo tài khoản' : reviewTitle ?? 'Chi tiết hoạt động'}</h1>}
      </div>
    </PageHeader>;
  }
  return <Link className={styles.back} href={destination()} prefetch={false}>
    <Icon name="arrowLeft" />Quay lại
  </Link>;
}
