'use client';

import { useId, useState, type RefObject } from 'react';
import { useToast } from './toast';
import { DialogCloseButton } from './dialog-close-button';

export function AdminActionDialog({ dialog, title, message, onConfirm, closeInHeader, confirmLabel = title, confirmClass = 'button button-outline activity-danger' }: {
  dialog: RefObject<HTMLDialogElement | null>;
  title: string;
  message: string;
  onConfirm: () => Promise<string | null>;
  confirmLabel?: string;
  confirmClass?: string;
  closeInHeader?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const id = useId();
  const toast = useToast();
  return <dialog ref={dialog} id={id} className="surface face-guide" aria-label={title}
    onCancel={(event) => { if (pending) event.preventDefault(); }}>
    <h2>{title}</h2>
    {closeInHeader && <DialogCloseButton disabled={pending} onClose={() => dialog.current?.close()} />}
    <p>{message}</p>
    <div className="face-guide-actions">
      {!closeInHeader && <button type="button" className="button button-outline" disabled={pending} onClick={() => dialog.current?.close()}>Hủy</button>}
      <button type="button" className={confirmClass} disabled={pending} onClick={async () => {
        if (pending) return;
        setPending(true);
        try {
          const failure = await onConfirm();
          if (failure) toast('error', failure, dialog.current);
          else dialog.current?.close();
        } catch {
          toast('error', 'Không thể kết nối dịch vụ.', dialog.current);
        } finally {
          setPending(false);
        }
      }}>{pending ? 'Đang xử lý…' : confirmLabel}</button>
    </div>
  </dialog>;
}
