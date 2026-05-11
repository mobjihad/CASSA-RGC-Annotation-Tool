interface Type { _id: string; name: string; isActive: boolean; }

export function DropdownType({ value, onChange, types, placeholder = 'Select type' }: {
  value: string;
  onChange: (v: string) => void;
  types: Type[];
  placeholder?: string;
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} style={{ width: '100%' }}>
      <option value="">{placeholder}</option>
      {types.filter((t) => t.isActive).map((t) => (
        <option key={t._id} value={t._id}>{t.name}</option>
      ))}
    </select>
  );
}
