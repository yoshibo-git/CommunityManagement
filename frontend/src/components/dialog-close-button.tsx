import { Icon } from './icon';

export function DialogCloseButton({ onClose, disabled }: { onClose: () => void; disabled?: boolean }) {
  return <button type="button" className="icon-button dialog-close-button" aria-label="Đóng" title="Đóng"
    disabled={disabled} onClick={onClose}><Icon name="close" /></button>;
}
