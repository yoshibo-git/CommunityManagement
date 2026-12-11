'use client';

import { useState } from 'react';
import Link from 'next/link';
import { titleWithDates, type SystemActivity } from '@/lib/workspace';
import { activitiesUrl, displayDate } from '@/lib/officer-activities';
import { OfficerListFilters } from './officer-list-filters';
import { TaskCompletion } from './task-completion';

type Assignment = SystemActivity['tasks'][number] & { description: string | null; type: string | null };
export type AssignedActivity = Pick<SystemActivity, 'id' | 'name' | 'status' | 'startAt' | 'endAt'> & { tasks: Assignment[] };

const taskLabels: Record<string, string> = {
  assigned: 'Được giao', in_progress: 'Đang thực hiện', pending_review: 'Chờ đánh giá', completed: 'Đã hoàn thành',
};
const roleLabels: Record<string, string> = { leader: 'Trưởng BTC', member: 'Thành viên BTC' };
const roleOptions = Object.entries(roleLabels).map(([value, label]) => ({ value, label }));

export function OfficerTaskCards({ activities, linkToActivity = false }: { activities: AssignedActivity[]; linkToActivity?: boolean }) {
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const keyword = search.trim().toLocaleLowerCase('vi');
  const tasks = activities.flatMap(({ id, name, status, startAt, endAt, tasks }) => tasks.map((task) => ({
    ...task, activity: name, activityId: id, activityTitle: titleWithDates(name, startAt, endAt),
    canComplete: !['draft', 'cancelled', 'issues'].includes(status),
  })));
  const visible = tasks.filter((task) => (!type || task.type === type) &&
    [task.name, task.activity].some((name) => name.toLocaleLowerCase('vi').includes(keyword)))
    .sort((a, b) => Number(a.status === 'completed') - Number(b.status === 'completed'));

  return <>
    <OfficerListFilters search={search} placeholder="Nhập tên nhiệm vụ hoặc hoạt động" onSearch={setSearch}
      filterLabel="Loại nhiệm vụ" filter={type} onFilter={setType} options={roleOptions} />
    {visible.map((task) => <article key={task.id} className="surface task-card">
      <div className="activity-card-top"><h2>{task.name}</h2>
        <span className="status-label" data-status={task.status}>{taskLabels[task.status] ?? 'Chưa xác định'}</span></div>
      <div className="task-card-context">{linkToActivity ? <Link href={`${activitiesUrl}&activity=${task.activityId}&from=tasks`} prefetch={false}>{task.activity}</Link>
        : task.activity} · <TaskCompletion activityId={task.activityId} activityTitle={task.activityTitle} taskId={task.id} name={task.name} status={task.status}
          description={task.description} type={task.type} startAt={task.startAt} endAt={task.endAt} enabled={task.canComplete} />
      </div>
      {task.description && <p>{task.description}</p>}
      {task.startAt && <p>Bắt đầu · <time dateTime={task.startAt}>{displayDate(task.startAt)}</time></p>}
      {task.endAt && <p>Kết thúc · <time dateTime={task.endAt}>{displayDate(task.endAt)}</time></p>}
    </article>)}
    {!visible.length && <div className="surface workspace-empty">
      <p role="status">{tasks.length ? 'Không tìm thấy nhiệm vụ phù hợp.' : 'Chưa có nhiệm vụ được giao.'}</p>
    </div>}
  </>;
}
