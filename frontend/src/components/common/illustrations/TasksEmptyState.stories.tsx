/**
 * TasksEmptyState.stories.tsx
 *
 * Storybook stories for the "no tasks submitted" empty state (issue #1007).
 *
 * Each story covers the illustration (decorative, aria-hidden), heading,
 * one-sentence explanation, primary CTA, and light/dark theme variants via
 * the Storybook backgrounds addon.
 */
import type { Meta, StoryObj } from '@storybook/react';
import { MemoryRouter } from 'react-router-dom';
import { TasksEmptyState } from './TasksEmptyState';

const meta: Meta<typeof TasksEmptyState> = {
  title: 'Empty States/Tasks',
  component: TasksEmptyState,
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
          'Displayed when the task history is empty (no tasks have been submitted yet). ' +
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
type Story = StoryObj<typeof TasksEmptyState>;

/** Default view shown when the task history is empty. */
export const NoTasks: Story = {
  name: 'No Tasks Submitted',
  args: { variant: 'default' },
};

/** Card variant — suitable for use inside dashboard panel widgets. */
export const NoTasksCard: Story = {
  name: 'Card Variant',
  args: { variant: 'card' },
};

/** Compact variant — for narrow inline placements. */
export const NoTasksCompact: Story = {
  name: 'Compact Variant',
  args: { variant: 'compact' },
};

/** Light theme — confirm readable contrast on light backgrounds. */
export const NoTasksLight: Story = {
  name: 'Light Theme',
  args: { variant: 'default' },
  parameters: {
    backgrounds: { default: 'light' },
  },
};
