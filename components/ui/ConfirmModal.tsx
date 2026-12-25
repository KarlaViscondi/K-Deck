'use client';

import { Modal } from './Modal';

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel?: string;
  variant?: 'primary' | 'danger' | 'warning';
  onConfirm: () => void;
}

export function ConfirmModal({
  state,
  loading = false,
  onClose,
}: {
  state: ConfirmDialogState | null;
  loading?: boolean;
  onClose: () => void;
}) {
  const btnClass =
    state?.variant === 'danger'
      ? 'btn-danger'
      : state?.variant === 'warning'
        ? 'btn-warning'
        : 'btn-primary';

  return (
    <Modal open={Boolean(state)} title={state?.title ?? 'Confirmar'} onClose={onClose}>
      {state && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <p style={{ fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
            {state.message}
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="btn" onClick={onClose} disabled={loading}>
              Cancelar
            </button>
            <button
              type="button"
              className={`btn ${btnClass}`}
              disabled={loading}
              onClick={() => {
                const action = state.onConfirm;
                onClose();
                action();
              }}
            >
              {state.confirmLabel ?? 'Confirmar'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
