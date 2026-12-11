'use client';

import { useState } from 'react';
import Link from 'next/link';
import { activityStatusLabel } from '@/lib/workspace';
import { activitiesUrl, displayDate, remainingSeats, type ListedActivity } from '@/lib/officer-activities';
import { ActivityMedia } from './activity-media';
import { ActivityStatusLabel } from './activity-status-label';
import { OfficerListFilters } from './officer-list-filters';

export function OfficerActivityCards({ items, initialSearch, initialStatus }: {
  items: ListedActivity[]; initialSearch: string; initialStatus: string;
}) {
  const [search, setSearch] = useState(initialSearch);
  const [status, setStatus] = useState(initialStatus);
  const statuses = [...new Set(items.map((item) => item.status))];
  const keyword = search.trim().toLocaleLowerCase('vi');
  const visible = items.filter((item) => (!status || item.status === status) && item.name.toLocaleLowerCase('vi').includes(keyword));
  return <>
    <OfficerListFilters search={search} placeholder="Nhập tên hoạt động" onSearch={setSearch}
      filterLabel="Trạng thái hoạt động" filter={status} onFilter={setStatus}
      options={statuses.map((value) => ({ value, label: activityStatusLabel(value) }))} />
    {visible.length ? <div className="activity-list activity-scroll-list" tabIndex={0} role="region" aria-label="Danh sách thẻ hoạt động">
      {visible.map((activity) => <article className="surface activity-card" key={activity.id}>
        <ActivityMedia src={activity.imageUrl} />
        <div className="activity-card-top"><h2>{activity.name}</h2>
          <ActivityStatusLabel status={activity.status} /></div>
        <dl className="activity-facts">
          <div><dt>Thời gian</dt><dd>{displayDate(activity.startAt)}</dd></div>
          <div><dt>Địa điểm</dt><dd>{activity.location || 'Chưa có thông tin'}</dd></div>
          <div><dt>Số chỗ còn lại</dt><dd>{remainingSeats(activity)}</dd></div>
          <div><dt>Điểm hoạt động</dt><dd>{activity.points}</dd></div>
        </dl>
        <div className="activity-card-actions staff-card-actions">
          <Link className="button button-outline" prefetch={false}
            href={`${activitiesUrl}&${new URLSearchParams({ activity: String(activity.id), search, status })}`}>Xem chi tiết</Link>
        </div>
      </article>)}</div> : <div className="surface workspace-empty"><p role="status">Không tìm thấy hoạt động.</p></div>}
  </>;
}
