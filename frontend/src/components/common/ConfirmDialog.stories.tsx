import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'
import { ConfirmDialog } from './ConfirmDialog'

const meta: Meta<typeof ConfirmDialog> = {
  title: 'Common/ConfirmDialog',
  component: ConfirmDialog,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: [
          'Accessible confirmation dialog for destructive actions. Focus is trapped inside; Escape dismisses; Enter does not confirm (safe default).',
          '',
          '### Accessibility Notes (WCAG 2.1 AA)',
          '- Uses `role="dialog"` and `aria-modal="true"` with focus trapping and Escape dismissal per [WCAG 2.1.2 No Keyboard Trap](https://www.w3.org/WAI/WCAG21/Understanding/no-keyboard-trap.html) and [WCAG 4.1.2 Name, Role, Value](https://www.w3.org/WAI/WCAG21/Understanding/name-role-value.html).',
          '- Destructive trigger button uses `#b91c1c` on `#ffffff` (6.47:1 ratio) to satisfy [WCAG 1.4.3 Contrast (Minimum)](https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html) (previously `#ef4444` at 3.76:1 failed AA).',
          '- Keyboard focus indicators remain visible on all controls per [WCAG 2.4.7 Focus Visible](https://www.w3.org/WAI/WCAG21/Understanding/focus-visible.html).',
        ].join('\n'),
      },
    },
  },
  argTypes: {
    open: { control: 'boolean' },
    title: { control: 'text' },
    description: { control: 'text' },
    consequence: { control: 'text' },
    confirmLabel: { control: 'text' },
    cancelLabel: { control: 'text' },
    onConfirm: { action: 'confirmed' },
    onCancel: { action: 'cancelled' },
  },
}

export default meta
type Story = StoryObj<typeof ConfirmDialog>

export const Default: Story = {
  args: {
    open: true,
    title: 'Delete task',
    description: 'Are you sure you want to delete this task? This action cannot be undone.',
    confirmLabel: 'Delete',
    cancelLabel: 'Cancel',
    onConfirm: () => {},
    onCancel: () => {},
  },
}

export const WithConsequence: Story = {
  args: {
    open: true,
    title: 'Disconnect Wallet',
    description: 'You are about to disconnect your Stellar wallet from ai-net.',
    consequence: 'All pending task payments will be cancelled and cannot be recovered.',
    confirmLabel: 'Disconnect',
    cancelLabel: 'Keep Connected',
    onConfirm: () => {},
    onCancel: () => {},
  },
}

export const Interactive: Story = {
  render: () => {
    const Wrapper = () => {
      const [open, setOpen] = useState(false)
      const [result, setResult] = useState<string | null>(null)
      return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
          <button
            type="button"
            onClick={() => setOpen(true)}
            style={{
              padding: '0.5rem 1.25rem',
              background: '#b91c1c',
              color: '#ffffff',
              borderRadius: '0.5rem',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            Open Dialog
          </button>
          {result && (
            <p role="status" style={{ color: '#cbd5e1', fontSize: '0.875rem' }}>
              Result: {result}
            </p>
          )}
          <ConfirmDialog
            open={open}
            title="Confirm action"
            description="This will permanently remove the item."
            confirmLabel="Confirm"
            onConfirm={() => {
              setResult('confirmed')
              setOpen(false)
            }}
            onCancel={() => {
              setResult('cancelled')
              setOpen(false)
            }}
          />
        </div>
      )
    }
    return <Wrapper />
  },
}
