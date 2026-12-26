import React, { useEffect, useState, type KeyboardEvent } from 'react';
import { Bell, CheckCheck, Inbox, Trash2 } from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import { useNotifications } from '../hooks/useNotifications';
import NotificationItem from '../components/notifications/NotificationItem';
import { notificationService } from '../services/notificationService';
import type { NotificationCategory } from '../types/notification';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import '../components/notifications/NotificationCenter.css';

const CATEGORY_TABS: Array<{ id: NotificationCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'payments', label: 'Payments' },
  { id: 'agents', label: 'Agents' },
];

function getStoredWalletPublicKey(): string | null {
  try {
    return localStorage.getItem('wallet_pubkey') || localStorage.getItem('walletAddress');
  } catch {
    return null;
  }
}

/**
 * Full-page notifications center (/notifications).
 *
 * Displays all notifications with read/unread differentiation, category filter
 * tabs (All / Tasks / Payments / Agents), mark-all-as-read and clear-all
 * controls (gated behind ConfirmDialog), and the optional browser push permission banner.
 */
export const NotificationsPage: React.FC = () => {
  const {
    notifications,
    filteredNotifications,
    category,
    setCategory,
    categoryCounts,
    unreadCount,
    markAsRead,
    markAllRead,
    clearAll,
    isLoading,
  } = useNotifications();

  const { confirm, ConfirmDialogHost } = useConfirmDialog();

  // Push permission prompt banner state
  const [showPermissionBanner, setShowPermissionBanner] = useState(false);
  const publicKey = getStoredWalletPublicKey();

  useEffect(() => {
    const publicKey =
      localStorage.getItem('wallet_pubkey') || localStorage.getItem('walletAddress');
    if (!publicKey) return;
    setShowPermissionBanner(notificationService.shouldShowPermissionPrompt(publicKey));
  }, []);

  const handleEnablePush = async () => {
    const permission = await notificationService.requestPermission();
    if (permission === 'granted') {
      await notificationService.registerServiceWorker();
    }
    // Hide banner regardless of outcome — user has made a decision
    if (publicKey) {
      notificationService.dismissPermissionPrompt(publicKey);
    }
    setShowPermissionBanner(false);
  };

  const handleDismissBanner = () => {
    const publicKey =
      localStorage.getItem('wallet_pubkey') || localStorage.getItem('walletAddress');
    if (publicKey) {
      notificationService.dismissPermissionPrompt(publicKey);
    }
    setShowPermissionBanner(false);
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      const next = CATEGORY_TABS[(currentIndex + 1) % CATEGORY_TABS.length];
      setCategory(next.id);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      const prev =
        CATEGORY_TABS[(currentIndex - 1 + CATEGORY_TABS.length) % CATEGORY_TABS.length];
      setCategory(prev.id);
    }
  };

  // Destructive action: clearing the whole history requires confirmation.
  const handleClearAll = async () => {
    const confirmed = await confirm({
      title: 'Clear all notifications',
      description: 'You are about to permanently remove every notification from your history.',
      consequence: 'Cleared notifications cannot be recovered. Future events still arrive normally.',
      confirmLabel: 'Clear All',
      cancelLabel: 'Keep Notifications',
      risk: 'medium',
    });
    if (confirmed) clearAll();
  };

  return (
    <main className="notifications-page" data-testid="notifications-page">
      {/* Optional browser push permission banner */}
      {showPermissionBanner && (
        <div
          className="push-permission-banner"
          role="region"
          aria-label="Browser notification permission"
          data-testid="push-permission-banner"
        >
          <div className="push-permission-banner-content">
            <Bell size={18} className="push-permission-banner-icon" aria-hidden="true" />
            <span>
              Enable browser notifications to get real-time alerts for task completions,
              payments, and agent events — even when this tab is in the background.
            </span>
          </div>
          <div className="push-permission-banner-actions">
            <button
              type="button"
              className="push-permission-enable-btn"
              onClick={handleEnablePush}
              data-testid="enable-push-btn"
            >
              Enable notifications
            </button>
            <button
              type="button"
              className="push-permission-dismiss-btn"
              onClick={handleDismissBanner}
              aria-label="Dismiss notification prompt"
              data-testid="dismiss-push-btn"
            >
              Not now
            </button>
          </div>
        </div>
      )}

      {/* Page header */}
      <div className="notifications-page-header">
        <div className="notifications-page-title-group">
          <h1 className="notifications-page-title">
            <Bell size={22} aria-hidden="true" />
            Notifications
          </h1>
          {unreadCount > 0 && (
            <span
              className="notification-unread-count-pill"
              data-testid="notifications-page-unread-badge"
            >
              {unreadCount} unread
            </span>
          )}
          {isLoading && (
            <span className="notifications-loading-indicator" aria-live="polite">
              Refreshing…
            </span>
          )}
        </div>

        <div className="notifications-page-actions">
          {unreadCount > 0 && (
            <button
              type="button"
              className="mark-all-read-btn"
              onClick={markAllRead}
              aria-label="Mark all as read"
              data-testid="mark-all-read-btn"
            >
              <CheckCheck size={15} aria-hidden="true" />
              <span>Mark all as read</span>
            </button>
          )}
          {notifications.length > 0 && (
            <button
              type="button"
              className="clear-all-btn"
              onClick={handleClearAll}
              aria-label="Clear all notifications"
              title="Clear all"
              data-testid="clear-all-btn"
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Clear all</span>
            </button>
          )}
        </div>
      </div>

      {/* Category filter tabs: All / Tasks / Payments / Agents */}
      <div
        className="notification-category-tabs"
        role="tablist"
        aria-label="Notification categories"
        data-testid="notification-category-tabs"
      >
        {CATEGORY_TABS.map((tab, index) => {
          const isSelected = category === tab.id;
          const count = categoryCounts[tab.id];
          return (
            <button
              key={tab.id}
              id={`notification-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls="notifications-tabpanel"
              tabIndex={isSelected ? 0 : -1}
              className={`notification-category-tab ${isSelected ? 'active' : ''}`}
              onClick={() => setCategory(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              data-testid={`notification-tab-${tab.id}`}
            >
              <span>{tab.label}</span>
              <span className="notification-category-count" aria-hidden="true">
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Notification list */}
      <div
        id="notifications-tabpanel"
        role="tabpanel"
        aria-labelledby={`notification-tab-${category}`}
        className="notifications-page-body"
        aria-busy={isLoading}
      >
        {filteredNotifications.length === 0 ? (
          <div
            className="notifications-page-empty"
            data-testid="notifications-page-empty-state"
          >
            <div className="empty-state-icon-wrapper">
              <Inbox size={28} className="empty-state-icon" aria-hidden="true" />
            </div>
            <p className="empty-state-title">
              {category === 'all' ? 'No notifications yet' : `No ${category} notifications`}
            </p>
            <p className="empty-state-subtitle">
              {category === 'all'
                ? "We'll alert you when tasks update, payments settle, or agents register."
                : `You don't have any ${category} notifications right now.`}
            </p>
          </div>
        ) : (
          <div
            className="notifications-page-list notification-list"
            role="feed"
            aria-label={`${category} notifications`}
          >
            <AnimatePresence initial={false}>
              {filteredNotifications.map((notification) => (
                <NotificationItem
                  key={notification.id}
                  notification={notification}
                  onMarkAsRead={markAsRead}
                />
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
      <ConfirmDialogHost />
    </main>
  );
};

export default NotificationsPage;
