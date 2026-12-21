'use client';

import { useState, type ReactNode } from 'react';
import { ActivityAttendanceResults } from './activity-attendance-results';
import styles from './workspace.module.css';

export type DetailTab = 'overview' | 'assignments' | 'configuration' | 'results';

export function ActivityDetailTabs({ value, onChange, personal = false, officer = false }: {
  value: DetailTab; onChange: (tab: DetailTab) => void; personal?: boolean; officer?: boolean;
}) {
  return <div className={styles.activityTabs} role="group" aria-label="Nội dung chi tiết">
    <button type="button" aria-pressed={value === 'overview'} onClick={() => onChange('overview')}>Tổng quan</button>
    {!personal && <button type="button" aria-pressed={value === 'assignments'} onClick={() => onChange('assignments')}>Phân công</button>}
    {!officer && <button type="button" aria-pressed={value === 'configuration'} onClick={() => onChange('configuration')}>Điểm danh</button>}
    {!personal && <button type="button" aria-pressed={value === 'results'} onClick={() => onChange('results')}>Kết quả</button>}
  </div>;
}

export function OfficerActivityDetail({ activityId, overview, assignments, resultsAvailable }: {
  activityId: number; overview: ReactNode; assignments: ReactNode; resultsAvailable: boolean;
}) {
  const [tab, setTab] = useState<DetailTab>('overview');
  return <>
    <div className="workspace-detail-toolbar staff-activity-detail-toolbar">
      <ActivityDetailTabs value={tab} onChange={setTab} officer />
    </div>
    {tab === 'overview' && <div className="activity-detail-grid">{overview}</div>}
    {tab === 'assignments' && assignments}
    {tab === 'results' && (resultsAvailable
      ? <ActivityAttendanceResults activityId={activityId} readOnly />
      : <p className={styles.detailPanel}>Chưa có kết quả điểm danh.</p>)}
  </>;
}
