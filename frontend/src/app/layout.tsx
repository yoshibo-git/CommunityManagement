import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { readTheme } from '@/lib/theme';
import { SiteFrame } from '@/components/site-frame';
import { ToastProvider } from '@/components/toast';
import 'leaflet/dist/leaflet.css';
import './globals.css';
import './presentation.css';

export const metadata: Metadata = {
  title: { default: 'ACM UTE — Hoạt động cộng đồng', template: '%s | ACM UTE' },
  description: 'Kết nối sinh viên, nhà trường và các đơn vị trong những hoạt động vì cộng đồng.',
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const theme = readTheme((await cookies()).get('cm_theme')?.value);
  return <html lang="vi" data-theme={theme} data-scroll-behavior="smooth"><body><a className="skip-link" href="#noi-dung">Chuyển đến nội dung chính</a><ToastProvider><SiteFrame theme={theme}>{children}</SiteFrame></ToastProvider></body></html>;
}
