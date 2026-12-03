'use client';

import { DialogCloseButton } from './dialog-close-button';

import Link from 'next/link';
import { BackLink } from './back-link';
import { useEffect, useRef, useState } from 'react';
import { ActivityAttendanceResults } from './activity-attendance-results';
import { OngoingActivityAction } from './ongoing-activity-action';
import { Icon } from './icon';
import { SelectField } from './select-field';
import { useToast } from './toast';
import { automaticActivityCompletion, officerReviewsUrl, type SystemActivity } from '@/lib/workspace';

type Review = {
  id_yeu_cau_duyet: number; id_hoat_dong: number; lan_gui: number; trang_thai: string;
  name: string; thoi_gian_gui: string;
  startAt: string | null; endAt: string | null;
};
type Detail = Omit<Review, 'startAt' | 'endAt'> & {
  name: string; description: string | null; scope: string; audience: string;
  detail: { thoi_gian_bat_dau: string; thoi_gian_ket_thuc: string; dia_diem: string; ghi_chu_dia_diem: string | null };
  points: number; capacity: number | null;
  ly_do_tu_choi: string | null; planName: string; letterName: string | null; activityStatus: string;
  thoi_gian_xu_ly: string | null;
};
const labels: Record<string, string> = { pending: 'Chờ xét duyệt', approved: 'Đã duyệt', rejected: 'Từ chối', khoa: 'Khoa', khoa_hoc: 'Khóa học', toan_truong: 'Toàn trường' };
const date = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const day = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' });
const tabs = { publication: 'Duyệt công bố', completion: 'Duyệt hoàn thành', history: 'Lịch sử xét duyệt' } as const;
const reviewsUrl = '/system?view=reviews';
const searchKey = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd');
function titleWithDates(name: string, startAt: string | null, endAt: string | null) {
  if (!startAt) return name;
  const startDay = day.format(new Date(startAt));
  const endDay = endAt ? day.format(new Date(endAt)) : startDay;
  return `${name} [${startDay === endDay ? startDay : `${startDay} - ${endDay}`}]`;
}
const dateKey = (value: string) => day.format(new Date(value)).split('/').reverse().join('-');

function ReviewSubmission({ attempt, sentAt, publication = false }: { attempt: number; sentAt: string; publication?: boolean }) {
  return <p className="field-hint">Lần gửi {attempt}{publication ? ' công bố' : ''} · <time dateTime={sentAt}>{date.format(new Date(sentAt))}</time></p>;
}

function ReviewDocument({ label, name, url }: { label: string; name: string | null; url: string }) {
  const canPreview = !!name && /\.pdf$/i.test(name);
  return <li className="review-attachment">
    <Icon name="document" />
    <div className="review-attachment-name">
      <h3>{label}</h3>
      {!name && <p className="field-hint">Chưa đính kèm</p>}
      {name && !canPreview && <p className="field-hint">Tải xuống để mở tệp Excel.</p>}
    </div>
    {name && <div className="review-attachment-actions">
      {canPreview ? <a className="button button-outline" href={`${url}?preview=1`} target="_blank" rel="noreferrer"
        aria-label={`Xem ${label.toLowerCase()}`} title="Xem"><Icon name="eye" /></a>
        : <button className="button button-outline" type="button" aria-label={`Xem ${label.toLowerCase()}`} disabled><Icon name="eye" /></button>}
      <a className="button button-outline" href={url} download={name}
        aria-label={`Tải xuống ${label.toLowerCase()}`} title="Tải xuống"><Icon name="download" /></a>
    </div>}
  </li>;
}

export function ActivityReviews({ reviewId, officer, historyOnly = false, activities, tab, embedded = false }: { reviewId: number | null; officer: boolean; historyOnly?: boolean; activities: SystemActivity[] | null; tab: keyof typeof tabs; embedded?: boolean }) {
  const [list, setList] = useState<Review[]>();
  const [search, setSearch] = useState('');
  const [activityDate, setActivityDate] = useState('');
  const [historyStatus, setHistoryStatus] = useState('');
  const [historyKind, setHistoryKind] = useState('');
  const [item, setItem] = useState<Detail>();
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [rejectionError, setRejectionError] = useState('');
  const toast = useToast();
  const rejectionDialog = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [results, setResults] = useState<number>();
  const attemptsDialog = useRef<HTMLDialogElement>(null);
  const [attemptsOpen, setAttemptsOpen] = useState(false);
  const [attempts, setAttempts] = useState<Review[]>();
  const [attemptsFailed, setAttemptsFailed] = useState(false);
  const activityId = item?.id_hoat_dong;
  const endpoint = '/api/backend/activities/reviews';
  useEffect(() => {
    if (officer && reviewId === null && tab === 'completion') return;
    const controller = new AbortController();
    void fetch(reviewId === null ? endpoint : `${endpoint}/${reviewId}`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        if (reviewId === null) setList(await response.json() as Review[]);
        else setItem(await response.json() as Detail);
      })
      .catch(() => { if (!controller.signal.aborted) setError('Không thể tải hồ sơ xét duyệt.'); });
    return () => controller.abort();
  }, [officer, reviewId, tab]);
  useEffect(() => {
    if (!attemptsOpen || activityId === undefined) return;
    const controller = new AbortController();
    void fetch(endpoint, { signal: controller.signal, cache: 'no-store' }).then(async (response) => {
      if (!response.ok) throw new Error();
      const rows = await response.json() as Review[];
      if (!controller.signal.aborted) setAttempts(rows.filter((row) => row.id_hoat_dong === activityId));
    }).catch(() => { if (!controller.signal.aborted) setAttemptsFailed(true); });
    return () => controller.abort();
  }, [activityId, attemptsOpen]);
  async function decide(decision: 'approved' | 'rejected') {
    if (!item || saving) return;
    const modal = decision === 'rejected' ? rejectionDialog.current : null;
    if (decision === 'rejected' && !reason.trim()) { setRejectionError('Nhập lý do từ chối.'); return; }
    setSaving(true);
    setRejectionError('');
    try {
      const response = await fetch(`${endpoint}/${item.id_yeu_cau_duyet}/decision`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision, reason }),
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => null) as { message?: string } | null;
        toast('error', typeof failure?.message === 'string' ? failure.message : 'Không thể xử lý hồ sơ.', modal);
        return;
      }
      const { thoi_gian_xu_ly } = await response.json() as Pick<Detail, 'thoi_gian_xu_ly'>;
      if (decision === 'rejected') rejectionDialog.current?.close();
      setItem({ ...item, trang_thai: decision, thoi_gian_xu_ly, ly_do_tu_choi: decision === 'rejected' ? reason.trim() : null });
    } catch { toast('error', 'Không thể xử lý hồ sơ. Hãy tải lại và kiểm tra trạng thái.', modal); }
    finally { setSaving(false); }
  }
  const history = officer && tab === 'history';
  const keyword = searchKey(search.trim());
  const filteredHistory = history && !!(keyword || historyStatus || historyKind);
  const filteredSchedule = !history && !!(keyword || activityDate);
  function matchesActivity(row: { name: string; startAt: string | null; endAt: string | null }) {
    return searchKey(row.name).includes(keyword) && (!activityDate ||
      (!!row.startAt && dateKey(row.startAt) <= activityDate && dateKey(row.endAt ?? row.startAt) >= activityDate));
  }
  const completionActivities = activities?.filter(matchesActivity);
  const completedHistory = history && historyKind !== 'publication' && (!historyStatus || historyStatus === 'completed')
    ? completionActivities ?? [] : [];
  const seenActivities = new Set<number>();
  const visibleReviews = list?.filter((row) => {
    if (!officer) return true;
    if (!history) return row.trang_thai === 'pending' && matchesActivity(row);
    if (historyKind === 'completion') return false;
    if (!['approved', 'rejected'].includes(row.trang_thai) || seenActivities.has(row.id_hoat_dong)) return false;
    seenActivities.add(row.id_hoat_dong);
    return (!historyStatus || row.trang_thai === historyStatus) && searchKey(row.name).includes(keyword);
  });
  return <div className={embedded ? 'activity-reviews' : 'container system-workspace activity-reviews'}>
    {reviewId !== null && <BackLink href={(embedded ? officerReviewsUrl : reviewsUrl) + (historyOnly || (officer && item && item.trang_thai !== 'pending') ? '&tab=history' : '')}>Quay lại danh sách hoạt động</BackLink>}
    {(!embedded || reviewId !== null) && <div className={reviewId === null ? 'workspace-heading' : 'workspace-heading review-detail-heading'}><h1>{reviewId === null && officer ? 'Hoạt động' : 'Xét duyệt hoạt động'}</h1>
      {reviewId === null && !officer && <Link className="button button-outline" href="/system?view=activities">Quản lý hoạt động</Link>}
    </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {reviewId === null ? <>
      {officer && !historyOnly && !embedded && <nav className="evidence-tabs review-tabs" aria-label="Các mục hoạt động">
        {(Object.keys(tabs) as (keyof typeof tabs)[]).map((key) =>
          <Link key={key} className="button button-outline" aria-current={tab === key ? 'page' : undefined}
            href={key === 'publication' ? reviewsUrl : `${reviewsUrl}&tab=${key}`}>{tabs[key]}</Link>)}
      </nav>}
      {officer && (tab !== 'completion' || (!automaticActivityCompletion && activities !== null)) && <div className={`workspace-toolbar${history ? ' review-history-filters' : ''}`} role="group" aria-label={history ? 'Bộ lọc lịch sử xét duyệt' : 'Bộ lọc hoạt động xét duyệt'}>
        <label className="field">Tìm hoạt động
          <input type="search" placeholder="Nhập tên hoạt động" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        {history ? <>{!embedded && <label className="field">Loại xét duyệt
          <SelectField value={historyKind} onChange={(event) => { setHistoryKind(event.target.value); setHistoryStatus(''); }}>
            <option value="">Tất cả loại</option>
            <option value="publication">Công bố</option>
            <option value="completion">Hoàn thành</option>
          </SelectField>
        </label>}<label className="field">Trạng thái duyệt
          <SelectField value={historyStatus} onChange={(event) => setHistoryStatus(event.target.value)}>
            <option value="">Tất cả</option>
            {historyKind !== 'completion' && <><option value="approved">{labels.approved}</option>
            <option value="rejected">{labels.rejected}</option></>}
            {!embedded && historyKind !== 'publication' && <option value="completed">Đã hoàn thành</option>}
          </SelectField>
        </label></> : <label className="field">Ngày tổ chức
          <input type="date" value={activityDate} onChange={(event) => setActivityDate(event.target.value)} />
        </label>}
      </div>}
      {officer && tab === 'completion' ? (
        automaticActivityCompletion ? <div className="surface workspace-empty"><p role="status">Dịch vụ xác nhận hoàn thành tạm thời không khả dụng.</p></div>
        : completionActivities?.length ? <ul className="review-list">{completionActivities.map((activity) => <li className="surface review-card" key={activity.id}>
          <div className="review-card-title"><h2>{titleWithDates(activity.name, activity.startAt, activity.endAt)}</h2><span className="status-label review-status" data-status="pending">Chờ hoàn thành</span></div>
          {activity.reviewSubmission && <ReviewSubmission {...activity.reviewSubmission} publication />}
          {activity.endAt && <p className="field-hint">Kết thúc {date.format(new Date(activity.endAt))}</p>}
          <div className="activity-card-actions">
          <button className="button button-outline" type="button" aria-expanded={results === activity.id} onClick={() => setResults(results === activity.id ? undefined : activity.id)}>Kết quả điểm danh</button>
          <OngoingActivityAction activity={activity} action="finalize" enabled />
          </div>
          {results === activity.id && <ActivityAttendanceResults activityId={activity.id} />}
        </li>)}</ul> : <div className="surface workspace-empty"><p role="status">{activities === null ? 'Tài khoản chưa có quyền duyệt hoàn thành.' :
          filteredSchedule ? 'Không tìm thấy hoạt động phù hợp.' : 'Chưa có hoạt động chờ duyệt hoàn thành.'}</p></div>
      ) : visibleReviews || completedHistory.length ? (visibleReviews?.length || completedHistory.length) ? <ul className="review-list">{visibleReviews?.map((row) => <li key={`publication:${row.id_yeu_cau_duyet}`}>
        {history ? <Link className="surface review-card review-link review-history-entry" href={`${embedded ? officerReviewsUrl + '&tab=history&' : '/system?'}review=${row.id_yeu_cau_duyet}`}>
          <div className="review-history-summary">
            <h2>{titleWithDates(row.name, row.startAt, row.endAt)} · Công bố</h2>
            <ReviewSubmission attempt={row.lan_gui} sentAt={row.thoi_gian_gui} />
          </div>
          <span className="status-label review-status" data-status={row.trang_thai}>{labels[row.trang_thai]}</span>
        </Link> : <Link className="surface review-card review-link" href={`${embedded ? officerReviewsUrl + '&tab=publication&' : '/system?'}review=${row.id_yeu_cau_duyet}`}>
          <div className="review-card-title"><h2>{titleWithDates(row.name, row.startAt, row.endAt)}</h2><span className="status-label review-status" data-status={row.trang_thai}>{labels[row.trang_thai]}</span></div>
          <ReviewSubmission attempt={row.lan_gui} sentAt={row.thoi_gian_gui} />
        </Link>}
      </li>)}
        {completedHistory.map((activity) => <li className="surface review-card review-history-entry" key={`completion:${activity.id}`}>
          <div className="review-history-summary">
            <h2>{titleWithDates(activity.name, activity.startAt, activity.endAt)} · Hoàn thành</h2>
            {activity.endAt && <p className="field-hint">Kết thúc · <time dateTime={activity.endAt}>{date.format(new Date(activity.endAt))}</time></p>}
          </div>
          <span className="status-label review-status" data-status="completed">Đã hoàn thành</span>
        </li>)}
      </ul> : <div className="surface workspace-empty"><p role="status">{filteredHistory || filteredSchedule ? 'Không tìm thấy hồ sơ phù hợp.' :
        officer && tab === 'publication' ? 'Chưa có hồ sơ chờ duyệt công bố.' : 'Chưa có hồ sơ xét duyệt.'}</p></div>
        : !error && <p role="status">Đang tải hồ sơ…</p>}
    </> : <>
      {item ? <section className="surface review-card review-detail">
        <div className="activity-detail-section-heading">
          <h2>{item.name}</h2>
          <button type="button" className="text-button status-label review-status review-attempt-trigger" data-status={item.trang_thai}
            aria-haspopup="dialog" onClick={() => {
              setAttempts(undefined);
              setAttemptsFailed(false);
              setAttemptsOpen(true);
              attemptsDialog.current?.showModal();
            }}>Lần {item.lan_gui} · {labels[item.trang_thai]}
            {item.trang_thai === 'approved' && item.thoi_gian_xu_ly && <> · <time dateTime={item.thoi_gian_xu_ly}>{date.format(new Date(item.thoi_gian_xu_ly))}</time></>}
          </button>
        </div>
        <dialog ref={attemptsDialog} className="surface face-guide review-attempt-dialog" aria-labelledby="review-attempt-dialog-title"
          onClose={() => setAttemptsOpen(false)}>
          <h2 id="review-attempt-dialog-title">{titleWithDates(item.name, item.detail.thoi_gian_bat_dau, item.detail.thoi_gian_ket_thuc)}</h2>
          <DialogCloseButton onClose={() => attemptsDialog.current?.close()} />
          {attemptsFailed ? <p role="alert">Không thể tải lịch sử xét duyệt.</p> : attempts ?
            attempts.length ? <ul className="review-attempt-list">{attempts.map((row) => <li key={row.id_yeu_cau_duyet}>
              <strong>Lần gửi {row.lan_gui}</strong>
              <span className="status-label review-status" data-status={row.trang_thai}>{labels[row.trang_thai]}</span>
              <time className="field-hint" dateTime={row.thoi_gian_gui}>{date.format(new Date(row.thoi_gian_gui))}</time>
            </li>)}</ul> : <p>Chưa có hồ sơ xét duyệt.</p> : <p role="status">Đang tải lịch sử xét duyệt…</p>}
        </dialog>
        {item.description && <p className="review-description">{item.description}</p>}
        <dl className="activity-facts review-facts">
          <div><dt>Phạm vi</dt><dd>{item.audience || labels[item.scope]}</dd></div>
          <div><dt>Thời gian</dt><dd>{date.format(new Date(item.detail.thoi_gian_bat_dau))} – {date.format(new Date(item.detail.thoi_gian_ket_thuc))}</dd></div>
          <div><dt>Địa điểm</dt><dd>{item.detail.dia_diem}</dd></div>
          {item.detail.ghi_chu_dia_diem && <div><dt>Ghi chú địa điểm</dt><dd>{item.detail.ghi_chu_dia_diem}</dd></div>}
          <div><dt>Điểm hoạt động</dt><dd>{item.points}</dd></div>
          <div><dt>Giới hạn đăng ký</dt><dd>{item.capacity ?? 'Không giới hạn'}</dd></div>
        </dl>
        {item.ly_do_tu_choi && <div className="review-decision"><h3>Lý do từ chối</h3><p className="review-description">{item.ly_do_tu_choi}</p></div>}
        <ul className="review-documents" aria-label="Tệp đính kèm">
          <ReviewDocument label="Kế hoạch hoạt động" name={item.planName} url={`${endpoint}/${reviewId}/documents/plan`} />
          <ReviewDocument label="Công văn" name={item.letterName} url={`${endpoint}/${reviewId}/documents/letter`} />
        </ul>
        {officer && !historyOnly && item.trang_thai === 'pending' && <div className="review-decision">
          <div className="activity-card-actions">
            <button className="button button-primary" type="button" disabled={saving} onClick={() => void decide('approved')}>Duyệt</button>
            <button className="button button-outline" type="button" aria-haspopup="dialog" disabled={saving} onClick={() => {
              setReason('');
              setRejectionError('');
              rejectionDialog.current?.showModal();
            }}>Từ chối</button>
          </div>
          <dialog ref={rejectionDialog} id="rejection-dialog" className="surface face-guide" aria-labelledby="rejection-dialog-title"
            onCancel={(event) => { if (saving) event.preventDefault(); }}>
            <h2 id="rejection-dialog-title">Từ chối hồ sơ</h2>
            <DialogCloseButton disabled={saving} onClose={() => rejectionDialog.current?.close()} />
            <form noValidate onSubmit={(event) => { event.preventDefault(); void decide('rejected'); }}>
              <label className="field">Lý do từ chối
                <textarea rows={3} value={reason} maxLength={1000} required disabled={saving}
                  onChange={(event) => { setReason(event.target.value); setRejectionError(''); }} />
              </label>
              {rejectionError && <p className="form-error" role="alert">{rejectionError}</p>}
              <div className="face-guide-actions">
                <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Đang xử lý…' : 'Xác nhận'}</button>
              </div>
            </form>
          </dialog>
        </div>}
        {!officer && item.activityStatus === 'draft' && <Link href={`/system?view=activities&editor=${item.id_hoat_dong}`}>Mở hoạt động</Link>}
      </section> : !error && <p role="status">Đang tải hồ sơ…</p>}
    </>}
  </div>;
}
