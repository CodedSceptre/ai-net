import { cloneElement, useEffect, useRef, type ReactElement, type Ref } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';

interface Props {
  children: ReactElement<{ tabIndex?: number }>;
  /** Called when Escape is pressed while the modal is open. */
  onEscape?: () => void;
}

/**
 * Focus-trap wrapper for modal dialogs.
 *
 * Keeps the trapped element mounted in place (no extra DOM nodes) so consumer
 * portals/backdrops keep working, traps Tab navigation inside the child and
 * forwards Escape to the caller. Implemented on top of hooks/useFocusTrap so no
 * extra focus-trap dependency is required.
 */
export default function ModalFocusTrap({ children, onEscape }: Props) {
  const childRef = (children as ReactElement & { ref?: Ref<HTMLElement> }).ref;
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;
  const containerRef = useFocusTrap<HTMLElement>(true);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        escapeRef.current?.();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  return cloneElement(
    children as ReactElement<{ ref?: Ref<HTMLElement>; tabIndex?: number }>,
    {
      tabIndex: -1,
      ref: (node: HTMLElement | null) => {
        containerRef.current = node;
        if (typeof childRef === 'function') childRef(node);
        else if (childRef) (childRef as { current: HTMLElement | null }).current = node;
      },
    },
  );
}
