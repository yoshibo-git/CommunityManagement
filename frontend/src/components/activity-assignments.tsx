import { titleWithDates, type SystemActivity } from '@/lib/workspace';
import { TaskCompletion } from './task-completion';

export function ActivityAssignments({ activity, canComplete = false, canCompleteOwn = false, manager = false }: {
  activity: Pick<SystemActivity, 'id' | 'name' | 'startAt' | 'endAt' | 'assignments'>; canComplete?: boolean; canCompleteOwn?: boolean; manager?: boolean;
}) {
  const rows = [...(activity.assignments ?? [])]
    .sort((first, second) => Number(second.type === 'leader') - Number(first.type === 'leader'));
  return <section className="surface activity-detail">
    <div className="activity-detail-section-heading"><h2>Phân công</h2></div>
    {rows.length > 0 ? <div className="activity-task-table" tabIndex={0} role="region" aria-label="Danh sách phân công">
      <table><thead><tr><th scope="col">Loại nhiệm vụ</th><th scope="col">Tên nhiệm vụ</th><th scope="col">Người phụ trách</th><th scope="col">Trạng thái</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id}>
        <td><TaskCompletion
          activityId={activity.id} activityTitle={titleWithDates(activity.name, activity.startAt, activity.endAt)}
          taskId={row.id} name={row.name} status={row.status} description={row.description}
          type={row.type} assignee={row.assignee} startAt={row.startAt} endAt={row.endAt}
          enabled={manager ? canComplete : canCompleteOwn && row.mine === true} /></td>
        <td>{row.name}</td><td>{row.assignee}</td>
        <td><span className="status-label" data-status={row.status}>{row.status === 'completed' ? 'Hoàn thành' : 'Chưa hoàn thành'}</span></td>
      </tr>)}</tbody></table>
    </div> : <p>Chưa có nhiệm vụ hiển thị.</p>}
  </section>;
}
