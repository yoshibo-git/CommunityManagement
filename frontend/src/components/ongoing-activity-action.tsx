'use client';

import { DialogCloseButton } from './dialog-close-button';

import { useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { automaticActivityCompletion, type SystemActivity } from '@/lib/workspace';
import { useToast } from './toast';

const actions = {
  'end-early': { label: 'Kết thúc', title: 'Xác nhận kết thúc sớm', success: automaticActivityCompletion
    ? 'Hoạt động đang chờ chốt kết quả.' : 'Hoạt động đã chuyển sang Chờ xác nhận hoàn thành.' },
  incident: { label: 'Sự cố', title: 'Xác nhận báo sự cố', success: 'Hoạt động đã tạm ngưng do sự cố.' },
  resume: { label: 'Tiếp tục', title: 'Xác nhận tiếp tục hoạt động', success: 'Hoạt động đã tiếp tục.' },
  'close-incident': { label: 'Kết thúc', title: 'Xác nhận kết thúc do sự cố', success: 'Hoạt động đã kết thúc do sự cố.' },
  finalize: { label: 'Xác nhận', title: 'Xác nhận hoàn thành hoạt động', success: 'Đã xác nhận hoàn thành hoạt động.' },
};

export function OngoingActivityAction({ activity, action, enabled, detail = false, onStatusChange }: {
  activity: SystemActivity; action: keyof typeof actions; enabled: boolean; detail?: boolean;
  onStatusChange?: (status: 'pending_issues' | 'progress') => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const incident = action === 'incident';
  const { label, title, success } = actions[action];

  if (!enabled) return <button type="button" className="button button-outline" disabled>{label}</button>;

  async function submit(form: FormData) {
    if (pending) return;
    const reason = String(form.get('reason') ?? '').trim();
    if (incident && !reason) { toast('error', 'Nhập lý do sự cố.', dialog.current); return; }
    setPending(true);
    try {
      const body = incident ? { reason } : {};
      const response = await fetch(`/api/backend/activities/${activity.id}/${action}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      if (!response.ok) {
        const result = await response.json() as { message?: string };
        toast('error', result.message ?? 'Không thể thực hiện thao tác.', dialog.current);
        return;
      }
      dialog.current?.close();
      toast('success', success);
      if (onStatusChange && (incident || action === 'resume')) {
        onStatusChange(incident ? 'pending_issues' : 'progress');
        return;
      }
      if (detail) router.replace(action === 'close-incident' || action === 'finalize'
        ? `/system?view=published&activity=${activity.id}`
        : '/system?view=attendance');
      router.refresh();
    } catch {
      toast('error', 'Không thể xác nhận kết quả. Vui lòng kiểm tra lại.', dialog.current);
    } finally {
      setPending(false);
    }
  }

  return <>
    <button type="button" className={action === 'finalize' ? 'button button-primary' : 'button button-outline'} onClick={() => dialog.current?.showModal()}>{label}</button>
    <dialog ref={dialog} id={`${titleId}-dialog`} className="surface face-guide ongoing-activity-dialog" aria-labelledby={titleId}
      onCancel={(event) => { if (pending) event.preventDefault(); }}>
      <h2 id={titleId}>{title}</h2>
      <DialogCloseButton disabled={pending} onClose={() => dialog.current?.close()} />
      <p>{incident ? `Báo sự cố cho “${activity.name}” sẽ tạm ngừng điểm danh.`
        : action === 'resume' ? `“${activity.name}” sẽ tiếp tục diễn ra.`
          : action === 'close-incident' ? `“${activity.name}” sẽ chuyển sang Kết thúc do sự cố.`
            : action === 'finalize' ? `Kết quả điểm danh đã lưu của “${activity.name}” sẽ được dùng để chốt kết quả tham gia.`
              : automaticActivityCompletion ? `“${activity.name}” sẽ được chốt khi đến giờ kết thúc đã đặt và hết giờ Check-out.`
                : `“${activity.name}” sẽ chuyển sang Chờ xác nhận hoàn thành.`}</p>
      <form onSubmit={(event) => { event.preventDefault(); void submit(new FormData(event.currentTarget)); }}>
        <fieldset disabled={pending} className="ongoing-activity-fields">
          {incident && <label className="field">Lý do sự cố<textarea name="reason" required maxLength={1000} /></label>}
        </fieldset>
        <div className="face-guide-actions">
          <button type="submit" className="button button-primary" disabled={pending}>{pending ? 'Đang xử lý…' : 'Xác nhận'}</button>
        </div>
      </form>
    </dialog>
  </>;
}
