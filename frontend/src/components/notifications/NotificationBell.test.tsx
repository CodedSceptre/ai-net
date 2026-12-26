import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { NotificationProvider, NOTIFICATIONS_STORAGE_KEY } from '../../context/NotificationContext';
import NotificationBell from './NotificationBell';
import type { AppNotification } from '../../types/notification';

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

const sampleNotifications: AppNotification[] = [
  {
    id: 'bell-notif-1',
    type: 'task_completed',
    title: 'Task Done',
    message: 'Finished task 1',
    timestamp: new Date().toISOString(),
    read: false,
  },
  {
    id: 'bell-notif-2',
    type: 'payment_received',
    title: 'Funds Received',
    message: 'Received 10 XLM',
    timestamp: new Date().toISOString(),
    read: false,
  },
  {
    id: 'bell-notif-3',
    type: 'agent_registered',
    title: 'Agent Added',
    message: 'New agent ready',
    timestamp: new Date().toISOString(),
    read: true,
  },
];

const renderBellWithProvider = (initial?: AppNotification[]) => {
  if (initial) {
    localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(initial));
  } else {
    localStorage.removeItem(NOTIFICATIONS_STORAGE_KEY);
  }

  return render(
    <MemoryRouter>
      <NotificationProvider>
        <NotificationBell />
      </NotificationProvider>
    </MemoryRouter>
  );
};

describe('NotificationBell Component', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  test('renders bell button and badge with unread count', () => {
    renderBellWithProvider(sampleNotifications);

    const bellBtn = screen.getByTestId('notification-bell-btn');
    expect(bellBtn).toBeInTheDocument();

    const badge = screen.getByTestId('notification-badge');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('2');
  });

  test('toggles dropdown panel on button click', async () => {
    renderBellWithProvider(sampleNotifications);

    const bellBtn = screen.getByTestId('notification-bell-btn');
    expect(screen.queryByTestId('notification-panel')).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(bellBtn);
    });

    expect(screen.getByTestId('notification-panel')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(bellBtn);
    });

    expect(screen.queryByTestId('notification-panel')).not.toBeInTheDocument();
  });

  test('exposes the dialog relationship and unread count on the bell button', async () => {
    renderBellWithProvider(sampleNotifications);

    const bellBtn = screen.getByTestId('notification-bell-btn');
    expect(bellBtn).toHaveAttribute('aria-haspopup', 'dialog');
    expect(bellBtn).toHaveAttribute('aria-controls', 'notification-panel');
    expect(bellBtn).toHaveAttribute('aria-label', 'Notifications, 2 unread');

    await act(async () => {
      fireEvent.click(bellBtn);
    });

    expect(screen.getByTestId('notification-panel')).toHaveAttribute('id', 'notification-panel');
  });

  test('caps the unread badge at 99+', () => {
    const manyUnread: AppNotification[] = Array.from({ length: 105 }, (_, index) => ({
      id: `many-unread-${index}`,
      type: 'system',
      title: `Notification ${index}`,
      message: `Message ${index}`,
      timestamp: new Date().toISOString(),
      read: false,
    }));

    renderBellWithProvider(manyUnread);

    expect(screen.getByTestId('notification-badge')).toHaveTextContent('99+');
    expect(screen.getByTestId('notification-bell-btn')).toHaveAttribute(
      'aria-label',
      'Notifications, 105 unread'
    );
  });

  test('updates the unread count badge in real time when a WebSocket event arrives', async () => {
    let latestSocket: { onmessage: ((ev: { data: string }) => void) | null; close: () => void } | null =
      null;
    const OriginalWebSocket = globalThis.WebSocket;
    class MockWebSocket {
      onopen: (() => void) | null = null;
      onmessage: ((ev: { data: string }) => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: (() => void) | null = null;
      constructor() {
        latestSocket = this;
      }
      close() {}
    }
    vi.stubGlobal('WebSocket', MockWebSocket);

    try {
      renderBellWithProvider([sampleNotifications[2]]);
      expect(screen.queryByTestId('notification-badge')).not.toBeInTheDocument();

      await act(async () => {
        latestSocket?.onmessage?.({
          data: JSON.stringify({
            type: 'payment_received',
            taskId: 'task-ws-1',
            payload: { amount: '12.5' },
          }),
        });
      });

      expect(screen.getByTestId('notification-badge')).toHaveTextContent('1');
      expect(screen.getByTestId('notification-bell-btn')).toHaveAttribute(
        'aria-label',
        'Notifications, 1 unread'
      );
    } finally {
      vi.stubGlobal('WebSocket', OriginalWebSocket);
    }
  });
});
