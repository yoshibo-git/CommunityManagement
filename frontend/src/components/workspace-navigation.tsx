'use client';

import styles from './workspace.module.css';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ComponentProps } from 'react';
import { Icon } from './icon';
import { LogoutButton } from './auth-context';
import { canAccessDepartmentReviewHistory, isOfficerRole, isStudentRole, isReviewOfficer, officerReviewsUrl, officerWorkspaceUrl, type WorkspaceData } from '@/lib/workspace';

type User = WorkspaceData['user'];
type Item = { label: string; href: string; icon: ComponentProps<typeof Icon>['name']; active: boolean };

function useDestinations(user: User) {
  const query = useSearchParams();
  const view = query.get('view');
  const officerSection = query.get('section');
  const review = query.has('review');
  const overview = view === 'overview' && !review;
  const item = (label: string, key: string, icon: Item['icon'], active = view === key): Item =>
    ({ label, href: `/system?view=${key}`, icon, active });
  const sections: Item[] = [];
  if (user.role === 'admin') {
    const category = query.get('category');
    sections.push(item('Tài khoản', 'accounts', 'people', !overview && category !== 'faculties' && category !== 'points'),
      { label: 'Khoa và phòng ban', href: '/system?view=accounts&category=faculties', icon: 'shield', active: view === 'accounts' && category === 'faculties' },
      { label: 'Điểm hoạt động', href: '/system?view=accounts&category=points', icon: 'chart', active: view === 'accounts' && category === 'points' });
  } else if (isOfficerRole(user.role)) {
    const tasks = officerSection === 'tasks' || view === 'tasks';
    const reviews = review || officerSection === 'reviews' || view === 'reviews';
    const activityFilters = new URLSearchParams();
    for (const key of ['search', 'status']) {
      const value = query.get(key);
      if (value) activityFilters.set(key, value);
    }
    sections.push(
      { label: 'Danh sách hoạt động', href: `${officerWorkspaceUrl}&section=activities${activityFilters.size ? `&${activityFilters}` : ''}`, icon: 'calendar', active: !tasks && !reviews && !overview && view !== 'profile' },
      { label: 'Nhiệm vụ hoạt động', href: `${officerWorkspaceUrl}&section=tasks&tab=mine`, icon: 'check', active: tasks && !reviews });
    if (isReviewOfficer(user)) sections.push({ label: 'Xét duyệt', href: officerReviewsUrl, icon: 'shield', active: reviews && query.get('tab') !== 'history' });
    if (isReviewOfficer(user) || (canAccessDepartmentReviewHistory(user) && ['truong_phong', 'pho_phong'].includes(user.type ?? ''))) {
      sections.push({ label: 'Lịch sử xét duyệt', href: `${officerReviewsUrl}&tab=history`, icon: 'document', active: reviews && (query.get('tab') === 'history' || !isReviewOfficer(user)) });
    }
  } else if (user.role === 'staff') {
    const reviewing = review || view === 'reviews' || ((view === 'activities' || view === null) &&
      query.get('group') !== 'upcoming' && !query.has('editor') && !query.has('activity'));
    sections.push({ label: 'Quản lý hoạt động', href: '/system?view=activities&group=upcoming', icon: 'calendar',
      active: !reviewing && view === 'activities' && !query.has('proposal') },
      item('Đề xuất bên ngoài', 'proposals', 'document', view === 'proposals' || (view === 'activities' && query.has('proposal'))),
      { label: 'Theo dõi xét duyệt', href: '/system?view=activities&group=review', icon: 'shield', active: reviewing },
      item('Điểm danh', 'attendance', 'check'), item('Lịch sử hoạt động', 'published', 'chart'),
      item('Duyệt nhiệm vụ', 'tasks', 'document'), item('Duyệt minh chứng', 'evidenceReview', 'upload'));
  } else {
    sections.push(item('Khám phá hoạt động', 'activities', 'compass', view === 'activities' || view === null),
      item('Nhiệm vụ hoạt động', 'tasks', 'document'),
      item('Minh chứng bên ngoài', 'evidence', 'upload'));
  }
  const group = user.role === 'admin' ? 'Danh mục' : isOfficerRole(user.role) ? 'Công việc chuyên môn' : user.role === 'staff' ? 'Tổ chức hoạt động' : null;
  return {
    group, sections, home: item('Tổng quan', 'overview', 'dashboard', overview),
    profile: user.role === 'admin' ? null : item('Hồ sơ cá nhân', 'profile', 'user'),
  };
}

export function WorkspaceNavigation({ user, onNavigate }: { user: User; onNavigate?: () => void }) {
  const { home, sections, group, profile } = useDestinations(user);
  const student = isStudentRole(user.role);
  const split = student ? -1 : sections.findIndex(link => link.href === '/system?view=tasks');
  function renderLink({ label, href, icon, active }: Item) {
    return <Link key={label} title={label} href={href} prefetch={false}
      aria-current={active ? 'page' : undefined} onClick={onNavigate}>
      <Icon name={icon} /><span>{label}</span>
    </Link>;
  }
  return <div className={styles.links}><nav aria-label="Điều hướng workspace">
    {renderLink(home)}
    {group && <p>{group}</p>}
    <div>{sections.slice(0, split < 0 ? undefined : split).map(renderLink)}</div>
    {split >= 0 && <>
      <p>{user.role === 'staff' ? 'Xử lý công việc' : 'Theo dõi cá nhân'}</p>
      <div>{sections.slice(split).map(renderLink)}</div>
    </>}
  </nav>
    <section aria-label="Tài khoản">
      {profile && renderLink(profile)}
      <LogoutButton className={styles.logout} showIcon onLogout={onNavigate} />
    </section>
  </div>;
}
