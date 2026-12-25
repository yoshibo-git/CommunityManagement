'use client';

import { useRouter } from 'next/navigation';
import styles from './attendance-dialog.module.css';
import workspace from './workspace.module.css';
import { Icon } from './icon';

import { useEffect, useRef, useState } from 'react';
import { FaceEnrollment } from './face-enrollment';
import { PinnedLocationMap } from './location-picker';
import type { SystemActivity } from '@/lib/workspace';
import { useToast } from './toast';

const sessionTypes = ['check_in', 'check_out'] as const;

export function ActivityAttendanceTest({ student, activity, serverTime, initialProof, popup = false }: {
  popup?: boolean; student: boolean; activity: SystemActivity; serverTime: string; initialProof?: { proof: string; sessionId: number };
}) {
  const router = useRouter();
  const snapshot = Date.parse(serverTime);
  const [clock, setClock] = useState(snapshot);
  const now = Math.max(snapshot, clock);
  useEffect(() => {
    if (!student || !activity.registrationStatus || !activity.sessions.length) return;
    const started = performance.now();
    const timer = window.setInterval(() => setClock(snapshot + performance.now() - started), 1000);
    return () => window.clearInterval(timer);
  }, [activity.registrationStatus, activity.sessions.length, snapshot, student]);
  const [type, setType] = useState(() => activity.sessions.find((session) => session.id === initialProof?.sessionId)?.type ??
    activity.sessions.find((session) => session.status === 'open' && Date.parse(session.startAt) <= snapshot && snapshot < Date.parse(session.endAt))?.type ??
    (activity.status === 'pending_completed' ? 'check_out' : 'check_in'));
  const [confirmed, setConfirmed] = useState<number[]>([]);
  const session = activity.sessions.find((item) => item.type === type);
  const start = session ? Date.parse(session.startAt) : null;
  const end = session ? Date.parse(session.endAt) : null;
  const closedByActivity = ['completed', 'issues', 'cancelled'].includes(activity.status) ||
    (activity.status === 'pending_completed' && type === 'check_in');
  const ended = !!session && (closedByActivity || ['closed', 'manually_closed', 'locked'].includes(session.status) ||
    (end !== null && now >= end));
  const attended = !!session && (session.attended || confirmed.includes(session.id));
  const open = !!session && !ended && session.status === 'open' && start !== null && start <= now &&
    ['published', 'pending', 'progress', 'pending_completed'].includes(activity.status);
  const seconds = Math.max(0, Math.ceil((((open ? end : start) ?? now) - now) / 1000));
  const countdown = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((value) => String(value).padStart(2, '0')).join(':');

  return <section id={popup ? undefined : 'activity-attendance'} className={popup ? styles.station : `${styles.station} ${styles.inline}`}>
    {!popup && <h2>Xác thực điểm danh 2 lớp</h2>}
    <header>
    <div className={workspace.activityTabs} role="group" aria-label="Phiên điểm danh">
      {sessionTypes.map((item) => <button type="button" key={item}
        aria-pressed={type === item} onClick={() => setType(item)}>{item === 'check_in' ? 'Check-in' : 'Check-out'}</button>)}
    </div>
    {!attended && !ended && (open || (start !== null && now < start)) &&
      <p role="timer">{open ? 'Còn lại' : 'Vui lòng đợi'} <strong>{countdown}</strong></p>}
    </header>
    <div className="attendance-station-body">
    {attended ? <p role="status">Bạn đã điểm danh phiên này.</p>
      : ended && activity.registrationStatus ? <p role="status">Bạn đã bỏ lỡ thực hiện điểm danh.</p>
        : session ? <AttendanceVerification key={session.id} student={student} activityId={activity.id} sessionId={session.id}
          registered={activity.registrationStatus === 'registered'} location={activity.attendanceLocation} radius={session.radius}
          initialProof={initialProof?.sessionId === session.id ? initialProof.proof : undefined}
          sessionOpen={open}
          onConfirmed={() => {
            setConfirmed((current) => [...current, session.id]);
            router.refresh();
          }} />
          : <p>Chưa có phiên {type === 'check_in' ? 'Check-in' : 'Check-out'}.</p>}
    </div>
  </section>;
}

function AttendanceVerification({ student, activityId, sessionId, registered, location, radius, initialProof, sessionOpen, onConfirmed }: {
  radius?: number | null;
  student: boolean; activityId: number; sessionId: number; registered: boolean; location?: SystemActivity['attendanceLocation'];
  initialProof?: string; sessionOpen: boolean; onConfirmed: () => void;
}) {
  const [proof, setProof] = useState(initialProof);
  const [preparing, setPreparing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const enabled = student && registered && sessionOpen;
  const [faceVerified, setFaceVerified] = useState(false);
  const [gpsVerified, setGpsVerified] = useState(false);
  const [locating, setLocating] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [method, setMethod] = useState<'gps' | 'face'>('gps');
  const complete = gpsVerified && faceVerified;
  const useFace = !faceVerified && (gpsVerified || method === 'face');
  const busy = preparing || locating || cameraOpen || confirming;
  const faceDialog = useRef<HTMLDialogElement>(null);
  const toast = useToast();

  const [error, setError] = useState('');

  function renewVerification() {
    setProof(undefined);
    setFaceVerified(false);
    setGpsVerified(false);
  }

  async function prepare() {
    if (proof) return proof;
    setPreparing(true);
    try {
      const response = await fetch(`/api/backend/activities/${activityId}/attendance/prepare`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId }),
      });
      const result = await response.json() as { proof?: string; message?: string };
      if (!response.ok || !result.proof) {
        setError(result.message ?? 'Không thể bắt đầu điểm danh.');
        return;
      }
      setProof(result.proof);
      return result.proof;
    } catch {
      setError('Không thể bắt đầu điểm danh. Vui lòng thử lại.');
    } finally {
      setPreparing(false);
    }
  }

  async function openCamera() {
    if (!enabled || preparing || confirming) return;
    if (!await prepare()) return;
    setFaceVerified(false);
    faceDialog.current?.showModal();
    setCameraOpen(true);
  }

  async function verifyGps() {
    if (!enabled || preparing || locating || confirming) return;
    setGpsVerified(false);
    if (!navigator.geolocation || !window.isSecureContext) {
      setError('Hãy mở trang qua localhost hoặc HTTPS để dùng GPS.');
      return;
    }
    setLocating(true);
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }));
      const activeProof = await prepare();
      if (!activeProof) return;
      const { latitude, longitude, accuracy } = position.coords;
      const response = await fetch(`/api/backend/activities/${activityId}/attendance/gps`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Attendance-Proof': activeProof },
        body: JSON.stringify({ latitude, longitude, accuracy, timestamp: position.timestamp }),
      });
      const result = await response.json() as { verified?: boolean; code?: string; message?: string };
      if (!response.ok || result.verified !== true) {
        if (result.code === 'QR_EXPIRED') renewVerification();
        setError(result.message ?? 'Không thể xác thực vị trí GPS.');
        return;
      }
      setGpsVerified(true);
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      setError(code === 1 ? 'Hãy cấp quyền vị trí trong trình duyệt rồi thử lại.'
        : code === 3 ? 'Đã hết thời gian lấy vị trí GPS. Vui lòng quét lại.' : 'Không thể xác thực vị trí GPS. Vui lòng thử lại.');
    } finally {
      setLocating(false);
    }
  }

  async function confirmAttendance(dialog: HTMLDialogElement | null) {
    if (!enabled || !proof || confirming || !faceVerified || !gpsVerified) return;
    setConfirming(true);
    try {
      const response = await fetch(`/api/backend/activities/${activityId}/attendance/confirm`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Attendance-Proof': proof }, body: '{}',
      });
      const result = await response.json() as { confirmed?: boolean; code?: string; message?: string };
      if (!response.ok || result.confirmed !== true) {
        if (result.code === 'PROOF_MISSING' || result.code === 'QR_EXPIRED') renewVerification();
        setError(result.message ?? 'Không thể lưu kết quả điểm danh.');
        return;
      }
      onConfirmed();
      toast('success', 'Đã lưu kết quả điểm danh.', dialog?.isConnected && dialog.open ? dialog : null);
    } catch {
      renewVerification();
      setError('Không thể xác nhận kết quả. Vui lòng thực hiện lại hai bước xác thực.');
    } finally {
      setConfirming(false);
    }
  }

  return <>
    <div className={styles.verification}>
      <div className={styles.methods} role="group" aria-label="Chọn cách xác thực">
        <button type="button" disabled={busy || gpsVerified || !enabled} aria-pressed={!complete && !useFace}
          data-done={gpsVerified} onClick={() => { setMethod('gps'); setError(''); }}>
          {gpsVerified && <Icon name="check" />}{gpsVerified ? 'Đã xác thực GPS' : 'Xác thực GPS'}
        </button>
        <button type="button" disabled={busy || faceVerified || !enabled} aria-pressed={useFace}
          data-done={faceVerified} onClick={() => { setMethod('face'); setError(''); }}>
          {faceVerified && <Icon name="check" />}{faceVerified ? 'Đã xác thực khuôn mặt' : 'Xác thực khuôn mặt'}
        </button>
      </div>
      <p className={styles.radius}>Bán kính điểm danh: <strong>{radius != null ? `${radius} m` : 'Chưa cấu hình'}</strong></p>
      <div className={styles.stage}>
        {!complete && !useFace && location ? <PinnedLocationMap {...location} /> :
        <div aria-hidden="true">{complete ? <Icon name="check" /> : useFace
          ? <svg viewBox="0 0 48 48" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <path d="M5 14V5h9m20 0h9v9M5 34v9h9m20 0h9v-9M16 17v4m16-4v4m-8-4v9h-3m-5 5q8 8 16 0" />
          </svg> : <Icon name="location" />}</div>}
        {(!enabled || complete || useFace) && <p role="status">{!enabled ? 'Phiên điểm danh chưa mở hoặc đã đóng.'
          : complete ? 'Đã xác thực vị trí và khuôn mặt. Hãy xác nhận để lưu điểm danh.'
          : 'Hãy nhìn thẳng vào camera ở nơi đủ sáng.'}</p>}
      </div>
      {error && <p role="alert">{error}</p>}
      <button className={styles.action} type="button" disabled={!enabled || busy}
        onClick={(event) => {
          setError('');
          if (complete) void confirmAttendance(event.currentTarget.closest('dialog'));
          else if (useFace) void openCamera();
          else void verifyGps();
        }}>
        {confirming ? 'Đang lưu…' : locating ? 'Đang xác thực vị trí…' : preparing ? 'Đang chuẩn bị…'
          : complete ? 'Hoàn tất điểm danh' : 'Tiến hành xác thực'}
      </button>
    </div>
    {enabled && <dialog ref={faceDialog} className={styles.faceDialog} aria-label="Xác thực khuôn mặt" onClose={() => setCameraOpen(false)}>
      {cameraOpen && proof && <FaceEnrollment purpose="attendance" activityId={activityId} proof={proof}
        onCancel={() => faceDialog.current?.close()}
        onProofExpired={() => { faceDialog.current?.close(); renewVerification(); setError('Phiên xác thực đã hết hạn. Vui lòng xác thực lại cả hai bước.'); }}
        onComplete={() => {
          if (!faceDialog.current?.open) return;
          setFaceVerified(true);
          faceDialog.current.close();
        }} />}
    </dialog>}
  </>;
}
