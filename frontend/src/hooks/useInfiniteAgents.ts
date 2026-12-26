import { useState, useEffect, useRef, useCallback, useMemo, type RefCallback } from 'react';
import { fetchAgentsPage, type FetchAgentsFilters } from '../services/agentsService';
import type { AgentRecord } from '../types/api';
import { normalizeAgent } from '@utils/agentRegistry';

const PAGE_SIZE = 20;

export interface UseInfiniteAgentsResult {
  agents: AgentRecord[];
  isLoading: boolean;
  isError: boolean;
  hasMore: boolean;
  sentinelRef: RefCallback<HTMLElement>;
  retry: () => void;
  refresh: () => void;
}

export function useInfiniteAgents(filters?: FetchAgentsFilters): UseInfiniteAgentsResult {
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isError, setIsError] = useState(false);

  const observerRef = useRef<IntersectionObserver | null>(null);
  const isFetchingRef = useRef(false);
  const mountedRef = useRef(true);
  const currentPageRef = useRef(1);
  const hasMoreRef = useRef(true);
  const requestIdRef = useRef(0);

  const capabilitiesKey = filters?.capabilities?.join(',') ?? '';
  const statusKey = filters?.status ?? 'all';
  const searchQueryKey = filters?.searchQuery?.trim() ?? '';

  const stableFilters = useMemo<FetchAgentsFilters | undefined>(() => {
    if (!capabilitiesKey && statusKey === 'all' && !searchQueryKey) {
      return undefined;
    }
    return {
      capabilities: capabilitiesKey ? capabilitiesKey.split(',') : undefined,
      status: statusKey !== 'all' ? statusKey : undefined,
      searchQuery: searchQueryKey || undefined,
    };
  }, [capabilitiesKey, statusKey, searchQueryKey]);

  const fetchPage = useCallback(
    async (pageNum: number, replaceExisting = false, silent = false) => {
      if (!replaceExisting && (isFetchingRef.current || !hasMoreRef.current)) return;

      const requestId = ++requestIdRef.current;
      isFetchingRef.current = true;
      if (!silent) {
        setIsLoading(true);
      }
      setIsError(false);

      try {
        const result = await fetchAgentsPage(pageNum, PAGE_SIZE, stableFilters);
        if (!mountedRef.current || requestId !== requestIdRef.current) return;

        const normalized = result.agents.map(normalizeAgent);
        setAgents((prev) => {
          if (replaceExisting) {
            const seen = new Set<string>();
            return normalized.filter((a) => {
              if (seen.has(a.id)) return false;
              seen.add(a.id);
              return true;
            });
          }
          const existingIds = new Set(prev.map((a) => a.id));
          const deduped = normalized.filter((a) => !existingIds.has(a.id));
          return [...prev, ...deduped];
        });
        setHasMore(result.hasMore);
        hasMoreRef.current = result.hasMore;
        currentPageRef.current = pageNum + 1;
      } catch {
        if (!mountedRef.current || requestId !== requestIdRef.current) return;
        setIsError(true);
      } finally {
        if (mountedRef.current && requestId === requestIdRef.current) {
          if (!silent) {
            setIsLoading(false);
          }
          isFetchingRef.current = false;
        }
      }
    },
    [stableFilters]
  );

  // Initial load and filter-driven refetch without resetting window scroll position.
  useEffect(() => {
    mountedRef.current = true;
    currentPageRef.current = 1;
    hasMoreRef.current = true;
    setHasMore(true);
    fetchPage(1, true);
    return () => {
      mountedRef.current = false;
      observerRef.current?.disconnect();
    };
  }, [fetchPage]);

  // Sentinel ref callback — attaches/detaches IntersectionObserver
  const sentinelRef = useCallback<RefCallback<HTMLElement>>(
    (node) => {
      observerRef.current?.disconnect();
      if (!node) return;

      observerRef.current = new IntersectionObserver(
        (entries) => {
          if (entries[0]?.isIntersecting && hasMoreRef.current && !isFetchingRef.current) {
            fetchPage(currentPageRef.current, false);
          }
        },
        { threshold: 0.1 }
      );
      observerRef.current.observe(node);
    },
    [fetchPage]
  );

  const retry = useCallback(() => {
    const isInitialRetry = currentPageRef.current === 1;
    fetchPage(currentPageRef.current, isInitialRetry);
  }, [fetchPage]);

  const refresh = useCallback(() => {
    currentPageRef.current = 1;
    hasMoreRef.current = true;
    fetchPage(1, true, true);
  }, [fetchPage]);

  return { agents, isLoading, isError, hasMore, sentinelRef, retry, refresh };
}
