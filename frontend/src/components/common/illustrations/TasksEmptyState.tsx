/**
 * TasksEmptyState
 *
 * Composed empty-state for the "no tasks submitted" view.
 * Wraps EmptyState with the TasksEmptyIllustration, a contextual heading,
 * a one-sentence explanation, and a primary CTA.
 *
 * Issue #1007
 */
import { Send } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { TasksEmptyIllustration } from './TasksEmptyIllustration';

export interface TasksEmptyStateProps {
  /** Override the primary CTA handler. Defaults to navigating to /tasks/new. */
  onSubmit?: () => void;
  /** Replace navigation with a custom path. */
  submitPath?: string;
  variant?: 'default' | 'card' | 'compact';
  className?: string;
}

export function TasksEmptyState({
  onSubmit,
  submitPath = '/tasks/new',
  variant = 'default',
  className,
}: TasksEmptyStateProps) {
  return (
    <EmptyState
      illustration={<TasksEmptyIllustration />}
      title="No tasks submitted yet"
      description="Submit your first task and let agents handle the work — results, timelines, and cost breakdowns appear here."
      primaryAction={{
        label: 'Submit Your First Task',
        to: onSubmit ? undefined : submitPath,
        onClick: onSubmit,
        icon: <Send size={16} aria-hidden="true" />,
      }}
      variant={variant}
      className={className}
      data-testid="tasks-empty-state"
    />
  );
}
