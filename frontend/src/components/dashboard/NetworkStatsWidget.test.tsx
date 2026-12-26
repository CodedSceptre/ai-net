import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NetworkStatsWidget } from './NetworkStatsWidget';

const { useNetworkStatsMock } = vi.hoisted(() => ({
  useNetworkStatsMock: vi.fn(),
}));

vi.mock('../../hooks/useNetworkStats', () => ({
  useNetworkStats: useNetworkStatsMock,
}));

vi.mock('../../hooks/useAnimatedCounter', () => ({
  useAnimatedCounter: (target: number) => target,
}));

describe('NetworkStatsWidget', () => {
  beforeEach(() => {
    useNetworkStatsMock.mockReset();
  });

  it('shows skeleton loaders during the first fetch', () => {
    useNetworkStatsMock.mockReturnValue({
      data: null,
      loading: true,
      error: null,
      isStale: false,
      isPaused: false,
      lastUpdated: null,
      refetch: vi.fn(),
    });

    render(<NetworkStatsWidget />);
    expect(screen.getByTestId('network-stats-skeleton')).toBeInTheDocument();
  });

  it('renders active agents, tasks in flight, XLM settled (24h), and avg completion time', () => {
    useNetworkStatsMock.mockReturnValue({
      data: {
        totalAgents: 15,
        activeAgents: 11,
        totalTasks: 310,
        tasksInFlight: 6,
        totalXLMTransacted: 940,
        totalXlmSettled24h: 245.5,
        avgTaskCompletionTimeSec: 13.7,
        uptimePercent: 99.9,
      },
      loading: false,
      error: null,
      isStale: false,
      isPaused: false,
      lastUpdated: new Date(),
      refetch: vi.fn(),
    });

    render(<NetworkStatsWidget />);

    expect(screen.getByTestId('network-stats-widget')).toBeInTheDocument();
    expect(screen.getByTestId('stat-card-active-agents')).toHaveTextContent('11');
    expect(screen.getByTestId('stat-card-tasks-in-flight')).toHaveTextContent('6');
    expect(screen.getByTestId('stat-card-xlm-settled')).toHaveTextContent('245.50 XLM');
    expect(screen.getByTestId('stat-card-avg-completion-time')).toHaveTextContent('13.7s');
  });
});
