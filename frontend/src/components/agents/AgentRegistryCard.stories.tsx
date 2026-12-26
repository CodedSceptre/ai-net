import type { Meta, StoryObj } from '@storybook/react';
import { AgentRegistryCard } from './AgentRegistryCard';
import type { AgentRecord } from '../../types/api';

const baseAgent: AgentRecord = {
  id: 'agent-001',
  name: 'Atlas Research',
  capabilities: ['research', 'report'],
  price: 0.5,
  reputation: 4.8,
  status: 'active',
};

const meta: Meta<typeof AgentRegistryCard> = {
  title: 'Agents/AgentRegistryCard',
  component: AgentRegistryCard,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: [
          'Registry card for a single agent. Shows name, capabilities, price in XLM, reputation stars, and online/offline status.',
          '',
          '### Accessibility Notes (WCAG 2.1 AA)',
          '- Online/offline status badges pair color indicators with visible text labels and `role="status"` per [WCAG 1.4.1 Use of Color](https://www.w3.org/WAI/WCAG21/Understanding/use-of-color.html).',
          '- Decorative icons carry `aria-hidden="true"` per [WCAG 1.1.1 Non-text Content](https://www.w3.org/WAI/WCAG21/Understanding/non-text-content.html).',
          '- Action buttons and comparison toggles expose accessible names and >= 4.5:1 contrast per [WCAG 1.4.3 Contrast (Minimum)](https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html) and [WCAG 4.1.2 Name, Role, Value](https://www.w3.org/WAI/WCAG21/Understanding/name-role-value.html).',
        ].join('\n'),
      },
    },
  },
  argTypes: {
    onHire: { action: 'hired' },
    onCompare: { action: 'compared' },
    isSelectedForComparison: { control: 'boolean' },
  },
};

export default meta;
type Story = StoryObj<typeof AgentRegistryCard>;

export const Active: Story = {
  args: { agent: baseAgent },
};

export const Inactive: Story = {
  args: { agent: { ...baseAgent, status: 'inactive', name: 'Idle Coder', capabilities: ['coding'] } },
};

export const HighReputation: Story = {
  args: { agent: { ...baseAgent, reputation: 5, name: 'Elite Analyst', price: 1.2 } },
};

export const SelectedForComparison: Story = {
  args: { agent: baseAgent, isSelectedForComparison: true },
};

export const ManyCapabilities: Story = {
  args: {
    agent: {
      ...baseAgent,
      name: 'Generalist Agent',
      capabilities: ['research', 'risk', 'coding', 'design', 'report', 'audit'],
    },
  },
};
