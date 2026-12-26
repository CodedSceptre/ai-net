import { renderHook, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import {
  useKeyboardShortcuts,
  getRegisteredShortcuts,
  type ShortcutsMap,
} from './useKeyboardShortcuts';

describe('useKeyboardShortcuts', () => {
  it('registers shortcuts in the global registry and removes them on unmount', () => {
    const action = vi.fn();
    const shortcuts: ShortcutsMap = {
      newTask: {
        key: 't',
        context: 'Tasks',
        description: 'Create New Task',
        action,
      },
    };

    const { unmount } = renderHook(() => useKeyboardShortcuts(shortcuts));

    expect(
      getRegisteredShortcuts().some(
        (s) => s.description === 'Create New Task' && s.context === 'Tasks',
      ),
    ).toBe(true);

    fireEvent.keyDown(document, { key: 't' });
    expect(action).toHaveBeenCalledTimes(1);

    unmount();
    expect(
      getRegisteredShortcuts().some((s) => s.description === 'Create New Task'),
    ).toBe(false);
  });

  it('triggers ? shortcut even when shiftKey is pressed and ignores input fields', () => {
    const toggleHelp = vi.fn();
    const shortcuts: ShortcutsMap = {
      help: {
        key: '?',
        context: 'Navigation',
        description: 'Toggle shortcuts modal',
        action: toggleHelp,
      },
    };

    const { unmount } = renderHook(() => useKeyboardShortcuts(shortcuts));

    fireEvent.keyDown(document, { key: '?', shiftKey: true });
    expect(toggleHelp).toHaveBeenCalledTimes(1);

    const input = document.createElement('input');
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: '?', shiftKey: true });
    expect(toggleHelp).toHaveBeenCalledTimes(1);

    document.body.removeChild(input);
    unmount();
  });
});
