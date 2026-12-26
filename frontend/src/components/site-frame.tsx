import { SiteHeader } from './site-header';
import { AuthProvider } from './auth-context';
import { backendUrl, sessionHeaders } from '@/lib/backend';
import type { WorkspaceData } from '@/lib/workspace';
import type { Theme } from '@/lib/theme';
import { WorkspaceFrame } from './workspace-frame';
import { ActivityAssistant } from './activity-assistant';

export async function SiteFrame({ children, theme }: { children: React.ReactNode; theme: Theme }) {
  const headers = await sessionHeaders();
  let user: WorkspaceData['user'] | null = null;
  if (headers.Cookie) {
    const response = await fetch(backendUrl('auth/session'), {
      headers, cache: 'no-store', signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    if (response?.ok) user = await response.json() as WorkspaceData['user'];
  }
  return <AuthProvider initialUser={user}>
    <WorkspaceFrame theme={theme} header={<SiteHeader initialTheme={theme} />}>
      {children}
    </WorkspaceFrame>
    <ActivityAssistant />
  </AuthProvider>;
}
