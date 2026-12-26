/**
 * ConfirmDialog
 *
 * Accessible confirmation dialog for destructive actions.
 *
 * Supports two prop APIs that existing call sites rely on:
 *  - `open` + `consequence` (page-level dialogs, see AgentDetailModal)
 *  - `isOpen` + `risk` / `confirmString` (imperative hook, see useConfirmDialog)
 *
 * Keyboard behaviour:
 *  - Escape   → dismisses (calls onCancel)
 *  - Enter    → confirms, except for high-risk dialogs where the user must
 *               type the confirmation string first (safe default)
 *  - Tab      → cycles focus within dialog (focus trap)
 *
 * Focus behaviour:
 *  - On open, focus moves into the dialog (Cancel receives initial focus)
 *  - On close, focus returns to the element that opened the dialog
 */

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle } from 'lucide-react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import styles from './ConfirmDialog.module.css';

export type RiskLevel = 'low' | 'medium' | 'high';

export interface ConfirmDialogProps {
  /** Whether the dialog is visible (page-level API). */
  open?: boolean;
  /** Whether the dialog is visible (imperative-hook API). */
  isOpen?: boolean;
  /** Short title displayed in the dialog heading. */
  title: string;
  /** Main explanation of what the action does. */
  description: string;
  /** Explicit consequence statement (shown in the warning box). */
  consequence?: string;
  /** Label for the dismiss button (default: 'Cancel'). */
  cancelLabel?: string;
  /** Label for the confirm button (default: 'Confirm'). */
  confirmLabel?: string;
  /** Risk tier — 'high' requires typing the confirmation string. */
  risk?: RiskLevel;
  /** Required for high-risk dialogs: the exact string the user must type. */
  confirmString?: string;
  /** Called when the user explicitly confirms the action. */
  onConfirm: () => void;
  /** Called when the dialog is dismissed (Cancel or Escape). */
  onCancel: () => void;
}

const RISK_ICON: Record<RiskLevel, React.ReactNode> = {
  low: <AlertTriangle size={18} aria-hidden="true" />,
  medium: <AlertTriangle size={18} aria-hidden="true" />,
  high: <AlertTriangle size={18} aria-hidden="true" />,
};

const confirmButtonClass = (risk: RiskLevel): string =>
  risk === 'high'
    ? styles.confirmHigh
    : risk === 'medium'
      ? styles.confirmMedium
      : styles.confirmLow;

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  isOpen,
  title,
  description,
  consequence,
  cancelLabel = 'Cancel',
  confirmLabel = 'Confirm',
  risk = 'low',
  confirmString = 'CONFIRM',
  onConfirm,
  onCancel,
}) => {
  const visible = open ?? isOpen ?? false;
  const [typedValue, setTypedValue] = useState('');
  const dialogRef = useFocusTrap<HTMLDivElement>(visible);

  const isHighRisk = risk === 'high';
  const confirmDisabled = isHighRisk && typedValue !== confirmString;

  // Reset typed value whenever the dialog opens/closes.
  useEffect(() => {
    if (!visible) setTypedValue('');
  }, [visible]);

  // ESC → cancel; Enter → confirm (non-high-risk only).
  useEffect(() => {
    if (!visible) return;

    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      } else if (e.key === 'Enter' && !isHighRisk) {
        e.preventDefault();
        onConfirm();
      }
    };

    document.addEventListener('keydown', handler, true);
    return () => document.removeEventListener('keydown', handler, true);
  }, [visible, isHighRisk, onConfirm, onCancel]);

  if (!visible) return null;

  return createPortal(
    <div
      className={styles.backdrop}
      data-testid="confirm-dialog-backdrop"
      data-modal-backdrop="true"
      onClick={onCancel}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cd-title"
        aria-describedby="cd-desc"
        className={`${styles.dialog} ${styles[risk]}`}
        data-testid="confirm-dialog"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.header}>
          <span className={styles.riskIcon} aria-hidden="true">
            {RISK_ICON[risk]}
          </span>
          <h2 id="cd-title" className={styles.title}>
            {title}
          </h2>
        </div>

        <p id="cd-desc" className={styles.description}>
          {description}
        </p>

        {consequence && (
          <p className={styles.consequence} role="note">
            {consequence}
          </p>
        )}

        {isHighRisk && (
          <div className={styles.typeConfirm}>
            <label htmlFor="cd-confirm-input" className={styles.typeLabel}>
              Type <strong>{confirmString}</strong> to continue
            </label>
            <input
              id="cd-confirm-input"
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
            data-testid="confirm-dialog-cancel"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`${styles.confirmBtn} ${confirmButtonClass(risk)}`}
            onClick={onConfirm}
            data-confirm="true"
            disabled={confirmDisabled}
            aria-disabled={confirmDisabled}
            data-testid="confirm-dialog-confirm"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default ConfirmDialog;
