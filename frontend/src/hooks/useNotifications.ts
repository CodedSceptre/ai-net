import { useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { NotificationContext } from '../context/NotificationContext';
import type {
  NotificationContextValue,
  AppNotification,
  NotificationCategory,
  NotificationType,
} from '../types/notification';

const BASE_URL =
  typeof window !== 'undefined' ? import.meta.env?.VITE_API_BASE_URL || '' : '';

function getAuthHeader(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const pubKey =
    localStorage.getItem('wallet_pubkey') || localStorage.getItem('walletAddress');
  return pubKey ? { Authorization: `Bearer ${pubKey}` } : {};
}

export function getNotificationCategory(
  type: NotificationType
): Exclude<NotificationCategory, 'all'> | 'system' {
  switch (type) {
    case 'task_completed':
    case 'task_failed':
    case 'task':
      return 'tasks';
    case 'payment_received':
    case 'payment_failed':
    case 'payment_locked':
    case 'payment':
      return 'payments';
    case 'agent_registered':
    case 'agent':
      return 'agents';
    default:
      return 'system';
  }
}

export function filterNotificationsByCategory(
  notifications: AppNotification[],
  category: NotificationCategory
): AppNotification[] {
  if (category === 'all') return notifications;
  return notifications.filter((n) => getNotificationCategory(n.type) === category);
}

const fallbackValue: NotificationContextValue = {
  notifications: [],
  unreadCount: 0,
  markAsRead: () => {},
  markAllAsRead: () => {},
  clearAll: () => {},
  clearNotifications: () => {},
  addNotification: () => {},
  removeNotification: () => {},
  isConnected: false,
};

export interface UseNotificationsOptions {
  /** How often to poll for new notifications in ms. Default: 30000 */
  pollIntervalMs?: number;
  /** Initial category tab filter. Default: 'all' */
  initialCategory?: NotificationCategory;
}

export interface UseNotificationsResult extends NotificationContextValue {
  isLoading: boolean;
  error: string | null;
  /** Active category filter tab. */
  category: NotificationCategory;
  /** Update the active category filter tab. */
  setCategory: (category: NotificationCategory) => void;
  /** Notifications matching the active category filter, sorted newest-first. */
  filteredNotifications: AppNotification[];
  /** Item counts per category tab. */
  categoryCounts: Record<NotificationCategory, number>;
  /** Marks a notification as read both locally (optimistic) and via API */
  markAsRead: (id: string) => void;
  /** Marks all notifications as read both locally (optimistic) and via API */
  markAllRead: () => void;
}

/**
 * useNotifications
 *
 * Reads from NotificationContext for real-time WebSocket events, exposes
 * category filtering (All / Tasks / Payments / Agents), and polls
 * GET /api/notifications every `pollIntervalMs` ms (default 30s).
 */
export const useNotifications = (
  options: UseNotificationsOptions = {}
): UseNotificationsResult => {
  const { pollIntervalMs = 30_000, initialCategory = 'all' } = options;

  const context = useContext(NotificationContext);
  const ctx = context ?? fallbackValue;

  const [category, setCategory] = useState<NotificationCategory>(initialCategory);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isMountedRef = useRef(true);

  const fetchNotifications = useCallback(async () => {
    if (!isMountedRef.current) return;
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch(`${BASE_URL}/api/notifications`, {
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeader(),
        },
      });
      if (!response.ok) {
        setError(`Failed to fetch notifications: ${response.status}`);
        return;
      }
      const data: AppNotification[] = await response.json();
      if (!isMountedRef.current) return;
      if (Array.isArray(data)) {
        data.forEach((n) => ctx.addNotification(n));
      }
    } catch (err) {
      if (!isMountedRef.current) return;
      setError(err instanceof Error ? err.message : 'Failed to fetch notifications');
    } finally {
      if (isMountedRef.current) setIsLoading(false);
    }
  }, [ctx]);

  useEffect(() => {
    isMountedRef.current = true;
    fetchNotifications();

    if (pollIntervalMs > 0) {
      intervalRef.current = setInterval(fetchNotifications, pollIntervalMs);
    }

    return () => {
      isMountedRef.current = false;
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pollIntervalMs]);

  const markAsRead = useCallback(
    (id: string) => {
      ctx.markAsRead(id);
      fetch(`${BASE_URL}/api/notifications/${encodeURIComponent(id)}/read`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeader(),
        },
      }).catch((err) => {
        console.error('[useNotifications] markAsRead API error:', err);
      });
    },
    [ctx]
  );

  const markAllRead = useCallback(() => {
    ctx.markAllAsRead();
    fetch(`${BASE_URL}/api/notifications/read-all`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeader(),
      },
    }).catch((err) => {
      console.error('[useNotifications] markAllRead API error:', err);
    });
  }, [ctx]);

  const categoryCounts = useMemo<Record<NotificationCategory, number>>(() => {
    const counts: Record<NotificationCategory, number> = {
      all: ctx.notifications.length,
      tasks: 0,
      payments: 0,
      agents: 0,
    };
    for (const notification of ctx.notifications) {
      const cat = getNotificationCategory(notification.type);
      if (cat === 'tasks' || cat === 'payments' || cat === 'agents') {
        counts[cat] += 1;
      }
    }
    return counts;
  }, [ctx.notifications]);

  const filteredNotifications = useMemo(() => {
    const matching = filterNotificationsByCategory(ctx.notifications, category);
    return [...matching].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [ctx.notifications, category]);

  return {
    ...ctx,
    category,
    setCategory,
    filteredNotifications,
    categoryCounts,
    markAsRead,
    markAllAsRead: markAllRead,
    markAllRead,
    isLoading,
    error,
  };
};

export default useNotifications;
