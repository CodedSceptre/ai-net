/**
 * Stories for the AgentsPage skeleton loading state.
 *
 * Shows the filter-bar skeleton + card grid of 8 agent card placeholders.
 * Also includes a table skeleton variant for the alternate table view.
 */
import type { Meta, StoryObj } from '@storybook/react'
import { MemoryRouter } from 'react-router-dom'
import { AgentsPageSkeleton } from './AgentsPage'

const meta: Meta<typeof AgentsPageSkeleton> = {
  title: 'Pages / Skeletons / Agents',
  component: AgentsPageSkeleton,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Shown on initial load before the agent registry responds. The filter bar and 8-card grid maintain the same spatial footprint as the loaded state.',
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
type Story = StoryObj<typeof AgentsPageSkeleton>

export const Default: Story = {}
