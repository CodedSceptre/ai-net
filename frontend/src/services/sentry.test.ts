import { describe, it, expect } from 'vitest';
import {
  captureException,
  initSentry,
  installGlobalErrorHandlers,
} from './sentry';

describe('services/sentry', () => {
  it('initialises to the no-op adapter when no DSN is configured', async () => {
    await expect(initSentry()).resolves.toBeUndefined();
    // A second call is a no-op, matching StrictMode double-invocation.
    await expect(initSentry()).resolves.toBeUndefined();
  });

  it('captureException returns a usable event id for support handoff', () => {
    const id = captureException(new Error('boom'), { label: 'window.onerror' });
    expect(typeof id).toBe('string');
    expect(id.length).toBeGreaterThan(0);
  });

  it('installs global error handlers safely and idempotently', () => {
    expect(() => installGlobalErrorHandlers()).not.toThrow();
    expect(() => installGlobalErrorHandlers()).not.toThrow();

    // Handlers must not throw when forwarding real browser events.
    window.dispatchEvent(new ErrorEvent('error', { message: 'render exploded' }));
    window.dispatchEvent(
      new PromiseRejectionEvent('unhandledrejection', {
        promise: Promise.reject(new Error('rejected')),
        reason: new Error('rejected'),
      }),
    );
  });
});
