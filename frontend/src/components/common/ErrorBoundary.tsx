/**
 * ErrorBoundary — catches render errors in the React component tree.
 *
 * Behaviour (issue #951):
 *  - componentDidCatch reports the error to Sentry (via the shared
 *    services/sentry adapter) together with the component stack and the
 *    boundary label, and stores the resulting event ID in state.
 *  - Fallback UI: human-readable message, error ID (Sentry event ID or a
 *    local fallback), "Reload page" and "Try again" actions plus a link back
 *    to the dashboard.
 *  - Accepts an optional `fallback` prop for custom per-component fallbacks.
 *  - RouteErrorBoundary wraps individual route elements so a crash in one
 *    route does not take down other pages or the navigation shell.
 */

import { Component, type ErrorInfo, type ReactNode } from "react";
import { captureException } from "../../services/sentry";
import styles from "./ErrorBoundary.module.css";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface Props {
  children?: ReactNode;
  /** Optional label shown in the error screen to identify which area failed */
  label?: string;
  /** Optional custom fallback UI; replaces the default when provided. */
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorId: string | null;
}

// ---------------------------------------------------------------------------
// Default fallback UI
// ---------------------------------------------------------------------------

interface FallbackProps {
  errorId: string;
  onRetry: () => void;
}

function DefaultFallback({ errorId, onRetry }: FallbackProps) {
  const reload = () => {
    window.location.reload();
  };

  return (
    <div className={styles.container} role="alert">
      <div className={styles.icon} aria-hidden="true">⚠</div>
      <h2 className={styles.heading}>Something went wrong</h2>
      <p className={styles.body}>
        An unexpected error occurred. The engineering team has been notified.
      </p>
      <p className={styles.errorId}>
        Error ID: <code>{errorId}</code>
      </p>
      <div className={styles.actions}>
        <button type="button" className={styles.primaryButton} onClick={reload}>
          Reload page
        </button>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={onRetry}
          data-testid="error-boundary-retry"
        >
          Try again
        </button>
        <a href="/" className={styles.secondaryButton}>
          Return to Dashboard
        </a>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ErrorBoundary
// ---------------------------------------------------------------------------

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorId: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorId: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    const errorId = captureException(error, {
      componentStack: errorInfo.componentStack ?? undefined,
      label: this.props.label,
    });
    this.setState({ errorId });

    if (import.meta.env.DEV) {
      console.error("ErrorBoundary caught an error:", error, errorInfo);
    }
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, error: null, errorId: null });
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      const id = this.state.errorId ?? `local-${Math.random().toString(36).slice(2, 10)}`;
      return <DefaultFallback errorId={id} onRetry={this.handleRetry} />;
    }

    return this.props.children;
  }
}

// ---------------------------------------------------------------------------
// RouteErrorBoundary — wraps individual route elements
// ---------------------------------------------------------------------------

export interface RouteErrorBoundaryProps {
  label?: string;
  children?: ReactNode;
}

/**
 * Lightweight wrapper — use this around individual route elements so that one
 * broken route does not crash the entire app shell.
 *
 * Usage:
 *   <RouteErrorBoundary label="Dashboard">
 *     <DashboardPage />
 *   </RouteErrorBoundary>
 */
export function RouteErrorBoundary({ children, label }: RouteErrorBoundaryProps) {
  return <ErrorBoundary label={label}>{children}</ErrorBoundary>;
}

export default ErrorBoundary;
