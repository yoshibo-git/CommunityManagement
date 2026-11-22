'use client';

import { useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { SystemActivity } from '@/lib/workspace';
import { useToast } from './toast';

const actions = {
  'end-early': { label: 'Kết thúc', title: 'Xác nhận kết thúc sớm', success: 'Hoạt động đã chuyển sang Chờ xác nhận hoàn thành.' },
  incident: { label: 'Sự cố', title: 'Xác nhận báo sự cố', success: 'Hoạt động đã chuyển sang Đang xử lý sự cố.' },
};

export function OngoingActivityAction({ activity, action, enabled, detail = false }: {
  activity: SystemActivity; action: keyof typeof actions; enabled: boolean; detail?: boolean;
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
    if (incident && !reason) { toast('error', 'Nhập lý do sự cố.'); return; }
    setPending(true);
    try {
      const body = incident ? { reason } : {};
      const response = await fetch(`/api/backend/activities/${activity.id}/${action}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      if (!response.ok) {
        const result = await response.json() as { message?: string };
        toast('error', result.message ?? 'Không thể thực hiện thao tác.');
        return;
      }
      dialog.current?.close();
      toast('success', success);
      if (detail) router.replace('/system?view=attendance');
      router.refresh();
    } catch {
      toast('error', 'Không thể xác nhận kết quả. Vui lòng kiểm tra lại.');
    } finally {
      setPending(false);
    }
  }

  return <>
    <button type="button" className="button button-outline" onClick={() => dialog.current?.showModal()}>{label}</button>
    <dialog ref={dialog} className="surface face-guide ongoing-activity-dialog" aria-labelledby={titleId}
      onCancel={(event) => { if (pending) event.preventDefault(); }}>
      <h2 id={titleId}>{title}</h2>
      <p>{incident
        ? `Báo sự cố cho “${activity.name}” sẽ tạm ngừng điểm danh.`
        : `“${activity.name}” sẽ chuyển sang Chờ xác nhận hoàn thành.`}</p>
      <form onSubmit={(event) => { event.preventDefault(); void submit(new FormData(event.currentTarget)); }}>
        <fieldset disabled={pending} className="ongoing-activity-fields">
          {incident && <label className="field">Lý do sự cố<textarea name="reason" required maxLength={1000} /></label>}
        </fieldset>
        <div className="face-guide-actions">
          <button type="button" className="button button-outline" disabled={pending} onClick={() => dialog.current?.close()}>Đóng</button>
          <button type="submit" className="button button-primary" disabled={pending}>{pending ? 'Đang xử lý…' : 'Xác nhận'}</button>
        </div>
      </form>
    </dialog>
  </>;
}
