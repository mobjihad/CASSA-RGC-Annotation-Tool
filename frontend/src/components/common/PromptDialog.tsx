import { ReactNode, useEffect, useState } from 'react';

export function PromptDialog({
  open, title, label, type = 'text', placeholder, initialValue = '', confirmLabel = 'Save',
  children, onSubmit, onCancel
}: {
  open: boolean;
  title: string;
  label?: string;
  type?: 'text' | 'password';
  placeholder?: string;
  initialValue?: string;
  confirmLabel?: string;
  children?: ReactNode;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initialValue);

  // reset the field each time the dialog opens
  useEffect(() => { if (open) setValue(initialValue); }, [open, initialValue]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  const submit = () => { if (value.trim()) onSubmit(value); };

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="eyebrow" style={{ marginBottom: '0.4rem' }}>Prompt</div>
        <h3>{title}</h3>
        {children && <div className="muted" style={{ margin: '0.85rem 0 0' }}>{children}</div>}
        <label className="stack-tight" style={{ display: 'block', margin: '0.85rem 0 1.25rem' }}>
          {label && <span className="eyebrow">{label}</span>}
          <input
            autoFocus
            type={type}
            value={value}
            placeholder={placeholder}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
          />
        </label>
        <hr className="rule" />
        <div className="row-end">
          <button onClick={onCancel}>Cancel</button>
          <button className="primary" onClick={submit} disabled={!value.trim()}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
