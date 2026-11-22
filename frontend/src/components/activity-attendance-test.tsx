'use client';

import { useId, useRef, useState } from 'react';
import { FaceEnrollment } from './face-enrollment';
import { useToast } from './toast';

export function ActivityAttendanceTest({ student, activityId, registered }: {
  student: boolean; activityId: number; registered: boolean;
}) {
  const enabled = process.env.NODE_ENV === 'development' && student && registered;
  const [faceVerified, setFaceVerified] = useState(false);
  const [gpsVerified, setGpsVerified] = useState(false);
  const [locating, setLocating] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const faceDialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const toast = useToast();
  const passed = faceVerified && gpsVerified;

  async function verifyGps() {
    if (!enabled || locating) return;
    setGpsVerified(false);
    if (!navigator.geolocation || !window.isSecureContext) {
      toast('error', 'Hãy mở trang qua localhost hoặc HTTPS để dùng GPS.');
      return;
    }
    setLocating(true);
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }));
      const { latitude, longitude, accuracy } = position.coords;
      const response = await fetch(`/api/backend/activities/${activityId}/attendance-test/gps`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ latitude, longitude, accuracy, timestamp: position.timestamp }),
      });
      const result = await response.json() as { verified?: boolean; message?: string };
      if (!response.ok || result.verified !== true) {
        toast('error', result.message ?? 'Không thể xác thực vị trí GPS.');
        return;
      }
      setGpsVerified(true);
    } catch (error) {
      toast('error', error && typeof error === 'object' && 'code' in error && error.code === 1
        ? 'Hãy cấp quyền vị trí trong trình duyệt rồi thử lại.' : 'Không thể xác thực vị trí GPS. Vui lòng thử lại.');
    } finally {
      setLocating(false);
    }
  }

  return <section className="surface activity-detail">
    <div className="activity-detail-section-heading"><h2>Điểm danh</h2></div>
    {enabled && <p className="field-hint">Chế độ kiểm thử. Kết quả xác thực chỉ hiển thị trên trang này.</p>}
    <div className="activity-attendance-steps">
      <div>
        <button type="button" className="button button-outline" disabled={!enabled} onClick={() => {
          setFaceVerified(false);
          faceDialog.current?.showModal();
          setCameraOpen(true);
        }}>Xác thực Face ID</button>
        <input type="checkbox" aria-label="Đã xác thực Face ID" checked={enabled && faceVerified} disabled />
      </div>
      <div>
        <button type="button" className="button button-outline" disabled={!enabled || locating} onClick={() => void verifyGps()}>
          {locating ? 'Đang quét GPS…' : 'Quét GPS'}
        </button>
        <input type="checkbox" aria-label="Đã xác thực vị trí GPS" checked={enabled && gpsVerified} disabled />
      </div>
    </div>
    {!enabled && <p className="field-hint">{process.env.NODE_ENV === 'development' && student
      ? 'Đăng ký hoạt động để kiểm thử điểm danh.' : 'Chức năng điểm danh chưa khả dụng.'}</p>}
    <div className="activity-card-actions">
      <button type="button" className="button button-primary" disabled={!enabled} onClick={() => dialog.current?.showModal()}>Xác nhận</button>
    </div>
    {enabled && <dialog ref={faceDialog} className="surface face-guide" aria-label="Xác thực khuôn mặt" onClose={() => setCameraOpen(false)}>
      {cameraOpen && <FaceEnrollment purpose="attendance" activityId={activityId}
        onCancel={() => faceDialog.current?.close()}
        onComplete={() => {
          if (!faceDialog.current?.open) return;
          setFaceVerified(true);
          faceDialog.current.close();
        }} />}
    </dialog>}
    {enabled && <dialog ref={dialog} className="surface face-guide" aria-labelledby={titleId}>
      <h2 id={titleId}>{passed ? 'Điểm danh thành công' : 'Điểm danh thất bại'}</h2>
      {passed ? <p>Đã hoàn tất hai bước xác thực thử.</p> : <ul>
        {!faceVerified && <li>Chưa xác thực Face ID.</li>}
        {!gpsVerified && <li>Chưa xác thực vị trí GPS.</li>}
      </ul>}
      <form method="dialog" className="face-guide-actions">
        <button type="submit" className="button button-outline">Đóng</button>
      </form>
    </dialog>}
  </section>;
}
