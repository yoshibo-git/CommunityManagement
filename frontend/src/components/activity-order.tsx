import { SelectField } from './select-field';

export function orderActivities<T extends { name: string; startAt: string | null }>(items: T[], order: string) {
  if (!order) return items;
  return [...items].sort((a, b) => {
    if (order === 'name') return a.name.localeCompare(b.name, 'vi');
    const first = Date.parse(a.startAt ?? '');
    const second = Date.parse(b.startAt ?? '');
    if (!Number.isFinite(first)) return Number.isFinite(second) ? 1 : 0;
    if (!Number.isFinite(second)) return -1;
    return order === 'asc' ? first - second : second - first;
  });
}

export function ActivityOrder({ value, onChange }: { value: string; onChange: (order: string) => void }) {
  return <label className="field">Sắp xếp
    <SelectField value={value} onChange={event => onChange(event.target.value)}>
      <option value="">Mặc định</option>
      <option value="asc">Bắt đầu sớm nhất</option>
      <option value="desc">Bắt đầu muộn nhất</option>
      <option value="name">Tên từ A đến Z</option>
    </SelectField>
  </label>;
}
