'use client';

import { useState } from 'react';
import { ActivityCard } from './activity-card';
import styles from './workspace.module.css';
import { activityStatusLabel } from '@/lib/workspace';
import { activitiesUrl, type ListedActivity } from '@/lib/officer-activities';
import { OfficerListFilters } from './officer-list-filters';

export function OfficerActivityList({ items, initialSearch, initialStatus }: {
  items: ListedActivity[]; initialSearch: string; initialStatus: string;
}) {
  const [search, setSearch] = useState(initialSearch);
  const [status, setStatus] = useState(initialStatus);
  const statuses = [...new Set(items.map((item) => item.status))];
  const keyword = search.trim().toLocaleLowerCase('vi');
  const visible = items.filter((item) => (!status || item.status === status) && item.name.toLocaleLowerCase('vi').includes(keyword));
  return <section className={styles.activityList} aria-label="Kết quả hoạt động">
    <OfficerListFilters search={search} placeholder="Nhập tên hoạt động" onSearch={setSearch}
      filterLabel="Trạng thái hoạt động" filter={status} onFilter={setStatus}
      options={statuses.map((value) => ({ value, label: activityStatusLabel(value) }))} />
    {visible.length ? <div className={`${styles.grid} ${styles.discoveryCards}`} tabIndex={0} role="region" aria-label="Danh sách hoạt động">
      {visible.map(activity => <ActivityCard key={activity.id} item={activity} titleId={`activity-${activity.id}`}
        detail={`${activitiesUrl}&${new URLSearchParams({ activity: String(activity.id), search, status })}`}
        status={<span className={styles.badge} data-status={activity.status}>{activityStatusLabel(activity.status)}</span>}
      />)}</div> : <div className="surface workspace-empty"><p role="status">Không tìm thấy hoạt động.</p></div>}
  </section>;
}
