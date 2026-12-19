'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  inputMode?: {
    placeholder: string;
    type?: 'text' | 'password';
    minLength?: number;
  };
  onConfirm: (inputValue?: string) => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Подтвердить',
  cancelLabel = 'Отмена',
  inputMode,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [inputValue, setInputValue] = useState('');

  useEffect(() => {
    if (open) setInputValue('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCancel();
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onCancel]);

  if (!open || typeof document === 'undefined') return null;

  const canSubmit =
    !inputMode ||
    (inputValue.trim().length >= (inputMode.minLength ?? 1));

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onSubmit={(e) => {
          e.preventDefault();
          if (!canSubmit) return;
          onConfirm(inputMode ? inputValue : undefined);
        }}
        className="panel-elevated w-full max-w-md p-6 space-y-5 max-h-[90dvh] overflow-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5">
            <h3 className="text-base font-medium text-ink tracking-[-0.01em]">
              {title}
            </h3>
            {description && (
              <p className="text-sm text-muted leading-relaxed">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Закрыть"
            className="text-muted hover:text-ink p-1 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {inputMode && (
          <input
            type={inputMode.type ?? 'text'}
            autoFocus
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder={inputMode.placeholder}
            className="tactical-input w-full font-mono"
          />
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-ink/[0.08]">
          <button
            type="button"
            onClick={onCancel}
            autoFocus={!inputMode}
            className="btn-secondary px-4 py-2 text-xs cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="btn-primary px-5 py-2 text-xs disabled:opacity-40 cursor-pointer"
          >
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
