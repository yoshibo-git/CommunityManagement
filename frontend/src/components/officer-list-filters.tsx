import { SelectField } from './select-field';

export function OfficerListFilters({ search, placeholder, onSearch, filterLabel, filter, options, onFilter, children }: {
  children?: React.ReactNode;
  search: string; placeholder: string; onSearch: (value: string) => void;
  filterLabel: string; filter: string; options: { value: string; label: string }[]; onFilter: (value: string) => void;
}) {
  return <div className="activity-results-filters" role="search">
    <label className="field">Tìm kiếm
      <input type="search" value={search} onChange={(event) => onSearch(event.target.value)} placeholder={placeholder} />
    </label>
    <label className="field">{filterLabel}
      <SelectField value={filter} onChange={(event) => onFilter(event.target.value)}>
        <option value="">Tất cả</option>
        {options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
      </SelectField>
    </label>
    {children}
  </div>;
}
