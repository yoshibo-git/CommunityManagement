'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { taskStatus, taskTypes, titleWithDates, type SystemActivity } from '@/lib/workspace';
import { activitiesUrl, displayDate } from '@/lib/officer-activities';
import { OfficerListFilters } from './officer-list-filters';
import { TaskCompletion } from './task-completion';
import { useAuth } from './auth-context';
import { SelectField } from './select-field';
import { Icon } from './icon';
import styles from './workspace.module.css';
import list from './task-list.module.css';

export type AssignedActivity = Pick<SystemActivity, 'id' | 'name' | 'status' | 'startAt' | 'endAt' | 'imageUrl' | 'location' | 'locationNote'> & {
  points?: number; tasks: (SystemActivity['tasks'][number] & { assignee?: string; assigneeCode?: string })[];
};
const roleOptions = Object.entries(taskTypes).map(([value, label]) => ({ value, label }));

export function OfficerTaskCards({ activities: source, linkToActivity = false, manager = false }: {
  activities: AssignedActivity[]; linkToActivity?: boolean; manager?: boolean;
}) {
  const { user } = useAuth();
  const activities = useMemo(() => source.filter(activity => activity.status !== 'cancelled'), [source]);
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
    task, activity, state: ['completed', 'pending_review', 'reassignment'].includes(task.status) ? task.status :
      now > Date.parse(task.deadlineAt ?? '') ? 'overdue' : 'assigned',
  })));
  const visible = tasks.filter(({ task, activity, state }) =>
    (!reviewTab || state === 'pending_review' || (manager ? task.change?.status === 'pending' : state === 'completed')) &&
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
              {manager && <option value="reassignment">Chờ phân công lại</option>}
              {!reviewTab && <option value="assigned">Chưa hoàn thành</option>}
              {!reviewTab && <option value="overdue">Quá hạn</option>}
              <option value="pending_review">Chờ xác nhận</option>
              <option value="completed">Hoàn thành</option>
            </SelectField>
          </label>}
        </OfficerListFilters>
      </div>
    </div>
    <div className={list.panel}>
      <header><h2>Danh sách nhiệm vụ</h2><span>{visible.length} nhiệm vụ</span></header>
      {!!visible.length && <div className={list.columns} aria-hidden="true">
        <span>Hoạt động</span><span>Người phụ trách</span><span>Trạng thái</span><span>Hạn hoàn thành</span><span>Thao tác</span>
      </div>}
      {visible.map(({ task, activity, state }) => {
        const title = titleWithDates(activity.name, activity.startAt, activity.endAt);
        const code = manager ? task.assigneeCode : user?.username;
        return <article className={list.row} key={task.id} aria-labelledby={`task-${task.id}`}>
          <div>
            <h3 id={`task-${task.id}`}>{linkToActivity
              ? <Link href={`${activitiesUrl}&activity=${activity.id}&from=tasks`} prefetch={false}>{activity.name}</Link>
              : activity.name}</h3>
            {activity.startAt && <p><Icon name="calendar" />{titleWithDates('', activity.startAt, activity.endAt)}</p>}
            <p><Icon name="location" />{activity.location || 'Chưa có địa điểm'}</p>
          </div>
          <div className={list.assignee}>
            <span>Người phụ trách</span>
            {state === 'reassignment' ? 'Chưa phân công' : manager ? task.assignee || 'Chưa có thông tin' : user?.name || 'Bạn'}
            {state !== 'reassignment' && code && <small>{code}</small>}
          </div>
          <div className={list.states}>
            <span className="status-label" data-status={state === 'assigned' ? task.status : state}>{state === 'assigned'
              ? task.status === 'in_progress' ? 'Đã nhận' : 'Chưa nhận'
              : taskStatus(state)}</span>
            {state !== 'reassignment' && task.change?.status === 'pending' && <span className="status-label" data-status="pending">
              {task.change.kind === 'transfer' ? 'Chờ chuyển giao' : 'Chờ gia hạn'}
            </span>}
          </div>
          <div className={list.deadline}><span>Hạn hoàn thành</span>
            {task.deadlineAt ? <time dateTime={task.deadlineAt}>{displayDate(task.deadlineAt)}</time> : 'Chưa có thông tin'}
          </div>
          <div className={list.actions}>
            <TaskCompletion card proxy={manager} review={manager} assignee={task.assignee} assigneeCode={code} activityId={activity.id} activityTitle={title}
              taskId={task.id} name={task.name} status={task.status} description={task.description} type={task.type}
              startAt={task.startAt} endAt={task.endAt} deadlineAt={task.deadlineAt} change={task.change} requestLimit={task.requestLimit}
              enabled={!['draft', 'pending_approve', 'cancelled', 'issues'].includes(activity.status)} />
          </div>
        </article>;
      })}
    </div>
    {!visible.length && <div className="surface workspace-empty">
      <p role="status">{tasks.length ? 'Không tìm thấy nhiệm vụ phù hợp.' : 'Chưa có nhiệm vụ được giao.'}</p>
    </div>}
  </section>;
}
