import { useMemo, useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import {
  useKeyboardShortcuts,
  type ShortcutsMap,
} from '../../hooks/useKeyboardShortcuts';
import { KeyboardShortcutsModal } from './KeyboardShortcutsModal';

function ShortcutHarness() {
  const [open, setOpen] = useState(false);

  const shortcuts = useMemo<ShortcutsMap>(
    () => ({
      help: {
        key: '?',
        context: 'Navigation',
        description: 'Open keyboard shortcuts',
        action: () => setOpen((prev) => !prev),
      },
      newTask: {
        key: 't',
        context: 'Tasks',
        description: 'New task',
        action: () => {},
      },
      agents: {
        key: 'a',
        context: 'Agents',
        description: 'Browse agents',
        action: () => {},
      },
      wallet: {
        key: 'w',
        context: 'Wallet',
        description: 'Open wallet',
        action: () => {},
      },
    }),
    [],
  );

  useKeyboardShortcuts(shortcuts);

  return (
    <div>
      <button type="button">Trigger focus anchor</button>
      <KeyboardShortcutsModal isOpen={open} onClose={() => setOpen(false)} />
    </div>
  );
}

describe('KeyboardShortcutsModal', () => {
  it('opens on pressing ?, groups shortcuts by context, and closes on Escape', () => {
    render(<ShortcutHarness />);

    expect(
      screen.queryByTestId('keyboard-shortcuts-modal'),
    ).not.toBeInTheDocument();

    // Open with '?'
    fireEvent.keyDown(document, { key: '?', shiftKey: true });

    const modal = screen.getByTestId('keyboard-shortcuts-modal');
    expect(modal).toBeInTheDocument();
    expect(modal).toHaveAttribute('role', 'dialog');
    expect(modal).toHaveAttribute('aria-modal', 'true');

    // All four context groups render registered shortcuts
    expect(screen.getByTestId('shortcut-group-navigation')).toHaveTextContent(
      'Open keyboard shortcuts',
    );
    expect(screen.getByTestId('shortcut-group-tasks')).toHaveTextContent(
      'New task',
    );
    expect(screen.getByTestId('shortcut-group-agents')).toHaveTextContent(
      'Browse agents',
    );
    expect(screen.getByTestId('shortcut-group-wallet')).toHaveTextContent(
      'Open wallet',
    );

    // Close with Escape
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(
      screen.queryByTestId('keyboard-shortcuts-modal'),
    ).not.toBeInTheDocument();
  });
});
