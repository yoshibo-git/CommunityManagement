'use client';

import { useState } from 'react';
import { AgendaEntry } from './activity-agenda';
import { activityStatusLabel } from '@/lib/workspace';
import { activitiesUrl, displayDate, remainingSeats, type ListedActivity } from '@/lib/officer-activities';
import { ActivityStatusLabel } from './activity-status-label';
import { OfficerListFilters } from './officer-list-filters';

export function OfficerActivityList({ items, initialSearch, initialStatus }: {
  items: ListedActivity[]; initialSearch: string; initialStatus: string;
}) {
  const [search, setSearch] = useState(initialSearch);
  const [status, setStatus] = useState(initialStatus);
  const statuses = [...new Set(items.map((item) => item.status))];
  const keyword = search.trim().toLocaleLowerCase('vi');
  const visible = items.filter((item) => (!status || item.status === status) && item.name.toLocaleLowerCase('vi').includes(keyword));
  return <section className="activity-results" aria-label="Kết quả hoạt động">
    <OfficerListFilters search={search} placeholder="Nhập tên hoạt động" onSearch={setSearch}
      filterLabel="Trạng thái hoạt động" filter={status} onFilter={setStatus}
      options={statuses.map((value) => ({ value, label: activityStatusLabel(value) }))} />
    <div className="activity-results-summary"><h2>Kết quả</h2><span role="status">{visible.length} hoạt động</span></div>
    {visible.length ? <div className="activity-results-list activity-scroll-list" tabIndex={0} role="region" aria-label="Danh sách hoạt động">
      {visible.map((activity) => <AgendaEntry key={activity.id} activity={activity}
        href={`${activitiesUrl}&${new URLSearchParams({ activity: String(activity.id), search, status })}`}
        time={displayDate(activity.startAt)} seats={<>Số chỗ còn lại · <span>{remainingSeats(activity)}</span></>}
        status={<ActivityStatusLabel status={activity.status} />} />)}</div> : <div className="surface workspace-empty"><p role="status">Không tìm thấy hoạt động.</p></div>}
  </section>;
}
