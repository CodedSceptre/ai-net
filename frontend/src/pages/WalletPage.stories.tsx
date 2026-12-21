/**
 * Stories for the WalletPage skeleton loading state.
 *
 * Shown when the wallet is connected but the initial balance fetch is in
 * flight. Mirrors the balance card, QR placeholder, and two content panels.
 */
import type { Meta, StoryObj } from '@storybook/react'
import { WalletPageSkeleton } from './WalletPage'

const meta: Meta<typeof WalletPageSkeleton> = {
  title: 'Pages / Skeletons / Wallet',
  component: WalletPageSkeleton,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Full-page skeleton for the connected wallet view. Mirrors the balance card (with QR placeholder), and the send / history panels.',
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
type Story = StoryObj<typeof WalletPageSkeleton>

export const Default: Story = {}
