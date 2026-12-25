import type { Metadata } from 'next';
import Image from 'next/image';
import { LoginForm } from '@/components/login-form';
import banner from '../../../public/images/ute-banner.png';

export const metadata: Metadata = { title: 'Đăng nhập' };

export default function LoginPage() {
  return <div className="auth-entry">
    <div className="auth-panel">
      <p className="auth-school">
        Đại học Đà Nẵng
        <strong>Trường Đại học Sư phạm Kỹ thuật</strong>
        <span>Hệ thống quản lý các hoạt động cộng đồng</span>
      </p>
      <LoginForm />
    </div>
    <div className="auth-campus">
      <Image src={banner} alt="" fill sizes="(max-width: 860px) 100vw, 60vw" loading="eager" />
      <div className="auth-welcome">
        <p>ACM UTE · Hoạt động cộng đồng</p>
        <h2>Chào mừng<br /><em>trở lại.</em></h2>
        <p>Khám phá hoạt động, theo dõi lịch tham gia và cùng xây dựng cộng đồng UTE.</p>
      </div>
    </div>
  </div>;
}
