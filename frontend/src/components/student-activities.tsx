import { useId, useRef, useState } from 'react';
import { ActivityAttendanceTest } from './activity-attendance-test';
import { DialogCloseButton } from './dialog-close-button';
import attendanceStyles from './attendance-dialog.module.css';
import type { ComponentProps, ReactNode } from 'react';
import { activityStatusLabel, type SystemActivity } from '@/lib/workspace';
import { ActivityCard as SharedCard } from './activity-card';
import styles from './workspace.module.css';

export function Button({ primary, ...props }: Omit<ComponentProps<'button'>, 'className'> & { primary?: boolean }) {
  return <button type="button" className={primary ? styles.primary : styles.secondary} {...props} />;
}

function StatusBadge({ status, children }: { status: string; children: ReactNode }) {
  return <span className={styles.badge} data-status={status}>{children}</span>;
}

type ActivityCardProps = {
  activity: SystemActivity;
  detail: string;
  status: { code: string; label: string } | null;
  registrationLabel?: string;
  now: number;
  attendance: boolean;
  children: ReactNode;
};

export function ActivityCard({ activity, detail, status, registrationLabel, now, attendance, children }: ActivityCardProps) {
  return <SharedCard item={activity} detail={detail} titleId={`student-activity-${activity.id}`}
    description={activity.description} status={<>
      <StatusBadge status={status?.code ?? activity.status}>{status?.label ?? activityStatusLabel(activity.status)}</StatusBadge>
      {registrationLabel && activity.registrationStatus && <StatusBadge status={activity.registrationStatus}>{registrationLabel}</StatusBadge>}
    </>}>
    {attendance
      ? <AttendanceLauncher activity={activity} now={now} />
      : children}
  </SharedCard>;
}

export function AttendanceLauncher({ activity, now }: { activity: SystemActivity; now: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [openedAt, setOpenedAt] = useState<string>();
  return <>
    <Button primary aria-haspopup="dialog" onClick={() => {
      setOpenedAt(new Date(now).toISOString());
      dialog.current?.showModal();
    }}>Mở trình điểm danh</Button>
    <dialog className={attendanceStyles.dialog} ref={dialog} aria-labelledby={title} onClose={event => {
      if (event.target === event.currentTarget) setOpenedAt(undefined);
    }}>
      <header>
        <div><strong>Xác thực điểm danh 2 lớp</strong><h2 id={title}>{activity.name}</h2></div>
        <DialogCloseButton onClose={() => dialog.current?.close()} />
      </header>
      {openedAt && <ActivityAttendanceTest popup student activity={activity} serverTime={openedAt} />}
    </dialog>
  </>;
}
