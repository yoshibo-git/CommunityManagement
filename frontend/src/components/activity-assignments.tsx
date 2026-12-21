import { assigneeLabel, titleWithDates, type SystemActivity } from '@/lib/workspace';
import { TaskCompletion, taskStatus, taskTypes } from './task-completion';

import styles from './workspace.module.css';

export function ActivityAssignments({ activity, staff = false, canComplete = false, canCompleteOwn = false, manager = false }: {
  staff?: boolean;
  activity: Pick<SystemActivity, 'id' | 'name' | 'startAt' | 'endAt' | 'assignments'>; canComplete?: boolean; canCompleteOwn?: boolean; manager?: boolean;
}) {
  const rows = [...(activity.assignments ?? [])]
    .sort((first, second) => Number(second.type === 'leader') - Number(first.type === 'leader'));
  const columns = staff ? ['Tên nhiệm vụ', 'Người phụ trách', 'Loại nhiệm vụ', 'Trạng thái']
    : ['Tên nhiệm vụ', 'Người phụ trách', 'Trạng thái', 'Loại nhiệm vụ'];
  const activityTitle = titleWithDates(activity.name, activity.startAt, activity.endAt);
  return <section className={staff ? styles.assignmentPanel : `activity-assignment-register ${styles.detailPanel}`}>
    <div className={styles.detailHeading}>
      <h2>{staff ? activity.name : 'Phân công'}</h2>
      <span className="field-hint">{rows.length} nhiệm vụ</span>
    </div>
    {rows.length > 0 ? <div className={staff ? styles.assignmentTable : 'activity-task-table'} tabIndex={0} role="region" aria-label="Danh sách phân công">
      <table><thead><tr>{columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
      <tbody>{rows.map(row => {
        const trigger = <TaskCompletion nameTrigger={staff}
          activityId={activity.id} activityTitle={activityTitle}
          taskId={row.id} name={row.name} status={row.status} description={row.description}
          type={row.type} assignee={assigneeLabel(row)} startAt={row.startAt} endAt={row.endAt}
          deadlineAt={row.deadlineAt} proxy={manager && row.mine === false} review={manager && row.mine === false}
          enabled={manager ? canComplete && row.mine === false : canCompleteOwn && row.mine === true} />;
        const status = <span className={staff ? styles.assignmentStatus : 'status-label'} data-status={row.status}>{taskStatus(row.status)}</span>;
        return <tr key={row.id}>
          <th scope="row">{staff ? trigger : row.name}</th>
          <td data-label={columns[1]}>{staff ? assigneeLabel(row) : row.assignee}</td>
          <td data-label={columns[2]}>{staff ? taskTypes[row.type ?? ''] ?? 'Chưa xác định' : status}</td>
          <td data-label={columns[3]}>{staff ? status : trigger}</td>
        </tr>;
      })}</tbody></table>
    </div> : <p>Chưa có nhiệm vụ hiển thị.</p>}
  </section>;
}
