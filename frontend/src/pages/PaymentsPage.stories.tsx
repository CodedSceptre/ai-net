/**
 * Stories for the Payments surface skeleton loading state.
 *
 * The payments surface (charts + transaction table) lives inside WalletPage
 * and is surfaced via the "Payments" nav link. This story isolates the payment
 * section skeleton so it can be reviewed and tested independently.
 */
import type { Meta, StoryObj } from '@storybook/react'
import { SkeletonPayments } from '../components/common/Skeleton'

const meta: Meta<typeof SkeletonPayments> = {
  title: 'Pages / Skeletons / Payments',
  component: SkeletonPayments,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Loading skeleton for the payments section: two chart cards (daily spend bar chart and agent breakdown pie chart) followed by a transaction history table.',
      },
    },
    layout: 'padded',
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
type Story = StoryObj<typeof SkeletonPayments>

export const Default: Story = {}
