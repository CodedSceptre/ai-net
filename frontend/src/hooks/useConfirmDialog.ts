import { useCallback, useState, createElement, type ReactNode } from 'react';
import { ConfirmDialog, type RiskLevel } from '../components/common/ConfirmDialog';

export type { RiskLevel } from '../components/common/ConfirmDialog';

export interface ConfirmOptions {
  title: string;
  description: string;
  /** Explicit consequence statement rendered in the dialog's warning box. */
  consequence?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  risk?: RiskLevel;
  /** For high-risk dialogs: the exact string the user must type. Defaults to "CONFIRM". */
  confirmString?: string;
  /** Extra content rendered inside the dialog (e.g. a reason textarea). */
  children?: ReactNode;
}

interface DialogState extends ConfirmOptions {
  isOpen: boolean;
  resolve: ((confirmed: boolean) => void) | null;
}

const CLOSED_STATE: DialogState = {
  isOpen: false,
  title: '',
  description: '',
  resolve: null,
};

/**
 * Imperative confirmation dialog hook for destructive actions.
 *
 * Usage:
 *   const { confirm, ConfirmDialogHost } = useConfirmDialog();
 *
 *   // Mount once somewhere in your component tree:
 *   return <> ... <ConfirmDialogHost /> </>;
 *
 *   // Trigger imperatively:
 *   const confirmed = await confirm({ title: 'Deregister agent?', risk: 'high', ... });
 *   if (confirmed) { ... }
 */
export function useConfirmDialog() {
  const [state, setState] = useState<DialogState>(CLOSED_STATE);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      setState({ ...options, isOpen: true, resolve });
    });
  }, []);

  const handleConfirm = useCallback(() => {
    setState((prev) => {
      prev.resolve?.(true);
      return { ...prev, isOpen: false, resolve: null };
    });
  }, []);

  const handleCancel = useCallback(() => {
    setState((prev) => {
      prev.resolve?.(false);
      return { ...prev, isOpen: false, resolve: null };
    });
  }, []);

  /**
   * Render this component once inside your JSX tree. It portals the dialog to
   * document.body, so placing it anywhere (page root, modal, panel) is fine.
   */
  const ConfirmDialogHost = useCallback(
    () =>
      createElement(ConfirmDialog, {
        isOpen: state.isOpen,
        title: state.title,
        description: state.description,
        consequence: state.consequence,
        confirmLabel: state.confirmLabel,
        cancelLabel: state.cancelLabel,
        risk: state.risk,
        confirmString: state.confirmString,
        children: state.children,
        onConfirm: handleConfirm,
        onCancel: handleCancel,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      state.isOpen,
      state.title,
      state.description,
      state.consequence,
      state.confirmLabel,
      state.cancelLabel,
      state.risk,
      state.confirmString,
      state.children,
      handleConfirm,
      handleCancel,
    ],
  );

  return { confirm, ConfirmDialogHost, isConfirmOpen };
}
