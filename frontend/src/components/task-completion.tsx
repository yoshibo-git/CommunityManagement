'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from './toast';
import { useAuth } from './auth-context';
import { DialogCloseButton } from './dialog-close-button';
import { ActivityDocumentField, type ActivityDocument } from './activity-document-field';
import list from './task-list.module.css';
import styles from './workspace.module.css';
import { displayDate } from '@/lib/officer-activities';

import { taskStatus, taskTypes, type TaskTiming } from '@/lib/workspace';
import { TaskChangeForm } from './task-change';

export function TaskCompletion({ activityId, activityTitle, taskId, name, status, enabled = true, description, type, assignee, assigneeCode, startAt, endAt, deadlineAt, change, requestLimit, card, proxy, review, nameTrigger }: TaskTiming & {
  nameTrigger?: boolean;
  card?: boolean; proxy?: boolean; review?: boolean;
  activityId: number; activityTitle: string; taskId: number; name: string; status?: string; enabled?: boolean; description?: string | null;
  type?: string | null; assignee?: string; assigneeCode?: string; startAt?: string | null; endAt?: string | null;
}) {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string>();
  const [document, setDocument] = useState<ActivityDocument | null>(null);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const responsible = assignee ?? user?.name;
  const completed = status === 'completed' || saved === 'completed';
  const pending = !completed && (status === 'pending_review' || saved === 'pending_review');
  const submitted = completed || pending;
  const displayStatus = completed ? 'completed' : pending ? 'pending_review' : status;
  const canReview = review && pending && enabled;
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (!deadlineAt || submitted || proxy) return;
    const deadline = Date.parse(deadlineAt);
    if (!Number.isFinite(deadline)) return;
    let timer: number;
    function update() {
      const remaining = deadline + 1 - Date.now();
      setExpired(remaining <= 0);
      if (remaining > 0) timer = window.setTimeout(update, Math.min(remaining, 2147483647));
    }
    update();
    return () => clearTimeout(timer);
  }, [submitted, deadlineAt, proxy]);
  const overdue = !submitted && !proxy && expired;
  const [intent, setIntent] = useState<'transfer' | 'extension' | 'details'>();
  const details = intent === 'details';
  const compact = intent === 'extension' || intent === 'transfer';
  const accepted = status === 'in_progress';
  const personal = enabled && !proxy && user?.role !== 'staff' && !submitted && !!requestLimit;
  const canAccept = personal && status === 'assigned';
  const canExtend = personal && accepted && change?.status !== 'pending' && deadlineAt &&
    Date.parse(deadlineAt) + 60000 < Date.parse(requestLimit);
  const canConfirm = enabled && (accepted || proxy) && status !== 'reassignment' && (user?.role !== 'staff' || proxy) && !!status && !submitted && !overdue;
  const typeLabel = taskTypes[type ?? ''] ?? 'Được phân công';
  const file = document?.file;

  useEffect(() => {
    const url = document?.url;
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [document]);

  useEffect(() => {
    if (!open || details || !submitted || document) return;
    const controller = new AbortController();
    void fetch(`/api/backend/activities/${activityId}/tasks/${taskId}/evidence`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Evidence unavailable');
        const blob = await response.blob();
        const name = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1];
        if (!name || controller.signal.aborted) return;
        setDocument({ file: new File([blob], name, { type: blob.type }), url: URL.createObjectURL(blob) });
      }).catch(() => {
        if (!controller.signal.aborted) toast('error', 'Không thể tải minh chứng.', dialog.current);
      });
    return () => controller.abort();
  }, [activityId, submitted, document, open, taskId, toast, details]);

  function show(action?: typeof intent) {
    setIntent(action);
    setOpen(true);
    if (dialog.current?.open) {
      dialog.current.scrollTop = 0;
      dialog.current.querySelector('h2')?.focus();
    } else dialog.current?.showModal();
  }

  async function accept() {
    if (!canAccept || saving) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/backend/activities/${activityId}/tasks/${taskId}/accept`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      if (!response.ok || (await response.json()).status !== 'in_progress') throw new Error();
      dialog.current?.close();
      toast('success', 'Đã nhận nhiệm vụ.');
      router.refresh();
    } catch {
      toast('error', 'Không thể nhận nhiệm vụ. Vui lòng tải lại để kiểm tra.', dialog.current?.open ? dialog.current : undefined);
    } finally {
      setSaving(false);
    }
  }

  const acceptButton = <button type="button" className="button button-primary" data-action="accept"
    disabled={saving} onClick={accept}>{saving ? 'Đang xử lý…' : 'Nhận nhiệm vụ'}</button>;

  async function complete() {
    if ((!canConfirm && !canReview) || saving || !file) return;
    setSaving(true);
    try {
      const form = new FormData();
      if (!canReview) form.set('evidence', file);
      const response = await fetch(`/api/backend/activities/${activityId}/tasks/${taskId}/complete`, {
        method: 'POST', body: canReview ? JSON.stringify({ action: 'approve' }) : form,
        headers: canReview ? { 'Content-Type': 'application/json' } : undefined,
      });
      if (!response.ok) {
        const { message } = await response.json().catch(() => ({})) as { message?: string };
        toast('error', message ?? 'Không thể cập nhật nhiệm vụ. Vui lòng thử lại.', dialog.current);
        return;
      }
      const result = await response.json() as { status: string };
      if (!['pending_review', 'completed'].includes(result.status)) throw new Error('Invalid task status');
      setSaved(result.status);
      dialog.current?.close();
      toast('success', result.status === 'completed' ? 'Đã duyệt nhiệm vụ.' : 'Đã gửi minh chứng, chờ xác nhận.');
      router.refresh();
    } catch {
      toast('error', 'Không thể cập nhật nhiệm vụ. Vui lòng thử lại.', dialog.current);
    } finally {
      setSaving(false);
    }
  }

  const handling = proxy && change?.status === 'pending';
  const actionLabel = handling ? 'Xử lý yêu cầu' : canReview ? 'Duyệt nhiệm vụ' :
    submitted ? 'Xem minh chứng' : canConfirm ? 'Xác nhận hoàn thành' : null;

  return <>
    <button type="button" data-action={card ? 'details' : undefined}
      className={nameTrigger ? styles.assignmentName : card ? 'button' : 'text-button task-detail-trigger'}
      aria-label={card || nameTrigger ? undefined : `${typeLabel}: ${name}`} aria-haspopup="dialog"
      onClick={() => show(card ? 'details' : undefined)}>
      {nameTrigger ? name : card ? 'Xem nhiệm vụ' : typeLabel}
    </button>
    <dialog ref={dialog} data-intent={intent} className={`surface task-detail-dialog ${styles.taskDialog} ${compact ? list.compact : ''}`} aria-labelledby={title}
      onClose={() => setOpen(false)} onCancel={(event) => { if (saving) event.preventDefault(); }}>
      <header>
        <h2 id={title} tabIndex={-1}>{intent === 'transfer' ? 'Từ chối nhiệm vụ' : intent === 'extension' ? 'Gia hạn nhiệm vụ' : details || nameTrigger ? 'Chi tiết nhiệm vụ' : canReview ? 'Duyệt nhiệm vụ' : card ? canConfirm ? 'Xác nhận nhiệm vụ' : 'Chi tiết nhiệm vụ' : name}</h2>
        <DialogCloseButton disabled={saving} onClose={() => dialog.current?.close()} />
      </header>
      {compact ? <div className={list.activity}><small>Hoạt động</small>{activityTitle}</div> : <dl className="activity-facts">
        <div className="full-width"><dt>Hoạt động</dt><dd>{activityTitle}</dd></div>
        {(card || nameTrigger) && <div><dt>Nhiệm vụ</dt><dd data-task-name="">{name}</dd></div>}
        {type && <div><dt>Loại nhiệm vụ</dt><dd>{typeLabel}</dd></div>}
        {responsible && <div><dt>{status === 'reassignment' ? 'Người đã từ chối' : 'Người phụ trách'}</dt><dd>{responsible}{assigneeCode && <small className={list.code}>{assigneeCode}</small>}</dd></div>}
        <div><dt>Trạng thái</dt><dd><span className={nameTrigger || (card && !canConfirm && !canReview) ? styles.taskStatusText : 'status-label'} data-status={overdue ? 'overdue' : displayStatus}>{taskStatus(overdue ? 'overdue' : displayStatus)}</span></dd></div>
        {deadlineAt && <div><dt>Hạn hoàn thành</dt><dd>{displayDate(deadlineAt)}</dd></div>}
        {startAt && <div><dt>Bắt đầu</dt><dd>{displayDate(startAt)}</dd></div>}
        {endAt && <div><dt>Kết thúc</dt><dd>{displayDate(endAt)}</dd></div>}
        <div className="full-width"><dt>Mô tả nhiệm vụ</dt><dd>{description || 'Chưa có mô tả.'}</dd></div>
      </dl>}
      {details && (canAccept || actionLabel || (personal && accepted)) && <div className={list.actions}>
        {canAccept ? <>
          {acceptButton}
          <button type="button" className="button" data-action="decline"
            disabled={saving || change?.status === 'pending'} onClick={() => show('transfer')}>Từ chối</button>
        </> : actionLabel && <button type="button" className="button"
          data-action={handling ? 'request' : canReview || canConfirm ? 'accept' : 'evidence'}
          onClick={() => show()}>{actionLabel}</button>}
        {personal && accepted && <button type="button" className="button" data-action="request"
          disabled={!canExtend || saving} onClick={() => show('extension')}>Gia hạn</button>}
      </div>}
      {!card && canAccept && acceptButton}
      {open && !details && enabled && !submitted && requestLimit && (proxy || !card || intent || change?.status === 'pending') &&
        <TaskChangeForm intent={intent} accepted={accepted} key={change?.id}
        endpoint={`/api/backend/activities/${activityId}/tasks/${taskId}/requests`}
        manager={!!proxy} leader={type === 'leader'} change={change} requestLimit={requestLimit}
        deadlineAt={deadlineAt} saving={saving} setSaving={setSaving} />}
      {!intent && (canConfirm || submitted) && <form onSubmit={(event) => { event.preventDefault(); void complete(); }}>
        <ActivityDocumentField label="Minh chứng hoàn thành" documentLabel="minh chứng hoàn thành"
          evidence disabled={!canConfirm || saving} selected={document} removed={false}
          onSelect={setDocument} onRemove={() => setDocument(null)} />
        <div className={styles.taskActions}>
          <button type="submit" className="button button-primary" disabled={(!canConfirm && !canReview) || !file || saving}>{saving ? 'Đang lưu…' : canReview ? 'Duyệt hoàn thành' : 'Xác nhận'}</button>
        </div>
      </form>}
    </dialog>
  </>;
}
