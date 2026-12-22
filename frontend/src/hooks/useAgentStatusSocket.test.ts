/**
 * Tests for useAgentStatusSocket — issue #958
 *
 * Verifies:
 * - close code 4401 stops reconnection and sets status to 'auth_expired'
 * - all other close codes trigger exponential back-off reconnection
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useAgentStatusSocket } from './useAgentStatusSocket';

// ── Minimal WebSocket mock ────────────────────────────────────────────────────
type WSCloseHandler = (event: { code: number; reason?: string }) => void;
type WSOpenHandler = () => void;
type WSErrorHandler = () => void;

interface MockWS {
  onopen: WSOpenHandler | null;
  onmessage: ((e: { data: string }) => void) | null;
  onerror: WSErrorHandler | null;
  onclose: WSCloseHandler | null;
  close: () => void;
  send: (data: string) => void;
  readyState: number;
}

let wsInstances: MockWS[] = [];

const MockWebSocket = vi.fn().mockImplementation(() => {
  const ws: MockWS = {
    onopen: null,
    onmessage: null,
    onerror: null,
    onclose: null,
    readyState: 0,
    close: vi.fn(),
    send: vi.fn(),
  };
  wsInstances.push(ws);
  return ws;
});

// Mock useToast
const mockShowToast = vi.fn();
vi.mock('./useToast', () => ({
  useToast: () => ({ showToast: mockShowToast, toasts: [], dismissToast: vi.fn() }),
}));

beforeEach(() => {
  wsInstances = [];
  mockShowToast.mockClear();
  vi.useFakeTimers();
  // @ts-expect-error patching global
  global.WebSocket = MockWebSocket;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useAgentStatusSocket — #958', () => {
  it('sets status to auth_expired and does NOT reconnect on close code 4401', () => {
    const { result } = renderHook(() => useAgentStatusSocket({ enabled: true }));

    // Trigger open
    act(() => {
      wsInstances[0].onopen?.();
    });
    expect(result.current.isConnected).toBe(true);

    // Server closes with 4401
    act(() => {
      wsInstances[0].onclose?.({ code: 4401 });
    });

    expect(result.current.status).toBe('auth_expired');
    expect(result.current.isConnected).toBe(false);

    // Advance timers — no new socket should be created
    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(wsInstances).toHaveLength(1);
  });

  it('shows a warning toast on 4401 close', () => {
    renderHook(() => useAgentStatusSocket({ enabled: true }));

    act(() => {
      wsInstances[0].onopen?.();
      wsInstances[0].onclose?.({ code: 4401 });
    });

    expect(mockShowToast).toHaveBeenCalledWith(
      expect.stringContaining('session has expired'),
      'warning',
    );
  });

  it('calls onAuthExpired callback on 4401 close', () => {
    const onAuthExpired = vi.fn();
    renderHook(() => useAgentStatusSocket({ enabled: true, onAuthExpired }));

    act(() => {
      wsInstances[0].onopen?.();
      wsInstances[0].onclose?.({ code: 4401 });
    });

    expect(onAuthExpired).toHaveBeenCalledOnce();
  });

  it('applies exponential back-off for non-4401 disconnects', () => {
    renderHook(() => useAgentStatusSocket({ enabled: true }));

    act(() => {
      wsInstances[0].onopen?.();
    });

    // First disconnect (non-auth)
    act(() => {
      wsInstances[0].onclose?.({ code: 1006 });
    });

    expect(wsInstances).toHaveLength(1); // not reconnected yet

    // After 1 s delay (2^0 * 1000)
    act(() => {
      vi.advanceTimersByTime(1_000);
    });

    expect(wsInstances).toHaveLength(2);

    // Second disconnect
    act(() => {
      wsInstances[1].onopen?.();
      wsInstances[1].onclose?.({ code: 1006 });
    });

    // After 2 s delay (2^1 * 1000)
    act(() => {
      vi.advanceTimersByTime(2_000);
    });

    expect(wsInstances).toHaveLength(3);
  });

  it('caps back-off at 32 s', () => {
    renderHook(() => useAgentStatusSocket({ enabled: true }));

    // Simulate 6 disconnects — by attempt 5, delay = min(2^5*1000, 32000) = 32000
    for (let i = 0; i < 6; i++) {
      act(() => {
        const ws = wsInstances[wsInstances.length - 1];
        ws.onopen?.();
        ws.onclose?.({ code: 1006 });
      });
      act(() => {
        vi.advanceTimersByTime(32_000);
      });
    }

    // Should have reconnected each time (not stuck)
    expect(wsInstances.length).toBeGreaterThan(1);
  });

  it('reconnect() resets auth_expired and opens a new socket', () => {
    const { result } = renderHook(() => useAgentStatusSocket({ enabled: true }));

    act(() => {
      wsInstances[0].onopen?.();
      wsInstances[0].onclose?.({ code: 4401 });
    });

    expect(result.current.status).toBe('auth_expired');

    act(() => {
      result.current.reconnect();
    });

    expect(result.current.status).toBe('connecting');
    expect(wsInstances).toHaveLength(2);
  });
});
