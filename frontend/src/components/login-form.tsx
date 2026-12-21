'use client';

import { useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Icon } from './icon';
import { useAuth } from './auth-context';
import { FaceEnrollment } from './face-enrollment';
import { useToast } from './toast';

const subscribe = () => () => {};
const readSecureContext = () => window.isSecureContext;
const beforeHydration = () => null;

export function LoginForm() {
  const secure = useSyncExternalStore(subscribe, readSecureContext, beforeHydration);
  const router = useRouter();
  const { reload } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const toast = useToast();
  const [faceStep, setFaceStep] = useState<{ ticket: string; purpose: 'enroll' | 'verify' } | null>(null);
  const password = useRef<HTMLInputElement>(null);

  return <><div className="auth-card auth-login">
    <div className="login-heading">
      <Link className="icon-button" href="/" aria-label="Quay về trang chủ" title="Quay về trang chủ"><Icon name="chevronDown" /></Link>
      <h1>Đăng nhập - Sử dụng tài khoản do nhà trường cấp</h1>
    </div>
    <form method="post" aria-label="Đăng nhập" onSubmit={async (event) => {
      event.preventDefault();
      if (!secure || pending) return;
      setPending(true);
      const form = new FormData(event.currentTarget);
      try {
        const response = await fetch('/api/backend/auth/login/password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: form.get('username'), password: form.get('password') }) });
        if (!response.ok) {
          const body = await response.json() as { message?: string };
          toast('error', body.message ?? 'Không thể đăng nhập.');
          return;
        }
        const user = await response.json() as { id?: number; role: string; step?: string; ticket?: string };
        if (user.ticket && (user.step === 'face_enrollment_required' || user.step === 'face_verification_required')) {
          if (password.current) password.current.value = '';
          setShowPassword(false);
          setFaceStep({ ticket: user.ticket, purpose: user.step === 'face_enrollment_required' ? 'enroll' : 'verify' });
          return;
        }
        if (!user.id || (await reload())?.id !== user.id) throw new Error('Session unavailable');
        router.replace(user.role === 'admin' ? '/system' : '/'); router.refresh();
      } catch { toast('error', 'Không thể kết nối dịch vụ đăng nhập. Vui lòng thử lại.'); }
      finally { setPending(false); }
    }}>
      <noscript>Vui lòng bật JavaScript để đăng nhập.</noscript>
      {secure === false && <p role="alert">Vui lòng mở trang qua HTTPS để đăng nhập, sử dụng camera và định vị.</p>}
      <div className="field"><label htmlFor="username">Mã số định danh</label><div className="auth-input"><Icon name="user" /><input id="username" name="username" autoComplete="username" maxLength={100} placeholder="Nhập mã số định danh" required disabled={!secure || pending} /></div></div>
      <div className="field"><label htmlFor="password">Mật khẩu</label><div className="password-input auth-input"><Icon name="shield" /><input ref={password} id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Nhập mật khẩu" required disabled={!secure || pending} /><button className="icon-button" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} aria-pressed={showPassword}><Icon name={showPassword ? 'eyeOff' : 'eye'} /></button></div></div>
      <button className="button button-primary full-width" type="submit" disabled={!secure || pending}>{pending ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
    </form>
    <button type="button" className="button auth-recovery" onClick={() => toast('info', 'Hệ thống đang cập nhật. Vui lòng thử lại sau.')}>Quên mật khẩu?</button>
  </div>
    {faceStep && <FaceEnrollment ticket={faceStep.ticket} purpose={faceStep.purpose} onCancel={() => {
        setFaceStep(null);
        password.current?.focus();
      }} onComplete={async (userId) => {
        if ((await reload())?.id !== userId) throw new Error('Session unavailable');
        router.replace('/');
        router.refresh();
      }} />}
  </>;
}
