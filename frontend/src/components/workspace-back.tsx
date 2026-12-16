'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { activitiesUrl } from '@/lib/officer-activities';
import { isOfficerRole, officerReviewsUrl, officerWorkspaceUrl, type WorkspaceData } from '@/lib/workspace';
import { Icon } from './icon';
import styles from './workspace.module.css';

export function WorkspaceBack({ role }: { role: WorkspaceData['user']['role'] }) {
  const query = useSearchParams();
  const view = query.get('view');
  const editor = query.get('editor');
  const createAccount = view === 'accounts' && query.get('action') === 'create';
  const child = createAccount || editor || query.has('activity') || query.has('review');
  // Keep only the parent within this mounted workspace. Never retain a QR link.
  const [parent, setParent] = useState('');
  if (!child) {
    const source = query.has('qr') ? '' : query.size ? `/system?${query}` : '/system';
    if (source !== parent) setParent(source);
    return null;
  }

  function destination() {
    if (query.get('from') === 'home' && query.has('activity')) return '/#hoat-dong';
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
    if (editor || query.get('group') === 'upcoming') return '/system?view=activities&group=upcoming';
    if (query.get('group') === 'registered') return '/system?view=activities&group=registered';
    return '/system?view=activities';
  }

  return <Link className={styles.back} href={destination()} prefetch={false}>
    <Icon name="arrowLeft" />Quay lại
  </Link>;
}
