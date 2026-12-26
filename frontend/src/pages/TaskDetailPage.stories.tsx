/**
 * Stories for the TaskDetailPage skeleton loading state.
 *
 * Shown while the task detail and WebSocket connection are initialising.
 * Mirrors the task header, DAG panel, output panel, and payment timeline.
 */
import type { Meta, StoryObj } from '@storybook/react'
import { TaskDetailSkeleton } from './TaskDetailPage'

const meta: Meta<typeof TaskDetailSkeleton> = {
  title: 'Pages / Skeletons / TaskDetail',
  component: TaskDetailSkeleton,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Loading skeleton for the task monitoring page. Keeps the glass-panel layout stable while the task record and WebSocket connection initialise.',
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
type Story = StoryObj<typeof TaskDetailSkeleton>

export const Default: Story = {}
