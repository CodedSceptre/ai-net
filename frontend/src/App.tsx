import React, { Suspense, lazy, useEffect } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
import { I18nextProvider } from "react-i18next";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18n from "./i18n";
import { WalletProvider } from "./context/WalletContext";
import { ToastProvider } from "./context/ToastContext";
import { ThemeProvider } from "./context/ThemeContext";
import AppShell from "./components/layout/AppShell";
import ErrorBoundary, {
  RouteErrorBoundary,
} from "./components/common/ErrorBoundary";
import { ProtectedRoute } from "./components/auth/ProtectedRoute";
import { CommandPalette } from "./components/common/CommandPalette";
import RouteLoader from "./components/common/RouteLoader";
import { useCommandPalette } from "./hooks/useCommandPalette";
import { useScrollRestoration } from "./hooks/useScrollRestoration";
import { useRouteProgress } from "./hooks/useRouteProgress";
import {
  RouteProgressProvider,
  progressStart,
  progressDone,
} from "./context/RouteProgressContext";
import RouteProgressBar from "./components/layout/RouteProgressBar";
import { OnboardingProvider } from "./context/OnboardingContext";
import "./components/common/Toast.css";

// Keep page modules out of the initial bundle. Each route is loaded only when
// it is visited; the named-export adapters expose the default shape React.lazy
// expects without changing the page modules' public APIs.
const LandingPage = lazy(() => import("./pages/LandingPage"));
const NotFoundPage = lazy(() =>
  import("./pages/NotFoundPage").then((module) => ({
    default: module.NotFoundPage,
  })),
);
const ServerErrorPage = lazy(() => import("./pages/ServerErrorPage"));
const ForbiddenPage = lazy(() => import("./pages/ForbiddenPage"));
const DashboardPage = lazy(() =>
  import("./pages/dashboard").then((module) => ({
    default: module.DashboardPage,
  })),
);
const WalletPage = lazy(() => import("./pages/WalletPage"));
const ProfilePage = lazy(() => import("./pages/ProfilePage"));
const PaymentsPage = lazy(() => import("./pages/PaymentsPage"));
const NotificationsPage = lazy(() => import("./pages/NotificationsPage"));
const AgentsPage = lazy(() => import("./pages/AgentsPage"));
const AgentDetailPage = lazy(() => import("./pages/AgentDetailPage"));
const NewTaskPage = lazy(() => import("./pages/tasks/NewTaskPage"));
const TaskHistoryPage = lazy(() => import("./pages/tasks/TaskHistoryPage"));
const PaymentReceiptPage = lazy(() =>
  import("./pages/tasks/PaymentReceiptPage"),
);
const TaskDetailPage = lazy(() => import("./pages/TaskDetailPage"));
const RendererDemoPage = lazy(() => import("./pages/RendererDemoPage"));
const StatusPage = lazy(() => import("./pages/StatusPage"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: true,
      retry: 1,
    },
  },
});

/** Drives the progress indicator while a route's lazy chunk is loading. */
const SuspenseProgress: React.FC = () => {
  useEffect(() => {
    progressStart();
    return () => progressDone();
  }, []);

  return <RouteLoader />;
};

/** Re-keys on navigation so the CSS enter animation replays on every route change. */
const RouteTransition: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { pathname } = useLocation();

  return (
    <div key={pathname} className="route-transition">
      {children}
    </div>
  );
};

const RoutedContent: React.FC = () => {
  const { isOpen, closePalette, commands } = useCommandPalette();
  useScrollRestoration();
  useRouteProgress();

  return (
    <>
      <Suspense fallback={<SuspenseProgress />}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route
            path="/*"
            element={
              <AppShell>
                <RouteTransition>
                  <Routes>
                    <Route
                      path="/dashboard"
                      element={
                        <RouteErrorBoundary label="Dashboard">
                          <ProtectedRoute>
                            <DashboardPage />
                          </ProtectedRoute>
                        </RouteErrorBoundary>
                      }
                    />
                    <Route
                      path="/wallet"
                      element={
                        <RouteErrorBoundary label="Wallet">
                          <ProtectedRoute>
                            <WalletPage />
                          </ProtectedRoute>
                        </RouteErrorBoundary>
                      }
                    />
                    <Route
                      path="/profile"
                      element={
                        <RouteErrorBoundary label="Profile">
                          <ProtectedRoute>
                            <ProfilePage />
                          </ProtectedRoute>
                        </RouteErrorBoundary>
                      }
                    />
                    <Route
                      path="/payments"
                      element={
                        <ProtectedRoute>
                          <PaymentsPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/marketplace"
                      element={<Navigate to="/agents" replace />}
                    />
                    <Route
                      path="/tasks"
                      element={<Navigate to="/tasks/history" replace />}
                    />
                    <Route
                      path="/notifications"
                      element={
                        <ProtectedRoute>
                          <NotificationsPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route path="/forbidden" element={<ForbiddenPage />} />
                    <Route path="/server-error" element={<ServerErrorPage />} />
                    <Route path="/status" element={<StatusPage />} />
                    <Route
                      path="/agents"
                      element={
                        <RouteErrorBoundary label="Agents">
                          <ProtectedRoute>
                            <AgentsPage />
                          </ProtectedRoute>
                        </RouteErrorBoundary>
                      }
                    />
                    <Route
                      path="/agents/:id"
                      element={
                        <ProtectedRoute>
                          <AgentDetailPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/tasks/new"
                      element={
                        <RouteErrorBoundary label="New Task">
                          <ProtectedRoute>
                            <NewTaskPage />
                          </ProtectedRoute>
                        </RouteErrorBoundary>
                      }
                    />
                    <Route
                      path="/tasks/history"
                      element={
                        <RouteErrorBoundary label="Task History">
                          <ProtectedRoute>
                            <TaskHistoryPage />
                          </ProtectedRoute>
                        </RouteErrorBoundary>
                      }
                    />
                    <Route
                      path="/tasks/:id/receipt"
                      element={
                        <RouteErrorBoundary label="Payment Receipt">
                          <ProtectedRoute>
                            <PaymentReceiptPage />
                          </ProtectedRoute>
                        </RouteErrorBoundary>
                      }
                    />
                    <Route
                      path="/tasks/:id"
                      element={
                        <RouteErrorBoundary label="Task Detail">
                          <ProtectedRoute>
                            <TaskDetailPage />
                          </ProtectedRoute>
                        </RouteErrorBoundary>
                      }
                    />
                    {import.meta.env.DEV && (
                      <Route
                        path="/renderer-demo"
                        element={<RendererDemoPage />}
                      />
                    )}
                    <Route path="*" element={<NotFoundPage />} />
                  </Routes>
                </RouteTransition>
              </AppShell>
            }
          />
        </Routes>
      </Suspense>

      <RouteProgressBar />
      <CommandPalette
        isOpen={isOpen}
        onClose={closePalette}
        commands={commands}
      />
    </>
  );
};

const App: React.FC = () => {
  return (
    <I18nextProvider i18n={i18n}>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <WalletProvider>
              <ToastProvider>
                <Router>
                  <RouteProgressProvider>
                    <OnboardingProvider>
                      <RoutedContent />
                    </OnboardingProvider>
                  </RouteProgressProvider>
                </Router>
              </ToastProvider>
            </WalletProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </I18nextProvider>
  );
};

export default App;
