import { cloneElement, useEffect, useRef, type ReactElement, type Ref } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';

interface Props {
  children: ReactElement<{ tabIndex?: number }>;
  /** Called when Escape is pressed while the trap is active. */
  onEscape?: () => void;
  /** Suspends the trap while a nested dialog (e.g. ConfirmDialog) holds focus. */
  paused?: boolean;
}

/**
 * Focus trap wrapper for modal overlays.
 *
 * Behaviour:
 *  - Focuses the first tabbable child on mount and restores focus to the
 *    element that had focus before the modal opened on unmount.
 *  - Tab cycles within the trapped container (only while focus is inside it,
 *    so nested dialogs keep their own cycling).
 *  - Escape invokes `onEscape` without deactivating the trap.
 *  - `paused` suspends trapping while a nested dialog (ConfirmDialog) owns
 *    focus, preventing two traps from fighting over the same keystrokes.
 */
export default function ModalFocusTrap({ children, onEscape, paused = false }: Props) {
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;

  // The trap stays mounted for the overlay's whole lifetime so focus is
  // restored to its trigger on unmount; `paused` only suspends this wrapper's
  // key handling while a nested ConfirmDialog owns focus and trapping.
  const containerRef = useFocusTrap<HTMLElement>(true);

  useEffect(() => {
    if (paused) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        escapeRef.current?.();
        return;
      }
      if (e.key !== 'Tab') return;

      const container = containerRef.current;
      if (!container || !container.contains(document.activeElement)) return;

      const focusable = Array.from(
        container.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [paused, containerRef]);

  const childRef = (children as ReactElement & { ref?: Ref<HTMLElement> }).ref;

  return cloneElement(children as ReactElement<{ ref?: Ref<HTMLElement>; tabIndex?: number }>, {
    tabIndex: -1,
    ref: (node) => {
      containerRef.current = node as HTMLElement | null;
      if (typeof childRef === 'function') childRef(node);
      else if (childRef) (childRef as { current: HTMLElement | null }).current = node;
    },
  });
}
