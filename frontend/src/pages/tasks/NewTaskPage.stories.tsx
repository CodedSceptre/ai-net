/**
 * Stories for the NewTaskPage skeleton loading state.
 *
 * Used as the Suspense fallback while TaskSubmissionForm lazy-loads.
 * Mirrors the form layout: title, prompt textarea, budget field,
 * agent capability pills, DAG preview, and submit button.
 */
import type { Meta, StoryObj } from '@storybook/react'
import { MemoryRouter } from 'react-router-dom'
import { NewTaskPageSkeleton } from './NewTaskPage'

const meta: Meta<typeof NewTaskPageSkeleton> = {
  title: 'Pages / Skeletons / NewTask',
  component: NewTaskPageSkeleton,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Suspense fallback for the task submission form. Maintains the same column width and element heights as the real form.',
      },
    },
    layout: 'padded',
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
type Story = StoryObj<typeof NewTaskPageSkeleton>

export const Default: Story = {}
