'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from './icon';
import { activitiesUrl } from '@/lib/officer-activities';
import { isOfficerRole, isStudentRole, type SystemActivity } from '@/lib/workspace';
import Link from 'next/link';
import { useToast } from './toast';
import { useAuth } from './auth-context';
import styles from '../features/public-portal/public-portal.module.css';
import { ActivityCard } from './activity-card';
import { ActivityStatusLabel } from './activity-status-label';

type Post = { id: number; title: string; html: string; author: string; publishedAt: string; editedAt: string | null };
const formatDate = (value: string) => new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(value));
async function readFeed(signal: AbortSignal, cursor?: string): Promise<{ items: Post[]; nextCursor: string | null }> {
  const params = new URLSearchParams();
  if (cursor) params.set('cursor', cursor);
  const response = await fetch(`/api/backend/posts/public?${params}`, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error();
  return response.json();
}

type ActivitySummary = Pick<SystemActivity, 'id' | 'status' | 'startAt' | 'endAt' | 'location' | 'description'> & {
  registered: boolean; assigned: boolean; late: boolean;
};
type PublicActivity = Pick<SystemActivity, 'id' | 'status' | 'startAt' | 'endAt' | 'location' | 'locationNote' | 'points' | 'registrations' | 'capacity'> & {
  name: string; imageUrl: string | null; scopeLabel: string;
};
type Access = { guest: boolean; viewerId?: number; summaries?: ActivitySummary[] };

export function PublicFeed(access: Access) {
  const [news, setNews] = useState(false);
  useEffect(() => {
    function sync() {
      if (!location.hash || location.hash === '#tin-tuc' || location.hash === '#hoat-dong') {
        setNews(location.hash === '#tin-tuc');
      }
    }
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  return <div id="bang-tin" className={styles.board}>
    <div className={styles.switcher} role="group" aria-label="Chọn nội dung">
      <a href="#hoat-dong" id="hoat-dong" aria-current={!news ? 'location' : undefined} aria-controls="activities-panel">
        <Icon name="calendar" />Hoạt động
      </a>
      <a href="#tin-tuc" id="tin-tuc" aria-current={news ? 'location' : undefined} aria-controls="news-panel">
        <Icon name="document" />Tin tức
      </a>
    </div>
    <h2 className={styles.heading} aria-live="polite">{news ? 'Tin tức và thông báo' : 'Hoạt động gần đây'}</h2>
    <div id="activities-panel" hidden={news}><PublicActivities {...access} /></div>
    <div id="news-panel" hidden={!news}><NewsFeed /></div>
  </div>;
}

function Remainder({ children }: { children: React.ReactNode }) {
  const marker = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (shown || !marker.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setShown(true);
    });
    observer.observe(marker.current);
    return () => observer.disconnect();
  }, [shown]);
  return shown ? children : <div ref={marker} className={styles.marker} />;
}

function NewsFeed() {
  const [items, setItems] = useState<Post[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');
  const [request, setRequest] = useState<{ after?: string }>({});
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void readFeed(signal, request.after).then(data => {
      if (signal.aborted) return;
      setItems(current => request.after
        ? [...current, ...data.items.filter(item => !current.some(old => old.id === item.id))]
        : data.items);
      setCursor(data.nextCursor);
    }).catch(() => {
      if (!signal.aborted) setError('Không thể tải bài đăng. Vui lòng thử lại.');
    }).finally(() => {
      if (!signal.aborted) setPending(false);
    });
    return () => controller.abort();
  }, [request]);

  function loadPage() {
    setPending(true);
    setError('');
    setRequest({ after: cursor ?? undefined });
  }

  const articles = items.map(item => <article className={styles.story} key={item.id}>
    <time dateTime={item.publishedAt}>{formatDate(item.publishedAt)}</time>
    <h3>{item.title}</h3>
    <p>{item.author}</p>
    {item.editedAt && <small>Cập nhật {formatDate(item.editedAt)}</small>}
    <details>
      <summary>Đọc thêm</summary>
      <div className="post-content" dangerouslySetInnerHTML={{ __html: item.html }} />
    </details>
  </article>);
  return <div role="region" aria-label="Danh sách tin tức" aria-busy={pending}>
    <div className={styles.grid}>
      {articles.slice(0, 9)}
      {articles.length > 9 && <Remainder>{articles.slice(9)}</Remainder>}
    </div>
    {error && <div className="surface workspace-empty" role="alert"><p>{error}</p>
      <button className="button button-outline" disabled={pending} onClick={loadPage}>Thử lại</button>
    </div>}
    {pending && <p className="public-feed-state" role="status">Đang tải bài đăng…</p>}
    {!pending && !error && !items.length && <div className="public-feed-state"><Icon name="document" /><h3>Chưa có bài đăng</h3></div>}
    {cursor && !error && <button className="button button-outline" disabled={pending} onClick={loadPage}>Xem thêm</button>}

    {!cursor && !pending && !error && items.length > 0 && <p className="field-hint">Bạn đã xem hết bài viết.</p>}
  </div>;
}

function JoinActivity({ id, titleId, registered, refresh }: {
  id: number; titleId: string; registered: boolean; refresh: () => void;
}) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [joined, setJoined] = useState(false);
  const [closed, setClosed] = useState(false);

  async function join() {
    if (pending || registered || joined || closed) return;
    setPending(true);
    try {
      const response = await fetch(`/api/backend/activities/${id}/register`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      const result = await response.json();
      if (response.ok) {
        if (!Number.isSafeInteger(result.id) || result.id <= 0) throw new Error('Unconfirmed registration');
        setJoined(true);
        toast('success', 'Đăng ký hoạt động thành công.');
        refresh();
        return;
      }
      if (result.code === 'DUPLICATE') setJoined(true);
      if (result.code === 'DEADLINE_PASSED' || result.code === 'STATE_CONFLICT') setClosed(true);
      const message = result.code === 'CAPACITY_FULL' ? 'Hoạt động đã hết chỗ đăng ký.'
        : response.status === 404 ? 'Bạn không thuộc đối tượng tham gia.'
        : response.status === 403 ? 'Bạn không đủ điều kiện đăng ký hoạt động này.'
        : typeof result.message === 'string' ? result.message : 'Không thể đăng ký hoạt động.';
      toast('error', message);
      if (response.status === 409 || response.status === 404) refresh();
    } catch {
      toast('error', 'Không thể xác nhận kết quả. Vui lòng kiểm tra lại đăng ký của bạn.');
    } finally {
      setPending(false);
    }
  }

  return <button type="button" className="button button-primary" aria-describedby={titleId}
    disabled={pending || registered || joined || closed} onClick={join}>
    {registered || joined ? 'Đã đăng ký' : closed ? 'Đã đóng đăng ký' : pending ? 'Đang đăng ký…' : 'Tham gia ngay'}
  </button>;
}

function PublicActivities({ guest, viewerId, summaries }: Access) {
  const { user, status: sessionStatus } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [items, setItems] = useState<PublicActivity[] | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!items) return;
    const next = Math.min(...items.map(item => Date.parse(item.endAt ?? '')).filter(end => end > now));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(next - Date.now(), 2147483647));
    return () => window.clearTimeout(timer);
  }, [items, now]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/backend/activities', { signal: controller.signal, cache: 'no-store' }).then(async (response) => {
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (!Array.isArray(result.items)) throw new Error();
      setNow(Date.now());
      setItems(result.items.slice(0, 10));
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);
  if (failed) return <div className="surface workspace-empty" role="alert">
    <p>Không thể tải hoạt động. Vui lòng thử lại.</p>
    <button type="button" className="button button-outline" onClick={() => {
      setFailed(false);
      setAttempt(value => value + 1);
    }}>Thử lại</button>
  </div>;
  if (!items) return <p className="public-feed-state" role="status">Đang tải hoạt động…</p>;
  const student = sessionStatus === 'ready' && user && user.id === viewerId &&
    isStudentRole(user.role) && user.type === 'student';
  const cards = items.map(item => {
    const summary = sessionStatus === 'ready' && user && user.id === viewerId
      ? summaries?.find(row => row.id === item.id && row.status === item.status &&
        Date.parse(row.startAt ?? '') === Date.parse(item.startAt ?? '') && row.location === item.location)
      : undefined;

    const end = Date.parse(item.endAt ?? '');
    const ended = end <= now;
    const validSchedule = end > Date.parse(item.startAt ?? '');
    const full = item.capacity != null && item.registrations >= item.capacity;


    const open = validSchedule && !ended && item.status === 'published';
    const login = sessionStatus === 'ready' && guest && !user && open && !full;
    const canJoin = student && !summary?.assigned && validSchedule && !ended &&
      (open || (summary?.late && Date.parse(summary.endAt ?? '') === end));
    const workspace = user && isOfficerRole(user.role) ? activitiesUrl : '/system?view=activities';
    const detail = user && isStudentRole(user.role) ? undefined
      : guest && !user ? '/login' : `${workspace}&activity=${item.id}&from=home`;
    const titleId = `public-activity-${item.id}`;
    return <ActivityCard key={item.id} item={item} titleId={titleId} detail={detail} description={summary?.description}
      status={item.status === 'published' && (ended || full)
        ? <span className="status-label activity-status-label">{ended ? 'Đã kết thúc' : 'Đã đủ số lượng'}</span>
        : item.status && <ActivityStatusLabel status={item.status} />}>
      {login ? <Link className="button button-primary" aria-describedby={titleId} prefetch={false} href="/login">Tham gia ngay</Link>
        : canJoin ? <JoinActivity key={viewerId} id={item.id} titleId={titleId} registered={!!summary?.registered}
          refresh={() => setAttempt(value => value + 1)} /> : null}
    </ActivityCard>;
  });
  return cards.length ? <div className={`${styles.grid} ${styles.activities}`} role="region" aria-label="Danh sách hoạt động cộng đồng">
    {cards}
  </div> : <p className="public-feed-state" role="status">Chưa có hoạt động công khai.</p>;
}

