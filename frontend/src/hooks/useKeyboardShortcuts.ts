import { useEffect, useId, useSyncExternalStore } from 'react';

export type ShortcutContext = 'Navigation' | 'Tasks' | 'Agents' | 'Wallet';

export const SHORTCUT_CONTEXTS: ShortcutContext[] = [
  'Navigation',
  'Tasks',
  'Agents',
  'Wallet',
];

export interface ShortcutConfig {
  key: string;
  meta?: boolean;
  ctrl?: boolean;
  shift?: boolean;
  description: string;
  context?: ShortcutContext;
  displayKey?: string;
  action: () => void;
}

export interface RegisteredShortcut extends ShortcutConfig {
  id: string;
  context: ShortcutContext;
}

export type ShortcutsMap = Record<string, ShortcutConfig>;

// ── Reactive global shortcut registry ─────────────────────────────────────────
// Any mounted component calling useKeyboardShortcuts registers its shortcuts
// here so the cheat-sheet modal always reflects the live active shortcuts.

const registrySources = new Map<string, ShortcutsMap>();
const listeners = new Set<() => void>();
let snapshotCache: RegisteredShortcut[] = [];

function rebuildSnapshot(): void {
  const next: RegisteredShortcut[] = [];
  for (const [sourceId, map] of registrySources.entries()) {
    for (const [keyId, config] of Object.entries(map)) {
      next.push({
        ...config,
        id: `${sourceId}:${keyId}`,
        context: config.context ?? 'Navigation',
      });
    }
  }
  snapshotCache = next;
}

function notifyListeners(): void {
  rebuildSnapshot();
  listeners.forEach((listener) => listener());
}

export function getRegisteredShortcuts(): RegisteredShortcut[] {
  return snapshotCache;
}

export function subscribeShortcuts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useRegisteredShortcuts(): RegisteredShortcut[] {
  return useSyncExternalStore(
    subscribeShortcuts,
    getRegisteredShortcuts,
    getRegisteredShortcuts,
  );
}

export function formatShortcutKeys(config: ShortcutConfig): string[] {
  const keys: string[] = [];
  if (config.ctrl) keys.push('Ctrl');
  if (config.meta) keys.push('⌘');
  if (config.shift) keys.push('Shift');
  const label =
    config.displayKey ??
    (config.key.length === 1 ? config.key.toUpperCase() : config.key);
  keys.push(label);
  return keys;
}

/**
 * Registers global keydown shortcuts into the shared shortcut registry and
 * removes them on unmount.
 *
 * Shortcuts are skipped when focus is inside an input, textarea, select, or
 * contenteditable element so normal typing is never intercepted.
 */
export function useKeyboardShortcuts(
  shortcuts: ShortcutsMap,
  enabled: boolean = true,
): void {
  const sourceId = useId();

  // Keep the shared registry synchronized for the cheat-sheet modal.
  useEffect(() => {
    if (!enabled) {
      registrySources.delete(sourceId);
      notifyListeners();
      return;
    }

    registrySources.set(sourceId, shortcuts);
    notifyListeners();

    return () => {
      registrySources.delete(sourceId);
      notifyListeners();
    };
  }, [sourceId, shortcuts, enabled]);

  // Attach global keydown listener.
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
      ) {
        return;
      }

      for (const config of Object.values(shortcuts)) {
        const keyMatches = e.key.toLowerCase() === config.key.toLowerCase();
        const metaMatches = config.meta ? e.metaKey : !e.metaKey;
        const ctrlMatches = config.ctrl ? e.ctrlKey : !e.ctrlKey;
        // On standard keyboards '?' requires Shift+/; allow shiftKey when matching '?'
        const shiftMatches =
          config.shift !== undefined
            ? config.shift
              ? e.shiftKey
              : !e.shiftKey
            : config.key === '?'
              ? true
              : !e.shiftKey;

        if (keyMatches && metaMatches && ctrlMatches && shiftMatches) {
          e.preventDefault();
          config.action();
          return;
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [shortcuts, enabled]);
}
