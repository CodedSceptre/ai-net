import type { Meta, StoryObj } from '@storybook/react'

const statuses = [
  { label: 'Queued', state: 'pending' as const },
  { label: 'Review', state: 'running' as const },
  { label: 'Deploy', state: 'complete' as const },
  { label: 'Verify', state: 'failed' as const },
]

const Template = ({ items = statuses }: { items?: typeof statuses }) => (
  <ol aria-label="Task progress timeline" className="space-y-4 w-[360px]">
    {items.map((item, index) => (
      <li key={item.label} className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className={[
            'h-3 w-3 rounded-full',
            item.state === 'pending' && 'bg-slate-500',
            item.state === 'running' && 'bg-cyan-400 animate-pulse',
            item.state === 'complete' && 'bg-emerald-500',
            item.state === 'failed' && 'bg-rose-500',
          ]
            .filter(Boolean)
            .join(' ')}
        />
        <span className="flex-1 text-sm text-slate-200">
          {index + 1}. {item.label} ({item.state})
        </span>
      </li>
    ))}
  </ol>
)

const meta: Meta<typeof Template> = {
  title: 'UI/TaskProgressTimeline',
  component: Template,
  parameters: {
    docs: {
      description: {
        component: [
          'Ordered progress timeline showing step-by-step execution status.',
          '',
          '### Accessibility Notes (WCAG 2.1 AA)',
          '- Uses semantic `<ol>`/`<li>` list structure per [WCAG 1.3.1 Info and Relationships](https://www.w3.org/WAI/WCAG21/Understanding/info-and-relationships.html).',
          '- Step state is rendered as explicit text alongside the color indicator (`aria-hidden="true"`) per [WCAG 1.4.1 Use of Color](https://www.w3.org/WAI/WCAG21/Understanding/use-of-color.html).',
        ].join('\n'),
      },
    },
  },
  args: { items: statuses },
}

export default meta

type Story = StoryObj<typeof Template>

export const Pending: Story = {
  args: { items: statuses.map((item) => ({ ...item, state: 'pending' })) },
}
export const Running: Story = {
  args: { items: statuses.map((item, idx) => ({ ...item, state: idx === 1 ? 'running' : 'pending' })) },
}
export const Complete: Story = {
  args: { items: statuses.map((item) => ({ ...item, state: 'complete' })) },
}
export const Failed: Story = {
  args: {
    items: statuses.map((item, idx) => ({
      ...item,
      state: idx === 3 ? 'failed' : idx === 2 ? 'complete' : 'pending',
    })),
  },
}
