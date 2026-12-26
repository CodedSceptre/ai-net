/**
 * AgentsEmptyState
 *
 * Composed empty-state for the "no agents registered" view.
 * Wraps EmptyState with the AgentsEmptyIllustration, a contextual heading,
 * a one-sentence explanation, and a primary CTA.
 *
 * Issue #1007
 */
import { Plus } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { AgentsEmptyIllustration } from './AgentsEmptyIllustration';

export interface AgentsEmptyStateProps {
  /** Override the primary CTA handler. Defaults to navigating to /agents/register. */
  onRegister?: () => void;
  /** Replace navigation with a custom path. */
  registerPath?: string;
  variant?: 'default' | 'card' | 'compact';
  className?: string;
}

export function AgentsEmptyState({
  onRegister,
  registerPath = '/agents/register',
  variant = 'default',
  className,
}: AgentsEmptyStateProps) {
  return (
    <EmptyState
      illustration={<AgentsEmptyIllustration />}
      title="No agents registered"
      description="Browse the marketplace and register your first AI agent to start earning on the network."
      primaryAction={{
        label: 'Register an Agent',
        to: onRegister ? undefined : registerPath,
        onClick: onRegister,
        icon: <Plus size={16} aria-hidden="true" />,
      }}
      variant={variant}
      className={className}
      data-testid="agents-empty-state"
    />
  );
}
