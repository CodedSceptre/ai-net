import React, { useEffect, useState } from 'react';
import { ConfirmDialog } from '../common/ConfirmDialog';

interface CancelTaskModalProps {
  isOpen: boolean;
  taskPrompt: string;
  onConfirm: (reason?: string) => void;
  onClose: () => void;
  isCancelling: boolean;
}

/**
 * Cancel-task confirmation built on the shared ConfirmDialog.
 *
 * All destructive-action invariants (focus trap, Escape to cancel, Enter to
 * confirm, destructive primary button) come from ConfirmDialog; this wrapper
 * only adds the task excerpt and the optional cancellation reason field.
 */
export const CancelTaskModal: React.FC<CancelTaskModalProps> = ({
  isOpen,
  taskPrompt,
  onConfirm,
  onClose,
  isCancelling,
}) => {
  const [reason, setReason] = useState('');

  // Reset reason whenever the modal closes.
  useEffect(() => {
    if (!isOpen) setReason('');
  }, [isOpen]);

  const excerpt =
    taskPrompt.length > 100 ? `${taskPrompt.slice(0, 100)}…` : taskPrompt;

  return (
    <ConfirmDialog
      isOpen={isOpen}
      title="Cancel Task"
      description="This action is irreversible. The task will be cancelled and any pending budget will be released."
      confirmLabel={isCancelling ? 'Cancelling' : 'Confirm Cancellation'}
      cancelLabel="Go Back"
      risk="medium"
      confirmBusy={isCancelling}
      onConfirm={() => onConfirm(reason.trim() || undefined)}
      onCancel={onClose}
    >
      {taskPrompt && (
        <div className="p-3 rounded-lg bg-[var(--surface-glass-subtle)] border border-[var(--border-strong)]">
          <p className="text-xs text-[var(--text-secondary)] uppercase font-bold mb-1">Task</p>
          <p className="text-sm text-[var(--text-muted)] italic">"{excerpt}"</p>
        </div>
      )}

      <div>
        <label
          htmlFor="cancel-reason"
          className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
        >
          Reason (optional)
        </label>
        <textarea
          id="cancel-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={2}
          placeholder="Why are you cancelling this task?"
          className="w-full text-sm bg-[var(--surface-glass-subtle)] border border-[var(--border-strong)] rounded-lg px-3 py-2 text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-rose-500/50 resize-none"
        />
      </div>
    </ConfirmDialog>
  );
};

export default CancelTaskModal;
