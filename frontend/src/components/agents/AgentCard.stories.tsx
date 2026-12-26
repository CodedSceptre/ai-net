import type { Meta, StoryObj } from '@storybook/react';
import { AgentCard } from './AgentCard';
import type { ReputationPoint } from '../../hooks/useAgentReputation';
import type { AgentRecord } from '../../types/api';

const baseAgent: AgentRecord = {
  id: 'agent-sparkline-001',
  name: 'Atlas Research',
  capabilities: ['research', 'report'],
  price: 0.5,
  reputation: 4.8,
  status: 'active',
};

/** Builds a 30-day reputation point series with the given slope. */
function reputationSeries(days: number, start: number, step: number): ReputationPoint[] {
  const now = Date.now();
  return Array.from({ length: days }, (_, index) => ({
    date: new Date(now - (days - 1 - index) * 86_400_000).toISOString(),
    score: start + step * index,
    delta: index === 0 ? null : step,
  }));
}

const meta: Meta<typeof AgentCard> = {
  title: 'Agents/AgentCard',
  component: AgentCard,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Agent hiring card with capability badges, XLM price plus USD estimate, star reputation and a 30-day SVG reputation sparkline in the bottom-right corner. Cards with fewer than seven scored days show a "Not enough data" placeholder.',
      },
    },
  },
  argTypes: {
    onHire: { action: 'hired' },
    xlmUsdPrice: { control: 'number' },
  },
  decorators: [
    (Story) => (
      <div style={{ width: 320 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof AgentCard>;

export const WithRisingReputation: Story = {
  args: {
    agent: baseAgent,
    reputationHistory: reputationSeries(30, 3.9, 0.03),
  },
};

export const WithFallingReputation: Story = {
  args: {
    agent: { ...baseAgent, name: 'QA Audit Agent', reputation: 3.9 },
    reputationHistory: reputationSeries(30, 4.6, -0.025),
  },
};

export const WithoutEnoughReputationData: Story = {
  args: {
    agent: { ...baseAgent, name: 'Newly Registered Agent', reputation: 0 },
    reputationHistory: reputationSeries(5, 3.2, 0.1),
  },
};

export const OfflineAgent: Story = {
  args: {
    agent: { ...baseAgent, status: 'inactive', name: 'Idle Coder' },
    reputationHistory: reputationSeries(30, 4.2, 0),
  },
};
