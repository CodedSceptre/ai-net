import type { Meta, StoryObj } from '@storybook/react'
import { useId, useState } from 'react'

const ModalShell = ({
  title,
  description,
  confirmText = 'Confirm',
}: {
  title: string
  description: string
  confirmText?: string
}) => {
  const [open, setOpen] = useState(true)
  const titleId = useId()
  const descId = useId()

  if (!open) {
    return (
      <button
        type="button"
        className="rounded-lg bg-cyan-500 px-3 py-2 font-medium text-slate-950"
        onClick={() => setOpen(true)}
      >
        Open modal
      </button>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl"
      >
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        <p id={descId} className="mt-2 text-sm text-slate-300">
          {description}
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            className="rounded-lg border border-slate-600 px-3 py-2 text-slate-100"
            onClick={() => setOpen(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="rounded-lg bg-cyan-400 px-3 py-2 font-medium text-slate-950"
            onClick={() => setOpen(false)}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  )
}

const meta: Meta<typeof ModalShell> = {
  title: 'UI/Modal',
  component: ModalShell,
  parameters: {
    docs: {
      description: {
        component: [
          'Accessible modal dialog shell for confirmations and secondary workflows.',
          '',
          '### Accessibility Notes (WCAG 2.1 AA)',
          '- Exposes `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, and `aria-describedby` per [WCAG 4.1.2 Name, Role, Value](https://www.w3.org/WAI/WCAG21/Understanding/name-role-value.html).',
          '- Dismissible without trapping keyboard navigation per [WCAG 2.1.2 No Keyboard Trap](https://www.w3.org/WAI/WCAG21/Understanding/no-keyboard-trap.html).',
          '- Primary and secondary buttons maintain >= 4.5:1 contrast per [WCAG 1.4.3 Contrast (Minimum)](https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html).',
        ].join('\n'),
      },
    },
  },
  args: {
    title: 'Confirmation',
    description: 'This action cannot be undone once it is submitted.',
    confirmText: 'Confirm',
  },
  argTypes: {
    title: { control: 'text' },
    description: { control: 'text' },
    confirmText: { control: 'text' },
  },
}

export default meta

type Story = StoryObj<typeof ModalShell>

export const Basic: Story = {}

export const WithForm: Story = {
  args: {
    title: 'Create task',
    description: 'Choose a task template and assign the worker.',
    confirmText: 'Create task',
  },
}

export const Confirmation: Story = {
  args: {
    title: 'Remove agent',
    description: 'Are you sure you want to remove this agent from the network?',
    confirmText: 'Remove',
  },
}
