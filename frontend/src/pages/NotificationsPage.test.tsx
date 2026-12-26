import React from 'react';
import { assertPageAccessibility } from '../utils/assertPageAccessibility'
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { NotificationProvider, NOTIFICATIONS_STORAGE_KEY } from '../context/NotificationContext';
import NotificationsPage from './NotificationsPage';
import type { AppNotification } from '../types/notification';

vi.mock('framer-motion', async () => {
  const actual = await vi.importActual<typeof import('framer-motion')>('framer-motion');
  return {
    ...actual,
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    motion: {
      div: React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
        ({ children, ...props }, ref) => <div ref={ref} {...props}>{children}</div>
      ),
      li: React.forwardRef<HTMLLIElement, React.LiHTMLAttributes<HTMLLIElement>>(
        ({ children, ...props }, ref) => <li ref={ref} {...props}>{children}</li>
      ),
    },
  };
});

const buildNotifications = (count: number): AppNotification[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `page-notif-${index}`,
    type: index % 2 === 0 ? 'task_completed' : 'payment_received',
    title: `Page notification ${index}`,
    message: `Page message ${index}`,
    timestamp: new Date(Date.now() - index * 60000).toISOString(),
    read: index > 1,
  }));

const LocationDisplay = () => {
  const location = useLocation();
  return <div data-testid="current-route">{location.pathname}</div>;
};

const renderPage = (initialNotifications?: AppNotification[]) => {
  if (initialNotifications) {
    localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(initialNotifications));
  } else {
    localStorage.removeItem(NOTIFICATIONS_STORAGE_KEY);
  }

  return render(
    <MemoryRouter initialEntries={['/notifications']}>
      <NotificationProvider>
        <NotificationsPage />
        <LocationDisplay />
      </NotificationProvider>
    </MemoryRouter>
  );
};

describe('NotificationsPage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  test('renders the full notification list, not just the five most recent', () => {
    renderPage(buildNotifications(7));

    expect(screen.getByRole('heading', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.getAllByTestId(/^notification-item-/)).toHaveLength(7);
    expect(screen.getByTestId('notification-item-page-notif-0')).toBeInTheDocument();
    expect(screen.getByTestId('notification-item-page-notif-6')).toBeInTheDocument();
    expect(screen.getByTestId('notifications-page-unread-badge')).toHaveTextContent('2 unread');
  });

  test('marks all notifications as read', async () => {
    renderPage(buildNotifications(4));

    const markAllButton = screen.getByTestId('mark-all-read-btn');
    expect(markAllButton).toBeInTheDocument();
    expect(screen.getByTestId('notifications-page-unread-badge')).toHaveTextContent('2 unread');

    await act(async () => {
      fireEvent.click(markAllButton);
    });

    expect(screen.queryByTestId('notifications-page-unread-badge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('mark-all-read-btn')).not.toBeInTheDocument();

    const stored = JSON.parse(localStorage.getItem(NOTIFICATIONS_STORAGE_KEY) || '[]');
    expect(stored.every((notification: AppNotification) => notification.read)).toBe(true);
  });

  test('shows an empty state when there are no notifications', () => {
    renderPage([]);

    expect(screen.getByTestId('notifications-page-empty-state')).toBeInTheDocument();
    expect(screen.getByText('No notifications yet')).toBeInTheDocument();
    expect(screen.queryByTestId('mark-all-read-btn')).not.toBeInTheDocument();
  });

  test('renders category filter tabs (All, Tasks, Payments, Agents) and filters list', async () => {
    const categorized: AppNotification[] = [
      {
        id: 'cat-task-1',
        type: 'task_completed',
        title: 'Market report finished',
        message: 'Task completed',
        timestamp: new Date().toISOString(),
        read: false,
        link: '/tasks/task-1',
      },
      {
        id: 'cat-payment-1',
        type: 'payment_received',
        title: 'Escrow released',
        message: '5 XLM received',
        timestamp: new Date().toISOString(),
        read: false,
        link: '/wallet',
      },
      {
        id: 'cat-agent-1',
        type: 'agent_registered',
        title: 'New agent online',
        message: 'Research Bot joined',
        timestamp: new Date().toISOString(),
        read: true,
        link: '/agents',
      },
    ];

    renderPage(categorized);

    expect(screen.getByTestId('notification-tab-all')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('notification-tab-tasks')).toBeInTheDocument();
    expect(screen.getByTestId('notification-tab-payments')).toBeInTheDocument();
    expect(screen.getByTestId('notification-tab-agents')).toBeInTheDocument();
    expect(screen.getAllByTestId(/^notification-item-/)).toHaveLength(3);

    await act(async () => {
      fireEvent.click(screen.getByTestId('notification-tab-tasks'));
    });
    expect(screen.getByTestId('notification-tab-tasks')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByTestId(/^notification-item-/)).toHaveLength(1);
    expect(screen.getByTestId('notification-item-cat-task-1')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByTestId('notification-tab-payments'));
    });
    expect(screen.getAllByTestId(/^notification-item-/)).toHaveLength(1);
    expect(screen.getByTestId('notification-item-cat-payment-1')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByTestId('notification-tab-agents'));
    });
    expect(screen.getAllByTestId(/^notification-item-/)).toHaveLength(1);
    expect(screen.getByTestId('notification-item-cat-agent-1')).toBeInTheDocument();
  });

  test('clicking a notification marks it as read and navigates to its resource', async () => {
    const unreadTask: AppNotification[] = [
      {
        id: 'nav-task-1',
        type: 'task_completed',
        title: 'Task 42 complete',
        message: 'Output is ready',
        timestamp: new Date().toISOString(),
        read: false,
        link: '/tasks/task-42',
      },
    ];

    renderPage(unreadTask);

    expect(screen.getByTestId('notifications-page-unread-badge')).toHaveTextContent('1 unread');

    await act(async () => {
      fireEvent.click(screen.getByTestId('notification-item-nav-task-1'));
    });

    expect(screen.queryByTestId('notifications-page-unread-badge')).not.toBeInTheDocument();
    expect(screen.getByTestId('current-route')).toHaveTextContent('/tasks/task-42');
  });
});


test('NotificationsPage has no critical or serious axe violations', async () => {
  const { container } = renderPage(buildNotifications(3))
  await assertPageAccessibility(container)
})
