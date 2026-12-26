/**
 * TaskHistoryPaginatedPage
 *
 * Task history view using cursor-based pagination.
 * Replaces offset pagination to avoid skipped/duplicated records on insert.
 *
 * Features:
 * - Previous / Next controls with page-size selector (10 / 25 / 50)
 * - Cursor synced to URL ?after=<cursor> for shareable links
 * - "No tasks yet" empty state
 * - Skeleton loading state on initial page load
 */
import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { History, Inbox } from 'lucide-react';
import { useTaskCursorPagination } from '../../hooks/useTaskCursorPagination';
import { PaginationControls } from '../../components/common/PaginationControls';
import { EmptyState } from '../../components/common/EmptyState';
import { Skeleton, SkeletonTable } from '../../components/common/Skeleton';
import type { TaskResponse } from '../../types/api';
import styles from './TaskHistoryPaginatedPage.module.css';

const TaskHistoryPaginatedPage: React.FC = () => {
  const [searchParams] = useSearchParams();

  // Forward any URL filter params (status, agentType, search…) to the API,
  // but exclude the pagination cursor itself.
  const extraParams: Record<string, string> = {};
  for (const [key, value] of searchParams.entries()) {
    if (key !== 'after') extraParams[key] = value;
  }

  const {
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
  } = useTaskCursorPagination<TaskResponse>('/api/tasks', extraParams);

  if (initialLoading) {
    return (
      <div
        className={styles.page}
        aria-busy="true"
        aria-label="Loading task history"
        data-testid="task-history-paginated-skeleton"
      >
        <div className={styles.header}>
          <Skeleton variant="circular" width={22} height={22} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <Skeleton width="8rem" height="1.5rem" />
            <Skeleton width="6rem" height="0.75rem" />
          </div>
        </div>
        <SkeletonTable rows={6} columns={5} />
      </div>
    );
  }

  return (
    <div className={styles.page} data-testid="task-history-paginated">
      <div className={styles.header}>
        <History size={22} className={styles.headerIcon} aria-hidden="true" />
        <div>
          <h1 className={styles.title}>Task History</h1>
          <p className={styles.subtitle}>
            {loading
              ? 'Loading…'
              : `${items.length} task${items.length === 1 ? '' : 's'} on this page`}
          </p>
        </div>
      </div>

      {error && (
        <div className={styles.errorBox} role="alert">
          <p>Failed to load task history: {error}</p>
        </div>
      )}

      {!loading && items.length === 0 && !error ? (
        <EmptyState
          title="No tasks yet"
          description="Once you submit tasks they will appear here."
          icon={<Inbox size={40} />}
        />
      ) : (
        <>
          <div
            className={styles.tableWrapper}
            role="region"
            aria-label="Task list"
            aria-live="polite"
            aria-busy={loading}
          >
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Task ID</th>
                  <th scope="col">Status</th>
                  <th scope="col">Prompt</th>
                  <th scope="col">Created</th>
                  <th scope="col">Updated</th>
                </tr>
              </thead>
              <tbody>
                {items.map((task) => {
                  const id = task.taskId || (task.id ?? '');
                  return (
                    <tr key={id}>
                      <td className={styles.mono}>{id.slice(0, 8)}…</td>
                      <td>
                        <span
                          className={`${styles.statusBadge} ${
                            styles[`status_${task.status}`] ?? ''
                          }`}
                        >
                          {task.status}
                        </span>
                      </td>
                      <td className={styles.promptCell}>{task.prompt}</td>
                      <td>{new Date(task.createdAt).toLocaleDateString()}</td>
                      <td>{new Date(task.updatedAt).toLocaleDateString()}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <PaginationControls
            loading={loading}
            hasNextPage={hasNextPage}
            hasPrevPage={hasPrevPage}
            pageSize={pageSize}
            onNext={onNext}
            onPrev={onPrev}
            onPageSizeChange={onPageSizeChange}
            totalVisible={items.length}
          />
        </>
      )}
    </div>
  );
};

export default TaskHistoryPaginatedPage;
