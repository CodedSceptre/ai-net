/**
 * PaymentsEmptyState
 *
 * Composed empty-state for the "no payment history" view.
 * Wraps EmptyState with the PaymentsEmptyIllustration, a contextual heading,
 * a one-sentence explanation, and a primary CTA.
 *
 * Issue #1007
 */
import { ArrowRight } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { PaymentsEmptyIllustration } from './PaymentsEmptyIllustration';

export interface PaymentsEmptyStateProps {
  /** Override the primary CTA handler. Defaults to navigating to /tasks/new. */
  onSubmitTask?: () => void;
  /** Replace navigation with a custom path. */
  submitPath?: string;
  variant?: 'default' | 'card' | 'compact';
  className?: string;
}

export function PaymentsEmptyState({
  onSubmitTask,
  submitPath = '/tasks/new',
  variant = 'default',
  className,
}: PaymentsEmptyStateProps) {
  return (
    <EmptyState
      illustration={<PaymentsEmptyIllustration />}
      title="No payment history yet"
      description="Payments will appear here once you complete a task and agents are compensated on-chain."
      primaryAction={{
        label: 'Submit a Task',
        to: onSubmitTask ? undefined : submitPath,
        onClick: onSubmitTask,
        icon: <ArrowRight size={16} aria-hidden="true" />,
      }}
      variant={variant}
      className={className}
      data-testid="payments-empty-state"
    />
  );
}
