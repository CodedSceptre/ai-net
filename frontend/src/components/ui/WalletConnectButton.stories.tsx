import type { Meta, StoryObj } from '@storybook/react'

const Button = ({ connected, loading }: { connected: boolean; loading: boolean }) => (
  <button
    type="button"
    aria-busy={loading}
    className={[
      'rounded-full px-4 py-2 font-medium transition',
      connected ? 'bg-emerald-400 text-slate-950' : 'bg-slate-200 text-slate-900',
      loading ? 'opacity-75 cursor-wait' : '',
    ]
      .filter(Boolean)
      .join(' ')}
    disabled={loading}
  >
    {loading ? 'Connecting…' : connected ? 'Connected • GABC…6F2A' : 'Connect Wallet'}
  </button>
)

const meta: Meta<typeof Button> = {
  title: 'UI/WalletConnectButton',
  component: Button,
  parameters: {
    docs: {
      description: {
        component: [
          'Primary Stellar wallet connection trigger supporting disconnected, connecting, and connected states.',
          '',
          '### Accessibility Notes (WCAG 2.1 AA)',
          '- Sets `type="button"` and `aria-busy` during async connection per [WCAG 4.1.2 Name, Role, Value](https://www.w3.org/WAI/WCAG21/Understanding/name-role-value.html).',
          '- Connected and disconnected button palettes exceed 7:1 contrast per [WCAG 1.4.3 Contrast (Minimum)](https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html).',
        ].join('\n'),
      },
    },
  },
  args: { connected: false, loading: false },
  argTypes: {
    connected: { control: 'boolean' },
    loading: { control: 'boolean' },
  },
}

export default meta

type Story = StoryObj<typeof Button>

export const Disconnected: Story = {}
export const Connecting: Story = { args: { loading: true } }
export const Connected: Story = { args: { connected: true } }
