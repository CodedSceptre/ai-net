/**
 * PaymentsEmptyState.stories.tsx
 *
 * Storybook stories for the "no payment history" empty state (issue #1007).
 *
 * Each story covers the illustration (decorative, aria-hidden), heading,
 * one-sentence explanation, primary CTA, and light/dark theme variants via
 * the Storybook backgrounds addon.
 */
import type { Meta, StoryObj } from '@storybook/react';
import { MemoryRouter } from 'react-router-dom';
import { PaymentsEmptyState } from './PaymentsEmptyState';

const meta: Meta<typeof PaymentsEmptyState> = {
  title: 'Empty States/Payments',
  component: PaymentsEmptyState,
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
          'Displayed when the payment history is empty (no payments recorded yet). ' +
          'Includes an inline SVG illustration (aria-hidden), a heading, a ' +
          'one-sentence description, and a primary CTA. Supports default, card, ' +
          'and compact layout variants.',
      },
    },
  },
  argTypes: {
    variant: { control: 'select', options: ['default', 'card', 'compact'] },
    submitPath: { control: 'text' },
  },
};

export default meta;
type Story = StoryObj<typeof PaymentsEmptyState>;

/** Default view shown when there is no payment history. */
export const NoPayments: Story = {
  name: 'No Payment History',
  args: { variant: 'default' },
};

/** Card variant — suitable for use inside dashboard panel widgets. */
export const NoPaymentsCard: Story = {
  name: 'Card Variant',
  args: { variant: 'card' },
};

/** Compact variant — for narrow inline placements. */
export const NoPaymentsCompact: Story = {
  name: 'Compact Variant',
  args: { variant: 'compact' },
};

/** Light theme — confirm readable contrast on light backgrounds. */
export const NoPaymentsLight: Story = {
  name: 'Light Theme',
  args: { variant: 'default' },
  parameters: {
    backgrounds: { default: 'light' },
  },
};
