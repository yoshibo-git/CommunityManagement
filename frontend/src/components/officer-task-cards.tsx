'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { taskStatus, taskTypes, titleWithDates, type SystemActivity } from '@/lib/workspace';
import { activitiesUrl, displayDate } from '@/lib/officer-activities';
import { OfficerListFilters } from './officer-list-filters';
import { TaskCompletion } from './task-completion';
import { ActivityMedia } from './activity-media';
import { SelectField } from './select-field';
import { Icon } from './icon';
import card from '../features/public-portal/public-portal.module.css';
import styles from './workspace.module.css';

export type AssignedActivity = Pick<SystemActivity, 'id' | 'name' | 'status' | 'startAt' | 'endAt' | 'imageUrl' | 'location' | 'locationNote'> & {
  points?: number; tasks: (SystemActivity['tasks'][number] & { assignee?: string })[];
};
const roleOptions = Object.entries(taskTypes).map(([value, label]) => ({ value, label }));

export function OfficerTaskCards({ activities, linkToActivity = false, student = false, manager = false }: {
  activities: AssignedActivity[]; linkToActivity?: boolean; student?: boolean; manager?: boolean;
}) {
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [reviewTab, setReviewTab] = useState(false);
  const [status, setStatus] = useState('');
  const [now, setNow] = useState(0);
  useEffect(() => {
    let timer: number;
    function update() {
      const time = Date.now();
      setNow(time);
      const next = activities.flatMap(a => a.tasks.map(t => Date.parse(t.deadlineAt ?? '') + 1))
        .reduce((min, n) => n > time ? Math.min(min, n) : min, Infinity);
      if (Number.isFinite(next)) timer = window.setTimeout(update, Math.min(next - time, 2147483647));
    }
    update();
    return () => clearTimeout(timer);
  }, [activities]);
  const keyword = search.trim().toLocaleLowerCase('vi');
  const tasks = activities.flatMap(activity => activity.tasks.map(task => ({
    task, activity, state: ['completed', 'pending_review'].includes(task.status) ? task.status :
      now > Date.parse(task.deadlineAt ?? '') ? 'overdue' : 'assigned',
  })));
  const visible = tasks.filter(({ task, activity, state }) =>
    (!reviewTab || state === 'pending_review' || (!manager && state === 'completed')) &&
    (!status || state === status) && (!type || task.type === type) &&
    [task.name, activity.name].some(name => name.toLocaleLowerCase('vi').includes(keyword)))
    .sort((a, b) => Number(a.task.status === 'completed') - Number(b.task.status === 'completed'));
  const filtered = search || type || status;

  return <section className={styles.activityList} aria-label="Danh sách nhiệm vụ">
    <div className={styles.toolbar}>
      <section className={styles.activityTabs} role="group" aria-label="Nhóm nhiệm vụ">
        <button type="button" aria-pressed={!reviewTab} onClick={() => { setReviewTab(false); setStatus(''); }}>Tất cả nhiệm vụ</button>
        <button type="button" aria-pressed={reviewTab} onClick={() => { setReviewTab(true); setStatus(''); }}>
          {manager ? 'Chờ xác nhận' : 'Đã xác nhận'}
        </button>
      </section>
      <button className={styles.filterToggle} type="button" aria-expanded={filtersOpen}
        aria-controls="task-filters" onClick={() => setFiltersOpen(value => !value)}>
        <Icon name="search" />Tìm kiếm và bộ lọc
        {!filtersOpen && filtered && <span>Đang áp dụng</span>}
        <Icon name="chevronDown" />
      </button>
      <div className={styles.taskFilters} id="task-filters" hidden={!filtersOpen}>
        <OfficerListFilters search={search} placeholder="Nhập tên nhiệm vụ hoặc hoạt động" onSearch={setSearch}
          filterLabel="Loại nhiệm vụ" filter={type} onFilter={setType} options={roleOptions}>
          {!(manager && reviewTab) && <label className="field">Trạng thái
            <SelectField value={status} onChange={event => setStatus(event.target.value)}>
              <option value="">Tất cả</option>
              {!reviewTab && <option value="assigned">Chưa hoàn thành</option>}
              {!reviewTab && <option value="overdue">Quá hạn</option>}
              <option value="pending_review">Chờ xác nhận</option>
              <option value="completed">Hoàn thành</option>
            </SelectField>
          </label>}
        </OfficerListFilters>
      </div>
    </div>
    {visible.length > 0 && <div className={styles.grid}>
      {visible.map(({ task, activity, state }) => <article className={card.card} key={task.id} aria-labelledby={`task-${task.id}`}>
        <ActivityMedia src={activity.imageUrl} preview />
        <div className={card.body}>
          <div className={card.badges}>
            <span className="status-label" data-status={state}>{taskStatus(state)}</span>
            {student && activity.points != null && <span className={card.points}>+{activity.points} điểm</span>}
          </div>
          <h3 id={`task-${task.id}`}>{linkToActivity
            ? <Link className={card.cardLink} href={`${activitiesUrl}&activity=${activity.id}&from=tasks`} prefetch={false}>{activity.name}</Link>
            : activity.name}{titleWithDates('', activity.startAt, activity.endAt)}</h3>
          <strong data-task-name="">{task.name}</strong>
          {task.description && <p className={card.description}>{task.description}</p>}
          <p><Icon name="document" /><span>{taskTypes[task.type ?? ''] ?? 'Chưa xác định'}{manager && task.assignee && ` - ${task.assignee}`}</span></p>
          <p><Icon name="location" />{[activity.locationNote, activity.location].filter(Boolean).join(' — ') || 'Chưa có địa điểm'}</p>
          <p><Icon name="calendar" />Hạn hoàn thành: {task.deadlineAt
            ? <time dateTime={task.deadlineAt}>{displayDate(task.deadlineAt)}</time> : 'Chưa có thông tin'}</p>
        </div>
        <footer className={card.controls}>
          <TaskCompletion card proxy={manager} review={manager} assignee={task.assignee} activityId={activity.id} activityTitle={titleWithDates(activity.name, activity.startAt, activity.endAt)}
            taskId={task.id} name={task.name} status={task.status} description={task.description} type={task.type}
            startAt={task.startAt} endAt={task.endAt} deadlineAt={task.deadlineAt}
            enabled={!['draft', 'pending_approve', 'cancelled', 'issues'].includes(activity.status)} />
        </footer>
      </article>)}
    </div>}
    {!visible.length && <div className="surface workspace-empty">
      <p role="status">{tasks.length ? 'Không tìm thấy nhiệm vụ phù hợp.' : 'Chưa có nhiệm vụ được giao.'}</p>
    </div>}
  </section>;
}
