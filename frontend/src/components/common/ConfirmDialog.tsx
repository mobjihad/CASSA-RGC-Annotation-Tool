import { ReactNode, useEffect } from 'react';

export function ConfirmDialog({ open, title, children, onConfirm, onCancel, danger = false }: {
  open: boolean; title: string; children?: ReactNode; onConfirm: () => void; onCancel: () => void; danger?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="eyebrow" style={{ marginBottom: '0.4rem' }}>Confirm</div>
        <h3>{title}</h3>
        <div className="muted" style={{ margin: '0.85rem 0 1.25rem' }}>{children}</div>
        <hr className="rule" />
        <div className="row-end">
          <button onClick={onCancel}>Cancel</button>
          <button className={danger ? 'danger' : 'primary'} onClick={onConfirm}>{danger ? 'Delete' : 'Confirm'}</button>
        </div>
      </div>
    </div>
  );
}
