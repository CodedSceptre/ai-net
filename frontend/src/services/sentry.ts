/**
 * Sentry integration for ai-net (issue #951).
 *
 * Uses @sentry/react when VITE_SENTRY_DSN is configured; falls back to a
 * no-op implementation so the app works without the package installed.
 *
 * To enable real Sentry reporting:
 *   1. Add @sentry/react to frontend/package.json dependencies
 *   2. Set VITE_SENTRY_DSN in your .env file (see .env.example)
 *   3. Optionally set VITE_SENTRY_TRACES_SAMPLE_RATE (default: 0.1)
 *
 * Error boundaries, window.onerror and unhandled promise rejections are all
 * funnelled through captureException() here.
 */

export interface SentryContext {
  componentStack?: string;
  label?: string;
  extra?: Record<string, unknown>;
}

/** Thin subset of the Sentry API surface used by ai-net. */
export interface SentryAdapter {
  captureException(error: unknown, context?: SentryContext): string;
  lastEventId(): string | undefined;
}

/** No-op adapter used when Sentry is not configured. */
class NoOpSentry implements SentryAdapter {
  captureException(error: unknown, context?: SentryContext): string {
    if (import.meta.env.DEV) {
      console.error('[Sentry no-op] captureException:', error, context);
    }
    return `local-${Date.now().toString(36)}`;
  }

  lastEventId(): string | undefined {
    return undefined;
  }
}

/** Real Sentry adapter — only instantiated when @sentry/react is resolvable. */
class RealSentry implements SentryAdapter {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly sdk: any;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  constructor(sdk: any) {
    this.sdk = sdk;
  }

  captureException(error: unknown, context?: SentryContext): string {
    this.sdk.captureException(error, {
      extra: {
        ...(context?.extra ?? {}),
        ...(context?.label ? { boundaryLabel: context.label } : {}),
        ...(context?.componentStack ? { componentStack: context.componentStack } : {}),
      },
    });
    return this.sdk.lastEventId() ?? `sentry-${Date.now().toString(36)}`;
  }

  lastEventId(): string | undefined {
    return this.sdk.lastEventId();
  }
}

let _adapter: SentryAdapter | null = null;
let _globalHandlersInstalled = false;

/**
 * Initialise the Sentry adapter at app startup.
 *
 * Call once in main.tsx before the first render. Safe to call multiple times —
 * subsequent calls are no-ops.
 */
export async function initSentry(): Promise<void> {
  if (_adapter) return;

  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
  if (!dsn) {
    _adapter = new NoOpSentry();
    return;
  }

  try {
    // Non-literal specifier: keeps the bundler from resolving @sentry/react at
    // build time when the optional dependency is not installed.
    const moduleName = '@sentry/react';
    const Sentry = (await import(/* @vite-ignore */ moduleName)) as {
      init: (options: Record<string, unknown>) => void;
      captureException: (error: unknown, hint?: unknown) => void;
      lastEventId: () => string | undefined;
    };
    const tracesSampleRate = Number(
      (import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE as string | undefined) ?? '0.1',
    );

    Sentry.init({ dsn, tracesSampleRate });
    _adapter = new RealSentry(Sentry);
  } catch {
    // Package not installed — fall back gracefully.
    if (import.meta.env.DEV) {
      console.warn('[Sentry] @sentry/react not installed; using no-op adapter.');
    }
    _adapter = new NoOpSentry();
  }
}

/**
 * Forward window.onerror and unhandled promise rejections to Sentry.
 *
 * Called once from main.tsx right after initSentry(); installing twice is a
 * no-op so StrictMode double-invocations stay safe.
 */
export function installGlobalErrorHandlers(target: Window = window): void {
  if (_globalHandlersInstalled) return;
  _globalHandlersInstalled = true;

  target.addEventListener('error', (event: ErrorEvent) => {
    const error =
      event.error instanceof Error ? event.error : new Error(event.message || 'window.onerror');
    captureException(error, {
      label: 'window.onerror',
      extra: { filename: event.filename, lineno: event.lineno, colno: event.colno },
    });
  });

  target.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const error =
      reason instanceof Error ? reason : new Error(`Unhandled rejection: ${String(reason)}`);
    captureException(error, { label: 'unhandledrejection' });
  });
}

/** Returns the active Sentry adapter (always defined after initSentry()). */
export function getSentry(): SentryAdapter {
  if (!_adapter) {
    // Called before initSentry() — use no-op for safety.
    _adapter = new NoOpSentry();
  }
  return _adapter;
}

/**
 * Capture an exception and return the Sentry event ID (or a local fallback).
 * Safe to call before initSentry().
 */
export function captureException(error: unknown, context?: SentryContext): string {
  const normalized = error instanceof Error ? error : new Error(String(error));
  return getSentry().captureException(normalized, context);
}
