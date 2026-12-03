'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { FaceEnrollment } from './face-enrollment';
import { PinnedLocationMap } from './location-picker';
import type { SystemActivity } from '@/lib/workspace';
import { useToast } from './toast';

const sessionTypes = ['check_in', 'check_out'] as const;

export function ActivityAttendanceTest({ student, activity, serverTime, initialProof }: {
  student: boolean; activity: SystemActivity; serverTime: string; initialProof?: { proof: string; sessionId: number };
}) {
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

  return <section id="activity-attendance" className="surface activity-detail">
    <div className="activity-detail-section-heading"><h2>Điểm danh</h2></div>
    <div className="evidence-tabs" role="group" aria-label="Phiên điểm danh">
      {sessionTypes.map((item) => <button type="button" key={item} className="button button-outline"
        aria-pressed={type === item} onClick={() => setType(item)}>{item === 'check_in' ? 'Check-in' : 'Check-out'}</button>)}
    </div>
    {attended ? <p role="status">Bạn đã điểm danh phiên này.</p>
      : ended && activity.registrationStatus ? <p role="status">Bạn đã bỏ lỡ thực hiện điểm danh.</p>
        : session ? <AttendanceVerification key={session.id} student={student} activityId={activity.id} sessionId={session.id}
          registered={activity.registrationStatus === 'registered'} location={activity.attendanceLocation}
          initialProof={initialProof?.sessionId === session.id ? initialProof.proof : undefined}
          sessionOpen={open} countdownText={open ? `Còn ${countdown} để thực hiện điểm danh`
            : start !== null && now < start ? `Còn ${countdown} để bắt đầu điểm danh.` : undefined}
          onConfirmed={() => setConfirmed((current) => [...current, session.id])} />
          : <p>Chưa có phiên {type === 'check_in' ? 'Check-in' : 'Check-out'}.</p>}
  </section>;
}

function AttendanceVerification({ student, activityId, sessionId, registered, location, initialProof, sessionOpen, countdownText, onConfirmed }: {
  student: boolean; activityId: number; sessionId: number; registered: boolean; location?: SystemActivity['attendanceLocation'];
  initialProof?: string; sessionOpen: boolean; countdownText?: string; onConfirmed: () => void;
}) {
  const [proof, setProof] = useState(initialProof);
  const [preparing, setPreparing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const enabled = student && registered && sessionOpen;
  const [faceVerified, setFaceVerified] = useState(false);
  const [gpsVerified, setGpsVerified] = useState(false);
  const [locating, setLocating] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const faceDialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const toast = useToast();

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
        toast('error', result.message ?? 'Không thể bắt đầu điểm danh.');
        return;
      }
      setProof(result.proof);
      return result.proof;
    } catch {
      toast('error', 'Không thể bắt đầu điểm danh. Vui lòng thử lại.');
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
      toast('error', 'Hãy mở trang qua localhost hoặc HTTPS để dùng GPS.');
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
        toast('error', result.message ?? 'Không thể xác thực vị trí GPS.');
        return;
      }
      setGpsVerified(true);
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      toast('error', code === 1 ? 'Hãy cấp quyền vị trí trong trình duyệt rồi thử lại.'
        : code === 3 ? 'Đã hết thời gian lấy vị trí GPS. Vui lòng quét lại.' : 'Không thể xác thực vị trí GPS. Vui lòng thử lại.');
    } finally {
      setLocating(false);
    }
  }

  async function confirmAttendance() {
    if (!enabled || !proof || confirming || !faceVerified || !gpsVerified) return;
    setConfirming(true);
    try {
      const response = await fetch(`/api/backend/activities/${activityId}/attendance/confirm`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Attendance-Proof': proof }, body: '{}',
      });
      const result = await response.json() as { confirmed?: boolean; code?: string; message?: string };
      if (!response.ok || result.confirmed !== true) {
        if (result.code === 'PROOF_MISSING' || result.code === 'QR_EXPIRED') renewVerification();
        toast('error', result.message ?? 'Không thể lưu kết quả điểm danh.');
        return;
      }
      dialog.current?.close();
      onConfirmed();
      toast('success', 'Đã lưu kết quả điểm danh.');
    } catch {
      renewVerification();
      toast('error', 'Không thể xác nhận kết quả. Vui lòng thực hiện lại hai bước xác thực.');
    } finally {
      setConfirming(false);
    }
  }

  return <>
    {countdownText && <p className="activity-attendance-countdown" role="timer">{countdownText}</p>}
    <div className="activity-attendance-steps">
      <div>
        <button type="button" className="button button-outline" disabled={!enabled || preparing || locating || confirming}
          onClick={() => void openCamera()}>Xác thực Face ID</button>
        <input type="checkbox" aria-label="Đã xác thực Face ID" checked={faceVerified} disabled />
      </div>
      {registered && <section className="activity-attendance-location">
        {location && <PinnedLocationMap {...location} />}
        <p>Ghi chú : Vui lòng tới địa điểm tổ chức để thực hiện điểm danh.</p>
      </section>}
      <div>
        <button type="button" className="button button-outline" disabled={!enabled || preparing || locating || confirming} onClick={() => void verifyGps()}>
          {locating ? 'Đang quét GPS…' : 'Quét GPS'}
        </button>
        <input type="checkbox" aria-label="Đã xác thực vị trí GPS" checked={gpsVerified} disabled />
      </div>
    </div>
    <div className="face-guide-actions">
      <button type="button" className="button button-primary" disabled={!enabled || confirming || locating}
        onClick={() => faceVerified && gpsVerified ? void confirmAttendance() : dialog.current?.showModal()}>
        {confirming ? 'Đang lưu…' : 'Xác nhận'}
      </button>
    </div>
    {enabled && <dialog ref={faceDialog} className="surface face-guide" aria-label="Xác thực khuôn mặt" onClose={() => setCameraOpen(false)}>
      {cameraOpen && proof && <FaceEnrollment purpose="attendance" activityId={activityId} proof={proof}
        onCancel={() => faceDialog.current?.close()}
        onProofExpired={() => { faceDialog.current?.close(); renewVerification(); }}
        onComplete={() => {
          if (!faceDialog.current?.open) return;
          setFaceVerified(true);
          faceDialog.current.close();
        }} />}
    </dialog>}
    {enabled && <dialog ref={dialog} className="surface face-guide" aria-labelledby={titleId}>
      <h2 id={titleId}>Điểm danh thất bại</h2>
      <ul>
        {!faceVerified && <li>Chưa xác thực Face ID.</li>}
        {!gpsVerified && <li>Chưa xác thực vị trí GPS.</li>}
      </ul>
      <form method="dialog" className="face-guide-actions">
        <button type="submit" className="button button-outline">Đóng</button>
      </form>
    </dialog>}
  </>;
}
