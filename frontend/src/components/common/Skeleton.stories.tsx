/**
 * Storybook stories for the Skeleton loading-state component system.
 *
 * Each story corresponds to one exported variant so that visual testing can
 * cover every surface independently.
 */
import type { Meta, StoryObj } from '@storybook/react'
import { Skeleton } from './Skeleton'

// ── Primitive: Skeleton ───────────────────────────────────────────────────────

const meta: Meta<typeof Skeleton> = {
  title: 'UI / Skeleton / Skeleton',
  component: Skeleton,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Base shimmer block. Compose it with the higher-level helpers (`SkeletonText`, `SkeletonCard`, etc.) to mirror real content layouts.',
      },
    },
  },
  argTypes: {
    variant: {
      control: 'select',
      options: ['text', 'pill', 'circular', 'rectangular', 'card', 'circle', 'rect'],
    },
    animate: { control: 'boolean' },
    width: { control: 'text' },
    height: { control: 'text' },
  },
}

export default meta
type Story = StoryObj<typeof Skeleton>

export const Text: Story = {
  args: { variant: 'text', width: '70%', height: '1rem' },
}

export const Pill: Story = {
  args: { variant: 'pill', width: '8rem', height: '2rem' },
}

export const Circular: Story = {
  args: { variant: 'circular', width: 48, height: 48 },
}

export const Rectangular: Story = {
  args: { variant: 'rectangular', width: '100%', height: '7rem' },
}

export const StaticNoPulse: Story = {
  name: 'Static (no pulse)',
  args: { variant: 'text', width: '70%', height: '1rem', animate: false },
}
