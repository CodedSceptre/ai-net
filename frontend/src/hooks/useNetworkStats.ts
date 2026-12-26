// src/hooks/useNetworkStats.ts
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from '../services/api';
import type { TimePoint } from '../types/api';

export interface NetworkStats {
  totalAgents: number;
  activeAgents?: number;
  totalTasks: number;
  activeTasks?: number;
  tasksInFlight?: number;
  totalXLMTransacted: number;
  totalXlmSettled24h?: number;
  avgTaskCompletionTimeSec?: number;
  uptimePercent: number;
  tasksLast24h?: TimePoint[];
  xlmLast24h?: TimePoint[];
  tasksLast7d?: TimePoint[];
  xlmLast7d?: TimePoint[];
}

export interface UseNetworkStatsOptions {
  /** Poll interval in milliseconds. Default: 10,000 ms (10s). */
  pollIntervalMs?: number;
}

export interface UseNetworkStatsReturn {
  data: NetworkStats | null;
  loading: boolean;
  error: Error | null;
  isStale: boolean;
  isPaused: boolean;
  lastUpdated: Date | null;
  refetch: () => Promise<void>;
}

export const NETWORK_STATS_POLL_INTERVAL_MS = 10_000;
const STALE_THRESHOLD_MS = 30_000;

function isDocumentVisible(): boolean {
  if (typeof document === 'undefined') return true;
  return document.visibilityState !== 'hidden';
}

/**
 * Polls `GET /api/stats/network` every 10 seconds for live Stellar network metrics.
 * Automatically pauses polling when the browser tab is hidden and resumes on focus.
 */
export const useNetworkStats = (
  options: UseNetworkStatsOptions = {},
): UseNetworkStatsReturn => {
  const { pollIntervalMs = NETWORK_STATS_POLL_INTERVAL_MS } = options;

  const [data, setData] = useState<NetworkStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [isStale, setIsStale] = useState(false);
  const [isVisible, setIsVisible] = useState<boolean>(isDocumentVisible);

  const mountedRef = useRef(true);
  const hasLoadedRef = useRef(false);

  const fetchStats = useCallback(async () => {
    if (!mountedRef.current) return;
    if (!hasLoadedRef.current) {
      setLoading(true);
    }

    try {
      const response = await apiClient.get<NetworkStats>(
        '/api/stats/network',
        undefined,
        true,
      );
      if (!mountedRef.current) return;
      hasLoadedRef.current = true;
      setData(response);
      setError(null);
      setLastUpdated(new Date());
      setIsStale(false);
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      const errObj =
        err instanceof Error ? err : new Error('Failed to load network stats');
      setError(errObj);
      if (hasLoadedRef.current) {
        setIsStale(true);
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  // Track tab visibility to auto-pause polling when hidden
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const handleVisibilityChange = () => {
      setIsVisible(document.visibilityState !== 'hidden');
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Poll every `pollIntervalMs` while tab is visible; pause when tab is hidden
  useEffect(() => {
    mountedRef.current = true;
    if (!isVisible) return;

    void fetchStats();

    if (pollIntervalMs <= 0) return;
    const timer = window.setInterval(() => {
      void fetchStats();
    }, pollIntervalMs);

    return () => {
      window.clearInterval(timer);
    };
  }, [fetchStats, isVisible, pollIntervalMs]);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Mark stale if data ages past threshold without fresh response
  useEffect(() => {
    if (!lastUpdated) return;
    const delay = STALE_THRESHOLD_MS - (Date.now() - lastUpdated.getTime());
    if (delay <= 0) {
      setIsStale(true);
      return;
    }
    const staleTimer = window.setTimeout(() => setIsStale(true), delay);
    return () => window.clearTimeout(staleTimer);
  }, [lastUpdated]);

  const refetch = useCallback(async () => {
    await fetchStats();
  }, [fetchStats]);

  return {
    data,
    loading,
    error: data ? null : error,
    isStale: Boolean(data && (isStale || error)),
    isPaused: !isVisible,
    lastUpdated,
    refetch,
  };
};
