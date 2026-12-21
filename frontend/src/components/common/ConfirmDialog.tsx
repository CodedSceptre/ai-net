import React, { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle } from 'lucide-react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import styles from './ConfirmDialog.module.css';

export type RiskLevel = 'low' | 'medium' | 'high';

export interface ConfirmDialogProps {
  /** Whether the dialog is visible. Alias of {@link ConfirmDialogProps.isOpen}, kept for existing call sites. */
  open?: boolean;
  /** Whether the dialog is visible. Takes precedence over {@link ConfirmDialogProps.open}. */
  isOpen?: boolean;
  /** Short title displayed in the dialog heading */
  title: string;
  /** Main explanation of what the action does */
  description: string;
  /** Explicit consequence statement (rendered in a warning box) */
  consequence?: string;
  /** Label for the primary destructive button (default: 'Confirm') */
  confirmLabel?: string;
  /** Label for the dismiss button (default: 'Cancel') */
  cancelLabel?: string;
  /** Visual severity of the dialog. Drives icon, border tint and confirm button colour. */
  risk?: RiskLevel;
  /** Required for high-risk dialogs: the exact string the user must type to unlock confirm. */
  confirmString?: string;
  /** Extra content rendered between the description and the action row (e.g. a reason textarea). */
  children?: React.ReactNode;
  /** Disables the confirm button in addition to the high-risk typing gate. */
  confirmDisabled?: boolean;
  /** Shows the confirm button in a busy state and disables both actions. */
  confirmBusy?: boolean;
  /** Called when the user explicitly confirms the action */
  onConfirm: () => void;
  /** Called when the dialog is dismissed (Cancel, Escape or backdrop click) */
  onCancel: () => void;
}

/**
 * Accessible confirmation dialog for destructive actions.
 *
 * Keyboard behaviour:
 *  - Escape → cancels (calls onCancel)
 *  - Enter  → confirms, unless the high-risk typing gate is still locked or
 *             focus is inside a textarea (multi-line input)
 *  - Tab    → cycles focus within the dialog (focus trap)
 *
 * Focus behaviour (via useFocusTrap):
 *  - On open, focus moves to the first focusable element — the type-to-confirm
 *    input for high-risk dialogs, the Cancel button otherwise (safe default)
 *  - On close, focus returns to the element that had focus when it opened
 *
 * Rendering: portals to document.body so nested overlays (e.g. an open agent
 * detail modal) never clip it.
 */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  isOpen,
  title,
  description,
  consequence,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  risk = 'medium',
  confirmString = 'CONFIRM',
  children,
  confirmDisabled = false,
  confirmBusy = false,
  onConfirm,
  onCancel,
}) => {
  const visible = isOpen ?? open ?? false;
  const [typedValue, setTypedValue] = useState('');
  const dialogRef = useFocusTrap<HTMLDivElement>(visible);

  const isHighRisk = risk === 'high';
  const typedGateSatisfied = !isHighRisk || typedValue === confirmString;
  const confirmBlocked =
    confirmBusy || confirmDisabled || !typedGateSatisfied;

  const titleId = useId();
  const descId = useId();

  // Reset the typed confirmation whenever the dialog opens/closes.
  useEffect(() => {
    if (!visible) setTypedValue('');
  }, [visible]);

  // Escape → cancel; Enter → confirm (gated, see component docs).
  useEffect(() => {
    if (!visible) return;

    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
        return;
      }
      if (e.key !== 'Enter') return;

      const target = e.target as HTMLElement | null;
      if (target?.tagName === 'TEXTAREA') return;

      if (!confirmBlocked) {
        e.preventDefault();
        onConfirm();
      }
    };

    document.addEventListener('keydown', handler, true);
    return () => document.removeEventListener('keydown', handler, true);
  }, [visible, confirmBlocked, onConfirm, onCancel]);

  if (!visible) return null;

  return createPortal(
    <div
      className={styles.backdrop}
      data-testid="confirm-dialog-backdrop"
      onClick={onCancel}
      role="presentation"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className={`${styles.dialog} ${styles[risk]}`}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        data-testid="confirm-dialog"
      >
        <div className={styles.header}>
          <span className={styles.iconWrap} aria-hidden="true">
            <AlertTriangle size={20} />
          </span>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
        </div>

        <p id={descId} className={styles.description}>
          {description}
        </p>

        {consequence && (
          <p className={styles.consequence} role="note">
            {consequence}
          </p>
        )}

        {children && <div className={styles.customContent}>{children}</div>}

        {isHighRisk && (
          <div className={styles.typeConfirm}>
            <label htmlFor="confirm-dialog-typed-input" className={styles.typeLabel}>
              Type <strong>{confirmString}</strong> to continue
            </label>
            <input
              id="confirm-dialog-typed-input"
              type="text"
              value={typedValue}
              onChange={(e) => setTypedValue(e.target.value)}
              className={styles.typeInput}
              placeholder={confirmString}
              autoComplete="off"
              spellCheck={false}
              data-testid="confirm-dialog-input"
            />
          </div>
        )}

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={onCancel}
            disabled={confirmBusy}
            data-testid="confirm-dialog-cancel"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`${styles.confirmBtn} ${styles[`confirm${risk.charAt(0).toUpperCase() + risk.slice(1)}`]}`}
            onClick={onConfirm}
            disabled={confirmBlocked}
            aria-disabled={confirmBlocked}
            data-testid="confirm-dialog-confirm"
          >
            {confirmBusy ? `${confirmLabel}…` : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default ConfirmDialog;
