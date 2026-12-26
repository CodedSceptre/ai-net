import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useNetworkStats, NETWORK_STATS_POLL_INTERVAL_MS } from './useNetworkStats';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));

vi.mock('../services/api', () => ({
  apiClient: {
    get: apiGet,
  },
}));

const sampleStats = {
  totalAgents: 14,
  activeAgents: 12,
  totalTasks: 240,
  tasksInFlight: 5,
  totalXLMTransacted: 820.5,
  totalXlmSettled24h: 185.25,
  avgTaskCompletionTimeSec: 12.4,
  uptimePercent: 99.95,
};

describe('useNetworkStats', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    apiGet.mockReset();
    apiGet.mockResolvedValue(sampleStats);
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('polls GET /api/stats/network immediately and every 10 seconds', async () => {
    const { result } = renderHook(() => useNetworkStats());

    await act(async () => {
      await Promise.resolve();
    });

    expect(apiGet).toHaveBeenCalledTimes(1);
    expect(apiGet).toHaveBeenCalledWith('/api/stats/network', undefined, true);
    expect(result.current.data?.activeAgents).toBe(12);
    expect(result.current.loading).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(NETWORK_STATS_POLL_INTERVAL_MS);
    });

    expect(apiGet).toHaveBeenCalledTimes(2);
  });

  it('auto-pauses polling when the tab is hidden and resumes when visible again', async () => {
    const { result } = renderHook(() => useNetworkStats());

    await act(async () => {
      await Promise.resolve();
    });
    expect(apiGet).toHaveBeenCalledTimes(1);

    // Hide the tab
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(result.current.isPaused).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(NETWORK_STATS_POLL_INTERVAL_MS * 3);
    });

    // No extra requests while tab is hidden
    expect(apiGet).toHaveBeenCalledTimes(1);

    // Tab becomes visible again
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
    });

    expect(result.current.isPaused).toBe(false);
    expect(apiGet).toHaveBeenCalledTimes(2);
  });
});
