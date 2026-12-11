'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from './toast';
import { useAuth } from './auth-context';
import { DialogCloseButton } from './dialog-close-button';
import { ActivityDocumentField, type ActivityDocument } from './activity-document-field';
import { displayDate } from '@/lib/officer-activities';

export function TaskCompletion({ activityId, activityTitle, taskId, name, status, enabled = true, description, type, assignee, startAt, endAt }: {
  activityId: number; activityTitle: string; taskId: number; name: string; status?: string; enabled?: boolean; description?: string | null;
  type?: string | null; assignee?: string; startAt?: string | null; endAt?: string | null;
}) {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [document, setDocument] = useState<ActivityDocument | null>(null);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const responsible = assignee ?? user?.name;
  const completed = saved || status === 'completed';
  const canConfirm = enabled && !!status && !completed;
  const typeLabel = type === 'leader' ? 'Trưởng BTC' : type === 'member' ? 'Thành viên' : 'Được phân công';
  const file = document?.file;

  useEffect(() => {
    const url = document?.url;
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [document]);

  useEffect(() => {
    if (!open || !completed || document) return;
    const controller = new AbortController();
    void fetch(`/api/backend/activities/${activityId}/tasks/${taskId}/evidence`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return;
        const blob = await response.blob();
        const name = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1];
        if (!name || controller.signal.aborted) return;
        setDocument({ file: new File([blob], name, { type: blob.type }), url: URL.createObjectURL(blob) });
      }).catch(() => {});
    return () => controller.abort();
  }, [activityId, completed, document, open, taskId]);

  async function complete() {
    if (!canConfirm || saving || !file) return;
    setSaving(true);
    try {
      const form = new FormData();
      form.set('evidence', file);
      const response = await fetch(`/api/backend/activities/${activityId}/tasks/${taskId}/complete`, {
        method: 'POST', body: form,
      });
      if (!response.ok) {
        const { message } = await response.json().catch(() => ({})) as { message?: string };
        toast('error', message ?? 'Không thể cập nhật nhiệm vụ. Vui lòng thử lại.', dialog.current);
        return;
      }
      setSaved(true);
      dialog.current?.close();
      toast('success', 'Đã đánh dấu nhiệm vụ hoàn thành.');
      router.refresh();
    } catch {
      toast('error', 'Không thể cập nhật nhiệm vụ. Vui lòng thử lại.', dialog.current);
    } finally {
      setSaving(false);
    }
  }

  return <>
    <button type="button" className="text-button task-detail-trigger" aria-label={`${typeLabel}: ${name}`}
      aria-haspopup="dialog" onClick={() => { dialog.current?.showModal(); setOpen(true); }}>{typeLabel}</button>
    <dialog ref={dialog} className="surface face-guide task-detail-dialog" aria-labelledby={title}
      onClose={() => setOpen(false)} onCancel={(event) => { if (saving) event.preventDefault(); }}>
      <h2 id={title}>{name}</h2>
      <DialogCloseButton disabled={saving} onClose={() => dialog.current?.close()} />
      <dl className="activity-facts">
        <div className="full-width"><dt>Hoạt động</dt><dd>{activityTitle}</dd></div>
        {type && <div><dt>Loại nhiệm vụ</dt><dd>{typeLabel}</dd></div>}
        {responsible && <div><dt>Người phụ trách</dt><dd>{responsible}</dd></div>}
        <div><dt>Trạng thái</dt><dd>{completed ? 'Hoàn thành' : 'Chưa hoàn thành'}</dd></div>
        {startAt && <div><dt>Bắt đầu</dt><dd>{displayDate(startAt)}</dd></div>}
        {endAt && <div><dt>Kết thúc</dt><dd>{displayDate(endAt)}</dd></div>}
        <div className="full-width"><dt>Mô tả nhiệm vụ</dt><dd>{description || 'Chưa có mô tả.'}</dd></div>
      </dl>
      {(canConfirm || completed) && <form onSubmit={(event) => { event.preventDefault(); void complete(); }}>
        <ActivityDocumentField label="Minh chứng hoàn thành" documentLabel="minh chứng hoàn thành"
          evidence disabled={!canConfirm || saving} selected={document} removed={false}
          onSelect={setDocument} onRemove={() => setDocument(null)} />
        <div className="face-guide-actions">
          <button type="submit" className="button button-primary" disabled={!canConfirm || !file || saving}>{saving ? 'Đang lưu…' : 'Xác nhận'}</button>
        </div>
      </form>}
    </dialog>
  </>;
}
