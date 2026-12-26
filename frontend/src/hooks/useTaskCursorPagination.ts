/**
 * useTaskCursorPagination
 *
 * Wraps cursor-based pagination for the task-history page and syncs the
 * active cursor to the URL param `after` for shareable pages.
 *
 * Maintains a cursor stack so the Previous button navigates back.
 */
import { useState, useCallback, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiClient } from '../services/api';
import type { CursorPageEnvelope } from '../types/api';
import type { PageSize } from '../components/common/PaginationControls';

export interface UseTaskCursorPaginationResult<T> {
  items: T[];
  loading: boolean;
  /** True while loading the first page (items is still empty). */
  initialLoading: boolean;
  error: string | null;
  hasNextPage: boolean;
  hasPrevPage: boolean;
  pageSize: PageSize;
  onNext: () => void;
  onPrev: () => void;
  onPageSizeChange: (size: PageSize) => void;
}

export function useTaskCursorPagination<T>(
  endpoint: string,
  extraParams: Record<string, string> = {},
): UseTaskCursorPaginationResult<T> {
  const [searchParams, setSearchParams] = useSearchParams();

  const [pageSize, setPageSize] = useState<PageSize>(25);
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [hasPrevPage, setHasPrevPage] = useState(false);

  // cursorStack[0] = null (first page), cursorStack[n] = cursor for page n
  const cursorStackRef = useRef<Array<string | null>>([null]);
  // pageIndex points to which cursor in the stack is currently displayed
  const pageIndexRef = useRef(0);
  // nextCursor returned by the most recent successful fetch
  const nextCursorRef = useRef<string | null>(null);

  const paramsKey = JSON.stringify(extraParams);

  const fetchPage = useCallback(
    async (cursor: string | null, stackIndex: number) => {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({ limit: String(pageSize), ...extraParams });
        if (cursor) qs.set('cursor', cursor);

        const envelope = await apiClient.get<CursorPageEnvelope<T>>(
          `${endpoint}?${qs.toString()}`,
        );
        const page = envelope.data;
        setItems(page.items);

        const next = page.pagination.nextCursor ?? null;
        nextCursorRef.current = next;
        setHasNextPage(page.pagination.hasNextPage);
        setHasPrevPage(stackIndex > 0);

        // Sync ?after= URL param so the page is shareable
        setSearchParams(
          (prev) => {
            const updated = new URLSearchParams(prev);
            if (cursor) {
              updated.set('after', cursor);
            } else {
              updated.delete('after');
            }
            return updated;
          },
          { replace: true },
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load tasks');
      } finally {
        setLoading(false);
        setInitialLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [endpoint, pageSize, paramsKey],
  );

  // Reset and fetch first page whenever endpoint, pageSize, or extraParams change.
  // On the very first mount, honour ?after= from the URL so shared links work.
  useEffect(() => {
    const urlCursor = searchParams.get('after');
    if (urlCursor) {
      cursorStackRef.current = [null, urlCursor];
      pageIndexRef.current = 1;
      setInitialLoading(true);
      fetchPage(urlCursor, 1);
    } else {
      cursorStackRef.current = [null];
      pageIndexRef.current = 0;
      setInitialLoading(true);
      fetchPage(null, 0);
    }
    // We deliberately omit `searchParams` from deps so a pageSize/params change
    // resets to page 1 without looping on every URL update we make ourselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpoint, pageSize, paramsKey]);

  const onNext = useCallback(() => {
    if (!hasNextPage || loading || !nextCursorRef.current) return;
    const next = nextCursorRef.current;
    const newIndex = pageIndexRef.current + 1;
    // Truncate any forward history (happens after a prev→next sequence)
    cursorStackRef.current = [...cursorStackRef.current.slice(0, newIndex), next];
    pageIndexRef.current = newIndex;
    fetchPage(next, newIndex);
  }, [hasNextPage, loading, fetchPage]);

  const onPrev = useCallback(() => {
    if (pageIndexRef.current === 0 || loading) return;
    const newIndex = pageIndexRef.current - 1;
    pageIndexRef.current = newIndex;
    fetchPage(cursorStackRef.current[newIndex] ?? null, newIndex);
  }, [loading, fetchPage]);

  const onPageSizeChange = useCallback((size: PageSize) => {
    setPageSize(size);
    // Reset cursor history; the useEffect above will trigger a fresh fetch
    cursorStackRef.current = [null];
    pageIndexRef.current = 0;
    nextCursorRef.current = null;
  }, []);

  return {
    items,
    loading,
    initialLoading,
    error,
    hasNextPage,
    hasPrevPage,
    pageSize,
    onNext,
    onPrev,
    onPageSizeChange,
  };
}
