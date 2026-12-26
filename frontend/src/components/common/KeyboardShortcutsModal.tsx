import React, { useEffect, useMemo, useRef } from 'react';
import { Keyboard, X } from 'lucide-react';
import ModalFocusTrap from './ModalFocusTrap';
import {
  SHORTCUT_CONTEXTS,
  formatShortcutKeys,
  useRegisteredShortcuts,
  type RegisteredShortcut,
  type ShortcutContext,
} from '../../hooks/useKeyboardShortcuts';
import styles from './KeyboardShortcutsModal.module.css';

export interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const registeredShortcuts = useRegisteredShortcuts();
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const groupedShortcuts = useMemo(() => {
    const groups: Record<ShortcutContext, RegisteredShortcut[]> = {
      Navigation: [],
      Tasks: [],
      Agents: [],
      Wallet: [],
    };
    for (const shortcut of registeredShortcuts) {
      groups[shortcut.context].push(shortcut);
    }
    return groups;
  }, [registeredShortcuts]);

  if (!isOpen) return null;

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      data-testid="keyboard-shortcuts-backdrop"
    >
      <ModalFocusTrap>
        <div
          className={styles.dialog}
          role="dialog"
          aria-modal="true"
          aria-labelledby="keyboard-shortcuts-title"
          data-testid="keyboard-shortcuts-modal"
        >
          <div className={styles.header}>
            <div className={styles.titleRow}>
              <Keyboard size={18} aria-hidden="true" />
              <h2 id="keyboard-shortcuts-title" className={styles.title}>
                Keyboard Shortcuts
              </h2>
            </div>
            <button
              ref={closeButtonRef}
              type="button"
              className={styles.closeBtn}
              onClick={onClose}
              aria-label="Close keyboard shortcuts modal"
              data-testid="keyboard-shortcuts-close"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div className={styles.body}>
            {SHORTCUT_CONTEXTS.map((context) => {
              const items = groupedShortcuts[context];
              if (items.length === 0) return null;

              return (
                <section
                  key={context}
                  className={styles.group}
                  aria-label={`${context} shortcuts`}
                  data-testid={`shortcut-group-${context.toLowerCase()}`}
                >
                  <h3 className={styles.groupTitle}>{context}</h3>
                  <ul className={styles.list}>
                    {items.map((shortcut) => {
                      const keys = formatShortcutKeys(shortcut);
                      return (
                        <li key={shortcut.id} className={styles.item}>
                          <span className={styles.description}>
                            {shortcut.description}
                          </span>
                          <span className={styles.keys}>
                            {keys.map((keyLabel) => (
                              <kbd key={keyLabel} className={styles.kbd}>
                                {keyLabel}
                              </kbd>
                            ))}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>

          <div className={styles.footer}>
            <span>
              Press <kbd className={styles.kbd}>?</kbd> to toggle or{' '}
              <kbd className={styles.kbd}>Esc</kbd> to close
            </span>
          </div>
        </div>
      </ModalFocusTrap>
    </div>
  );
};

export default KeyboardShortcutsModal;
