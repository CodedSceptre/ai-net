import type { Meta, StoryObj } from '@storybook/react';
import { ReputationSparkline } from './ReputationSparkline';
import type { ReputationPoint } from '../../hooks/useAgentReputation';

/** Builds an ascending or descending 30-day point series for stories. */
function series(days: number, start: number, step: number): ReputationPoint[] {
  const now = Date.now();
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(now - (days - 1 - index) * 86_400_000).toISOString();
    const score = start + step * index;
    return { date, score, delta: index === 0 ? null : step };
  });
}

const meta: Meta<typeof ReputationSparkline> = {
  title: 'Agents/ReputationSparkline',
  component: ReputationSparkline,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Dependency-free 30-day reputation sparkline rendered as inline SVG. Green stroke for an upward trend, red for a downward trend, and a "Not enough data" placeholder when fewer than seven scored days exist.',
      },
    },
  },
  argTypes: {
    agentName: { control: 'text' },
    width: { control: 'number' },
    height: { control: 'number' },
  },
};

export default meta;
type Story = StoryObj<typeof ReputationSparkline>;

export const UpwardTrend: Story = {
  args: { points: series(30, 3.8, 0.04), agentName: 'Atlas Research' },
};

export const DownwardTrend: Story = {
  args: { points: series(30, 4.6, -0.03), agentName: 'QA Audit Agent' },
};

export const FlatTrend: Story = {
  args: {
    points: series(30, 4.2, 0),
    agentName: 'Smart Contract Dev',
  },
};

export const NotEnoughData: Story = {
  args: { points: series(5, 4.1, 0.05), agentName: 'New Agent' },
};

export const NoData: Story = {
  args: { points: [], agentName: 'Unranked Agent' },
};
