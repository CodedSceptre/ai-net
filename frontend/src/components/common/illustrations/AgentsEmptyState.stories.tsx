/**
 * AgentsEmptyState.stories.tsx
 *
 * Storybook stories for the "no agents registered" empty state (issue #1007).
 *
 * Each story covers the illustration (decorative, aria-hidden), heading,
 * one-sentence explanation, primary CTA, and light/dark theme variants via
 * the Storybook backgrounds addon.
 */
import type { Meta, StoryObj } from '@storybook/react';
import { MemoryRouter } from 'react-router-dom';
import { AgentsEmptyState } from './AgentsEmptyState';

const meta: Meta<typeof AgentsEmptyState> = {
  title: 'Empty States/Agents',
  component: AgentsEmptyState,
  decorators: [
    (Story) => (
      <MemoryRouter>
        <div style={{ maxWidth: 520, margin: '2rem auto', fontFamily: 'sans-serif' }}>
          <Story />
        </div>
      </MemoryRouter>
    ),
  ],
  parameters: {
    layout: 'padded',
    backgrounds: {
      default: 'dark',
      values: [
        { name: 'dark', value: '#0f1117' },
        { name: 'light', value: '#f8fafc' },
      ],
    },
    docs: {
      description: {
        component:
          'Displayed when a user has no agents registered on the network. ' +
          'Includes an inline SVG illustration (aria-hidden), a heading, a ' +
          'one-sentence description, and a primary CTA. Supports default, card, ' +
          'and compact layout variants.',
      },
    },
  },
  argTypes: {
    variant: { control: 'select', options: ['default', 'card', 'compact'] },
    registerPath: { control: 'text' },
  },
};

export default meta;
type Story = StoryObj<typeof AgentsEmptyState>;

/** Default view shown when the agent registry is empty. */
export const NoAgents: Story = {
  name: 'No Agents Registered',
  args: { variant: 'default' },
};

/** Card variant — suitable for use inside dashboard panel widgets. */
export const NoAgentsCard: Story = {
  name: 'Card Variant',
  args: { variant: 'card' },
};

/** Compact variant — for narrow inline placements. */
export const NoAgentsCompact: Story = {
  name: 'Compact Variant',
  args: { variant: 'compact' },
};

/** Light theme — confirm readable contrast on light backgrounds. */
export const NoAgentsLight: Story = {
  name: 'Light Theme',
  args: { variant: 'default' },
  parameters: {
    backgrounds: { default: 'light' },
  },
};
