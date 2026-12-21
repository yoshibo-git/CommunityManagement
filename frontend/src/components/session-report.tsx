import type { SystemActivity } from '@/lib/workspace';
import { Icon } from './icon';
import styles from './workspace.module.css';

export const dateTime = (value: string | null) => value ? new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
}).format(new Date(value)) : 'Chưa có thông tin';

export function SessionReport({ activity, personal, now }: { activity: SystemActivity; personal: boolean; now: number }) {
  return <section className={styles.detailPanel}>
    <h2>{personal ? 'Kết quả điểm danh của bạn' : 'Lịch điểm danh'}</h2>
    {['check_in', 'check_out'].map(type => {
      const sessions = activity.sessions.filter(s => s.type === type);
      const passed = sessions.some(s => s.attended);
      const failed = sessions.length > 0 && sessions.every(s => s.attended === false &&
        (activity.status === 'completed' || (activity.status === 'pending_completed' && type === 'check_in') ||
          ['closed', 'manually_closed', 'locked'].includes(s.status) || Date.parse(s.endAt) <= now));
      const result = !activity.registrationStatus ? 'Chưa đăng ký' : passed ? 'Đạt' :
        ['cancelled', 'issues'].includes(activity.status) ? 'Không áp dụng' :
        !sessions.length ? 'Chưa có phiên' : failed ? 'Không đạt' : 'Chưa ghi nhận';
      return <div key={type} className={styles.sessionRow}>
        <Icon name="calendar" />
        <div><strong>{type === 'check_in' ? 'Check-in' : 'Check-out'}</strong>
          {sessions.map(s => <p key={s.id}>{dateTime(s.startAt)} – {dateTime(s.endAt)}</p>)}
          {!personal && !sessions.length && <p>Chưa có phiên</p>}
        </div>
        {personal && <strong data-result={result}>{result}</strong>}
      </div>;
    })}
  </section>;
}
