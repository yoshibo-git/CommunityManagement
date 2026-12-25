import { assigneeLabel, taskStatus, taskTypes, titleWithDates, type SystemActivity } from '@/lib/workspace';
import { TaskCompletion } from './task-completion';

import styles from './workspace.module.css';

export function ActivityAssignments({ activity, canComplete = false, canCompleteOwn = false, manager = false }: {
  activity: Pick<SystemActivity, 'id' | 'name' | 'startAt' | 'endAt' | 'assignments'>; canComplete?: boolean; canCompleteOwn?: boolean; manager?: boolean;
}) {
  const rows = [...(activity.assignments ?? [])]
    .sort((first, second) => Number(second.type === 'leader') - Number(first.type === 'leader'));
  const columns = ['Tên nhiệm vụ', 'Người phụ trách', 'Loại nhiệm vụ', 'Trạng thái'];
  const activityTitle = titleWithDates(activity.name, activity.startAt, activity.endAt);
  return <section className={styles.assignmentPanel}>
    <div className={styles.detailHeading}>
      <h2>{activity.name}</h2>
      <span className="field-hint">{rows.length} nhiệm vụ</span>
    </div>
    {rows.length > 0 ? <div className={styles.assignmentTable} tabIndex={0} role="region" aria-label="Danh sách phân công">
      <table><thead><tr>{columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
      <tbody>{rows.map(row => {
        const trigger = <TaskCompletion nameTrigger
          activityId={activity.id} activityTitle={activityTitle}
          taskId={row.id} name={row.name} status={row.status} description={row.description}
          type={row.type} assignee={assigneeLabel(row)} startAt={row.startAt} endAt={row.endAt}
          deadlineAt={row.deadlineAt} change={row.change} requestLimit={row.requestLimit}
          proxy={manager && row.mine === false} review={manager && row.mine === false}
          enabled={manager ? canComplete && row.mine === false : canCompleteOwn && row.mine === true} />;
        const status = <span className={styles.assignmentStatus} data-status={row.status}>{taskStatus(row.status)}</span>;
        return <tr key={row.id}>
          <th scope="row">{trigger}</th>
          <td data-label={columns[1]}>{row.status === 'reassignment' ? 'Chưa phân công' : assigneeLabel(row)}</td>
          <td data-label={columns[2]}>{taskTypes[row.type ?? ''] ?? 'Chưa xác định'}</td>
          <td data-label={columns[3]}>{status}
            {row.change?.status === 'pending' && row.change.kind === 'extension' && <p>Chờ gia hạn</p>}
          </td>
        </tr>;
      })}</tbody></table>
    </div> : <p>Chưa có nhiệm vụ hiển thị.</p>}
  </section>;
}
