/**
 * Stories for the DashboardPage skeleton loading state.
 *
 * The skeleton mirrors the full KPI-cards + network-health + recent-tasks
 * layout to prevent layout shift when data arrives.
 */
import type { Meta, StoryObj } from '@storybook/react'
import { DashboardSkeleton } from './dashboard'

const meta: Meta<typeof DashboardSkeleton> = {
  title: 'Pages / Skeletons / Dashboard',
  component: DashboardSkeleton,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Full-page skeleton shown while network stats are loading. Four KPI cards, a health badge placeholder, and a 5-row recent-tasks table.',
      },
    },
    layout: 'fullscreen',
  },
  decorators: [
    (Story) => (
      <div style={{ padding: '24px', background: 'var(--surface-canvas)', minHeight: '100vh' }}>
        <Story />
      </div>
    ),
  ],
}

export default meta
type Story = StoryObj<typeof DashboardSkeleton>

export const Default: Story = {}
