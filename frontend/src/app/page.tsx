import Image from 'next/image';
import Link from 'next/link';
import { PublicFeed } from '@/components/public-feed';
import { backendUrl, sessionHeaders } from '@/lib/backend';
import { canRegisterLate, isStudentRole, type WorkspaceData } from '@/lib/workspace';
import banner from '../../public/images/ute-banner.png';
import styles from '../features/public-portal/public-portal.module.css';

async function homeActions() {
  const headers = await sessionHeaders();
  if (!headers.Cookie) return { guest: true };
  try {
    const session = await fetch(backendUrl('auth/session'), {
      headers, cache: 'no-store', signal: AbortSignal.timeout(10000),
    });
    if (!session.ok) return { guest: session.status === 401 };
    const user: WorkspaceData['user'] = await session.json();
    const student = isStudentRole(user.role) && user.type === 'student';
    const fallback = { guest: false };
    const url = backendUrl('system/workspace');
    url.searchParams.set('includeAccounts', 'false');
    const response = await fetch(url, { headers, cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!response.ok) return fallback;
    const data: WorkspaceData = await response.json();
    if (data.user.id !== user.id || data.user.role !== user.role || data.user.type !== user.type) return fallback;
    const now = Date.parse(data.serverTime);
    const summaries = data.activities.map(activity => ({
      id: activity.id, status: activity.status, startAt: activity.startAt, endAt: activity.endAt,
      location: activity.location, description: activity.description,
      registered: student && !!activity.registrationStatus,
      assigned: student && activity.tasks.length > 0,
      late: student && canRegisterLate(activity, now, data.lateRegistrationTesting),
    }));
    return { guest: false, viewerId: user.id, summaries };
  } catch {
    return { guest: false };
  }
}

export default async function HomePage() {
  const actions = await homeActions();
  return <div className={`container ${styles.portal}`}>
    <section className={styles.hero} aria-labelledby="home-title">
      <div className={styles.copy}>
        <p className={styles.school}>TRƯỜNG ĐẠI HỌC SƯ PHẠM KỸ THUẬT</p>
        <h1 id="home-title">Hoạt động cộng đồng UTE</h1>
        <p>Khám phá các hoạt động cộng đồng, cập nhật thông tin và tham gia những chương trình ý nghĩa của nhà trường.</p>
        {actions.guest && <div className={styles.actions}>
          <Link className="button" href="/proposals">Đề xuất hoạt động</Link>
        </div>}
      </div>
      <div className={styles.photo}>
        <Image src={banner} alt="Cổng Trường Đại học Sư phạm Kỹ thuật" sizes="(min-width: 900px) 45vw, 100vw" preload />
      </div>
    </section>
    <PublicFeed {...actions} />
  </div>;
}
