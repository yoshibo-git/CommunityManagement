'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { WorkspaceData } from '@/lib/workspace';
import { Icon } from './icon';
import { useToast } from './toast';

type User = WorkspaceData['user'];
async function readSession(): Promise<User | null> {
  const response = await fetch('/api/backend/auth/session', { cache: 'no-store' });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Session unavailable.');
  return response.json() as Promise<User>;
}
const AuthContext = createContext<{ user: User | null; status: 'loading' | 'ready' | 'error'; reload: () => Promise<User | null>; logout: () => Promise<void> } | null>(null);

export function AuthProvider({ children, initialUser }: { children: React.ReactNode; initialUser: User | null }) {
  const [user, setUser] = useState(initialUser);
  const [signedOut, setSignedOut] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('ready');
  const pathname = usePathname();
  const protectedPage = pathname === '/system' || pathname.startsWith('/system/');
  const router = useRouter();
  const reload = useCallback(async () => {
    const current = await readSession();
    setSignedOut(false);
    setUser(current);
    setStatus('ready');
    return current;
  }, []);
  useEffect(() => {
    if (!protectedPage || signedOut) return;
    let active = true;
    void readSession().then((value) => { if (active) { setUser(value); setStatus('ready'); } }).catch(() => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [pathname, protectedPage, signedOut]);
  async function logout() {
    const response = await fetch('/api/backend/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (!response.ok) throw new Error('Không thể đăng xuất. Vui lòng thử lại.');
    setSignedOut(true);
    setUser(null);
    setStatus('ready');
    router.replace('/login');
    router.refresh();
  }
  // Do not remount protected content in the public layout while the login page loads.
  if (signedOut && protectedPage) return <main role="status">Đang chuyển đến trang đăng nhập…</main>;
  return <AuthContext.Provider value={{ user, status: protectedPage ? status : 'ready', reload, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('AuthProvider is required.');
  return context;
}

export function LogoutButton({ className = 'text-button', showIcon = false, onLogout }: { className?: string; showIcon?: boolean; onLogout?: () => void }) {
  const { logout } = useAuth();
  const toast = useToast();
  return <button type="button" className={className} onClick={() => { void logout().then(onLogout).catch(() => toast('error', 'Không thể đăng xuất. Vui lòng thử lại.')); }}>{showIcon && <Icon name="logout" />}Đăng xuất</button>;
}
