import type { Meta, StoryObj } from '@storybook/react'
import { Tooltip } from './Tooltip'

const meta: Meta<typeof Tooltip> = {
  title: 'Common/Tooltip',
  component: Tooltip,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: [
          'Lightweight tooltip wrapper. Hover or focus the trigger to reveal the content.',
          '',
          '### Accessibility Notes (WCAG 2.1 AA)',
          '- All tooltip triggers use native focusable `<button type="button">` elements so keyboard users can reveal content per [WCAG 2.1.1 Keyboard](https://www.w3.org/WAI/WCAG21/Understanding/keyboard.html) and [WCAG 1.4.13 Content on Hover or Focus](https://www.w3.org/WAI/WCAG21/Understanding/content-on-hover-or-focus.html).',
          '- Trigger text uses `#cbd5e1` / `#f1f5f9` on dark surfaces to exceed 4.5:1 per [WCAG 1.4.3 Contrast (Minimum)](https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html).',
        ].join('\n'),
      },
    },
  },
  argTypes: {
    content: { control: 'text' },
    placement: { control: 'select', options: ['top', 'bottom'] },
  },
}

export default meta
type Story = StoryObj<typeof Tooltip>

export const Top: Story = {
  args: {
    content: 'This is a tooltip',
    placement: 'top',
  },
  render: (args) => (
    <Tooltip {...args}>
      <button
        type="button"
        style={{
          padding: '0.5rem 1rem',
          background: '#334155',
          color: '#f1f5f9',
          borderRadius: '0.5rem',
          border: 'none',
          cursor: 'pointer',
        }}
      >
        Hover me
      </button>
    </Tooltip>
  ),
}

export const Bottom: Story = {
  args: {
    content: 'Tooltip below',
    placement: 'bottom',
  },
  render: (args) => (
    <Tooltip {...args}>
      <button
        type="button"
        style={{
          padding: '0.5rem 1rem',
          background: '#334155',
          color: '#f1f5f9',
          borderRadius: '0.5rem',
          border: 'none',
          cursor: 'pointer',
        }}
      >
        Hover me
      </button>
    </Tooltip>
  ),
}

export const LongContent: Story = {
  args: {
    content: 'This tooltip has longer descriptive content to describe the concept.',
    placement: 'top',
  },
  render: (args) => (
    <Tooltip {...args}>
      <button
        type="button"
        style={{
          background: 'transparent',
          border: 'none',
          color: '#cbd5e1',
          textDecoration: 'underline dotted',
          cursor: 'help',
          padding: '0.25rem 0.5rem',
        }}
      >
        What is XLM?
      </button>
    </Tooltip>
  ),
}
