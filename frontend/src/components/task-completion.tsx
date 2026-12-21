'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from './toast';
import { useAuth } from './auth-context';
import { DialogCloseButton } from './dialog-close-button';
import { ActivityDocumentField, type ActivityDocument } from './activity-document-field';
import styles from './workspace.module.css';
import { displayDate } from '@/lib/officer-activities';

export const taskTypes: Record<string, string> = { leader: 'Chủ toạ', member: 'Thành viên', logistics: 'Hậu cần' };
export function taskStatus(status?: string) {
  if (status === 'overdue') return 'Quá hạn';
  if (status === 'completed') return 'Hoàn thành';
  if (status === 'pending_review') return 'Chờ xác nhận';
  return 'Chưa hoàn thành';
}

export function TaskCompletion({ activityId, activityTitle, taskId, name, status, enabled = true, description, type, assignee, startAt, endAt, deadlineAt, card, proxy, review, nameTrigger }: {
  nameTrigger?: boolean;
  deadlineAt?: string | null; card?: boolean; proxy?: boolean; review?: boolean;
  activityId: number; activityTitle: string; taskId: number; name: string; status?: string; enabled?: boolean; description?: string | null;
  type?: string | null; assignee?: string; startAt?: string | null; endAt?: string | null;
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
  const canConfirm = enabled && (user?.role !== 'staff' || proxy) && !!status && !submitted && !overdue;
  const typeLabel = taskTypes[type ?? ''] ?? 'Được phân công';
  const file = document?.file;

  useEffect(() => {
    const url = document?.url;
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [document]);

  useEffect(() => {
    if (!open || !submitted || document) return;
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
  }, [activityId, submitted, document, open, taskId, toast]);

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

  return <>
    <button type="button" className={nameTrigger ? styles.assignmentName : card ? 'button' : 'text-button task-detail-trigger'}
      aria-label={card || nameTrigger ? undefined : `${typeLabel}: ${name}`} aria-haspopup="dialog"
      onClick={() => { dialog.current?.showModal(); setOpen(true); }}>
      {nameTrigger ? name : !card ? typeLabel : canReview ? 'Duyệt nhiệm vụ' : submitted ? 'Xem minh chứng' : canConfirm ? 'Xác nhận hoàn thành' : 'Xem nhiệm vụ'}
    </button>
    <dialog ref={dialog} className={`surface task-detail-dialog ${styles.taskDialog}`} aria-labelledby={title}
      onClose={() => setOpen(false)} onCancel={(event) => { if (saving) event.preventDefault(); }}>
      <header>
        <h2 id={title}>{nameTrigger ? 'Chi tiết nhiệm vụ' : canReview ? 'Duyệt nhiệm vụ' : card ? canConfirm ? 'Xác nhận nhiệm vụ' : 'Chi tiết nhiệm vụ' : name}</h2>
        <DialogCloseButton disabled={saving} onClose={() => dialog.current?.close()} />
      </header>
      <dl className="activity-facts">
        <div className="full-width"><dt>Hoạt động</dt><dd>{activityTitle}</dd></div>
        {(card || nameTrigger) && <div><dt>Nhiệm vụ</dt><dd>{name}</dd></div>}
        {type && <div><dt>Loại nhiệm vụ</dt><dd>{typeLabel}</dd></div>}
        {responsible && <div><dt>Người phụ trách</dt><dd>{responsible}</dd></div>}
        <div><dt>Trạng thái</dt><dd><span className={nameTrigger || (card && !canConfirm && !canReview) ? styles.taskStatusText : 'status-label'} data-status={overdue ? 'overdue' : displayStatus}>{taskStatus(overdue ? 'overdue' : displayStatus)}</span></dd></div>
        {deadlineAt && <div><dt>Hạn hoàn thành</dt><dd>{displayDate(deadlineAt)}</dd></div>}
        {startAt && <div><dt>Bắt đầu</dt><dd>{displayDate(startAt)}</dd></div>}
        {endAt && <div><dt>Kết thúc</dt><dd>{displayDate(endAt)}</dd></div>}
        <div className="full-width"><dt>Mô tả nhiệm vụ</dt><dd>{description || 'Chưa có mô tả.'}</dd></div>
      </dl>
      {(canConfirm || submitted) && <form onSubmit={(event) => { event.preventDefault(); void complete(); }}>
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
