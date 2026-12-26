'use client';

import { DialogCloseButton } from './dialog-close-button';

import { Icon } from './icon';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from './toast';

function cameraError(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return 'Camera bị chặn. Hãy cấp quyền camera trong trình duyệt rồi thử lại.';
    if (error.name === 'NotFoundError') return 'Không tìm thấy camera. Hãy kết nối camera rồi thử lại.';
    if (error.name === 'NotReadableError') return 'Không thể mở camera. Hãy đóng ứng dụng đang dùng camera rồi thử lại.';
  }
  return 'Không thể mở camera. Vui lòng thử lại.';
}

export function FaceEnrollment(props: {
  ticket: string;
  purpose: 'enroll' | 'verify';
  onComplete: (userId: number) => Promise<void>;
  onCancel: () => void;
} | {
  purpose: 'attendance';
  activityId: number;
  proof: string;
  onProofExpired: () => void;
  onComplete: () => void;
  onCancel: () => void;
}) {
  const { purpose, onCancel } = props;
  const attendance = purpose === 'attendance';
  const video = useRef<HTMLVideoElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [camera, setCamera] = useState<'idle' | 'loading' | 'ready' | 'error'>(attendance ? 'loading' : 'idle');
  const [opening, setOpening] = useState(attendance ? 1 : 0);
  const [pending, setPending] = useState(false);
  const [expired, setExpired] = useState(false);
  const notify = useToast();
  const toast = useCallback((kind: 'error', message: string) => {
    notify(kind, message, dialog.current);
  }, [notify]);
  const [registered, setRegistered] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const enrolling = purpose === 'enroll';

  useEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    return () => modal?.close();
  }, []);

  useEffect(() => {
    if (attendance) return;
    const timer = window.setTimeout(() => {
      setExpired(true);
      setOpening(0);
    }, 300_000);
    return () => window.clearTimeout(timer);
  }, [attendance]);

  useEffect(() => {
    if (expired && !registered) {
      toast('error', `${enrolling ? 'Phiên đăng ký' : 'Phiên xác thực'} đã hết hạn hoặc hết lượt thử. Vui lòng đăng nhập lại.`);
    }
  }, [enrolling, expired, registered, toast]);

  useEffect(() => {
    if (!opening) return;
    let active = true;
    let stream: MediaStream | undefined;
    const preview = video.current;
    if (!preview) return;
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 } }, audio: false });
        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        preview.srcObject = stream;
        await preview.play();
        if (active) setCamera('ready');
      } catch (cause) {
        stream?.getTracks().forEach((track) => track.stop());
        if (active) {
          toast('error', navigator.mediaDevices ? cameraError(cause) : 'Hãy mở trang qua localhost hoặc HTTPS để dùng camera.');
          setCamera('error');
        }
      }
    })();
    return () => {
      active = false;
      stream?.getTracks().forEach((track) => track.stop());
      preview.srcObject = null;
    };
  }, [opening, toast]);

  async function capture() {
    const preview = video.current;
    if (!preview?.videoWidth || pending || expired) return;
    setPending(true);
    try {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1280 / Math.max(preview.videoWidth, preview.videoHeight));
      canvas.width = Math.round(preview.videoWidth * scale);
      canvas.height = Math.round(preview.videoHeight * scale);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Capture unavailable');
      context.drawImage(preview, 0, 0, canvas.width, canvas.height);
      const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
      if (!jpeg) throw new Error('Capture unavailable');
      const form = new FormData();
      form.set('image', jpeg, 'capture.jpg');
      const url = props.purpose === 'attendance' ? `/api/backend/activities/${props.activityId}/attendance/face`
        : `/api/backend/auth/${enrolling ? 'face/enroll' : 'login/face'}`;
      const response = await fetch(url, {
        method: 'POST', headers: props.purpose === 'attendance' ? { 'X-Attendance-Proof': props.proof }
          : { Authorization: `Bearer ${props.ticket}` }, body: form,
      });
      if (!response.ok) {
        if (!attendance && (response.status === 401 || response.status === 429)) {
          setExpired(true);
          setOpening(0);
          return;
        }
        const payload = await response.json() as { code?: string; message?: string };
        toast('error', payload.message ?? 'Không thể xử lý ảnh khuôn mặt.');
        if (props.purpose === 'attendance' && payload.code === 'QR_EXPIRED') props.onProofExpired();
        return;
      }
      if (props.purpose === 'attendance') {
        const result = await response.json() as { verified?: boolean };
        if (result.verified !== true) throw new Error('Attendance face not verified');
        setOpening(0);
        props.onComplete();
      } else if (enrolling) {
        const result = await response.json() as { registered?: boolean };
        if (result.registered !== true) throw new Error('Enrollment not confirmed');
        setOpening(0);
        setRegistered(true);
      } else {
        const result = await response.json() as { id?: number };
        if (typeof result.id !== 'number' || !Number.isSafeInteger(result.id) || result.id <= 0) throw new Error('Session not confirmed');
        await props.onComplete(result.id);
        setOpening(0);
      }
    } catch {
      toast('error', attendance ? 'Không thể xác thực khuôn mặt. Vui lòng thử lại.'
        : enrolling ? 'Không thể xác nhận đã lưu mẫu khuôn mặt. Vui lòng thử lại.' : 'Không thể xác nhận phiên đăng nhập. Vui lòng thử lại.');
    } finally {
      setPending(false);
    }
  }

  const scan = <>
    <p id="face-scan-guide">Cấp quyền camera khi được hỏi. Chọn nơi đủ sáng, nhìn thẳng và đặt khuôn mặt vào giữa khung.{enrolling && ' Hệ thống lưu mẫu mã hóa sau khi đăng ký.'}</p>
    {!attendance && !expired && camera !== 'ready' && <div className="face-placeholder" aria-hidden="true">
      <svg viewBox="0 0 96 96" width="96" height="96" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
        <path d="M10 30V18q0-8 8-8h12m36 0h12q8 0 8 8v12m0 36v12q0 8-8 8H66m-36 0H18q-8 0-8-8V66" />
        <path d="M33 34v7m30-7v7m-15-7v16q0 4-5 4m-9 8q14 13 28 0" />
      </svg>
    </div>}
    {!attendance && expired && <p role="alert">Phiên đã hết hạn hoặc hết lượt thử. Vui lòng đăng nhập lại.</p>}
    <div className="face-guide-preview" hidden={camera !== 'ready' || expired}>
      <video ref={video} muted playsInline aria-label="Hình ảnh xem trước từ camera" aria-describedby="face-scan-guide" />
    </div>
    {camera === 'loading' && !expired && <p role="status">Đang chờ quyền truy cập camera…</p>}
    {!expired && <div className="face-guide-actions">
      {camera === 'ready'
        ? <button className="button button-primary" type="button" disabled={pending} onClick={() => void capture()}>{pending ? 'Đang xử lý…' : enrolling ? 'Chụp và đăng ký' : 'Chụp và xác thực'}</button>
        : <button className="button button-primary" type="button" disabled={camera === 'loading'} onClick={() => {
          setCamera('loading');
          setOpening((value) => value + 1);
        }}>{camera === 'error' ? 'Thử mở lại camera' : 'Mở camera'}</button>}
    </div>}
  </>;
  if (attendance) return <div className="face-scan">
    <h2>Xác thực khuôn mặt</h2>
    <DialogCloseButton disabled={pending} onClose={onCancel} />
    {scan}
  </div>;

  function close() {
    if (pending) return;
    dialog.current?.close();
    onCancel();
  }

  return <dialog id="login-face" ref={dialog} className="login-face" aria-labelledby="login-face-title"
    onCancel={(event) => {
      event.preventDefault();
      if (!registered || acknowledged) close();
    }}>
    <div className="face-heading">
      <span><Icon name={registered ? 'check' : 'shield'} />ACM UTE</span>
      {(!registered || acknowledged) && <DialogCloseButton disabled={pending} onClose={close} />}
    </div>
    <h2 id="login-face-title">{registered ? 'Đăng ký khuôn mặt thành công!' : enrolling ? 'Đăng ký khuôn mặt' : 'Xác thực khuôn mặt'}</h2>
    {registered ? <div className="face-scan">
      <p>Bạn đã đăng ký Face ID thành công. Vui lòng quay lại trang đăng nhập để xác thực khuôn mặt và truy cập hệ thống.</p>
      <div className="face-guide-actions">
        {acknowledged
          ? <button type="button" className="button button-primary" onClick={close}>Quay lại đăng nhập</button>
          : <button type="button" className="button button-primary" onClick={() => setAcknowledged(true)}>Đồng ý</button>}
      </div>
    </div> : <div className="face-scan">{scan}</div>}
  </dialog>;
}
