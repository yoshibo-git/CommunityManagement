import type { ReactNode } from 'react';
import styles from './workspace.module.css';

export function PageContainer({ children }: { children: ReactNode }) {
  return <main id="noi-dung" tabIndex={-1} className={`workspace-main ${styles.page}`}>{children}</main>;
}

export function PageHeader({ children, cover = false }: { children: ReactNode; cover?: boolean }) {
  return <header className={cover ? styles.cover : styles.pageHeader}>{children}</header>;
}
