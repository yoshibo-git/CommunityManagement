import { useState } from 'react';
import { Icon } from './icon';

export function useRecordSearch(label: string) {
  const [value, setValue] = useState('');
  const term = value.trim().toLocaleLowerCase('vi');
  const matches = (...fields: (string | null)[]) =>
    !term || fields.some(field => field?.toLocaleLowerCase('vi').includes(term));

  const control = <label className="record-search">
    <Icon name="search" />
    <input type="search" aria-label={label} placeholder={label} value={value}
      onChange={event => setValue(event.target.value)} />
  </label>;
  return { control, matches, term };
}
