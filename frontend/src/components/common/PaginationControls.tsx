/**
 * PaginationControls
 *
 * Previous / Next navigation with a page-size selector.
 * Works with cursor-based pagination: "next" loads more items via onNext(),
 * "previous" is only available when a previous cursor is stored.
 *
 * The cursor is synced to the URL param `after` for shareable pages.
 */
import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import styles from './PaginationControls.module.css';

export const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;
export type PageSize = (typeof PAGE_SIZE_OPTIONS)[number];

export interface PaginationControlsProps {
  /** True while a page fetch is in flight. */
  loading: boolean;
  /** Whether a next page is available. */
  hasNextPage: boolean;
  /** Whether a previous page is available (cursor history is non-empty). */
  hasPrevPage: boolean;
  /** Current page size selection. */
  pageSize: PageSize;
  /** Called when user clicks Next. */
  onNext: () => void;
  /** Called when user clicks Previous. */
  onPrev: () => void;
  /** Called when the user picks a new page size. */
  onPageSizeChange: (size: PageSize) => void;
  /** Optional item counts for display. */
  totalVisible?: number;
}

export const PaginationControls: React.FC<PaginationControlsProps> = ({
  loading,
  hasNextPage,
  hasPrevPage,
  pageSize,
  onNext,
  onPrev,
  onPageSizeChange,
  totalVisible,
}) => (
  <div className={styles.bar} role="navigation" aria-label="Pagination">
    <div className={styles.left}>
      <label htmlFor="page-size-select" className={styles.sizeLabel}>
        Rows per page
      </label>
      <select
        id="page-size-select"
        className={styles.sizeSelect}
        value={pageSize}
        onChange={(e) => onPageSizeChange(Number(e.target.value) as PageSize)}
        disabled={loading}
        aria-label="Page size"
      >
        {PAGE_SIZE_OPTIONS.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
      {totalVisible !== undefined && (
        <span className={styles.count}>Showing {totalVisible}</span>
      )}
    </div>

    <div className={styles.right}>
      <button
        type="button"
        className={styles.btn}
        onClick={onPrev}
        disabled={!hasPrevPage || loading}
        aria-label="Previous page"
      >
        <ChevronLeft size={16} aria-hidden />
        Previous
      </button>

      <button
        type="button"
        className={styles.btn}
        onClick={onNext}
        disabled={!hasNextPage || loading}
        aria-label="Next page"
      >
        Next
        <ChevronRight size={16} aria-hidden />
      </button>
    </div>
  </div>
);
