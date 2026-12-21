/**
 * Stories for the TaskHistoryPage skeleton loading state.
 *
 * Shown on initial page load before the task history API responds.
 * Mirrors the page header, filter bar chips, and 6-row timeline table.
 */
import type { Meta, StoryObj } from '@storybook/react'
import { MemoryRouter } from 'react-router-dom'
import { TaskHistoryPageSkeleton } from './TaskHistoryPage'

const meta: Meta<typeof TaskHistoryPageSkeleton> = {
  title: 'Pages / Skeletons / TaskHistory',
  component: TaskHistoryPageSkeleton,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Loading skeleton for task history. The header, filter chips, and table rows hold their space until the API responds.',
      },
    },
    layout: 'fullscreen',
  },
  decorators: [
    (Story) => (
      <MemoryRouter>
        <div style={{ padding: '24px', background: 'var(--surface-canvas)', minHeight: '100vh' }}>
          <Story />
        </div>
      </MemoryRouter>
    ),
  ],
}

export default meta
type Story = StoryObj<typeof TaskHistoryPageSkeleton>

export const Default: Story = {}
