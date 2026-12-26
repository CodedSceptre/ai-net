import type { Meta, StoryObj } from '@storybook/react'
import { Skeleton, SkeletonAvatar, SkeletonCard, SkeletonTable, SkeletonText } from './Skeleton'

const meta: Meta<typeof Skeleton> = {
  title: 'Common/Skeleton',
  component: Skeleton,
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component: [
          'Loading skeleton primitives. Use `Skeleton` for single blocks, `SkeletonText` for multi-line prose, `SkeletonCard` for card shells, `SkeletonAvatar` for circular avatars, and `SkeletonTable` for tabular loading states.',
          '',
          '### Accessibility Notes (WCAG 2.1 AA)',
          '- Shimmer animations automatically pause under `prefers-reduced-motion: reduce` per [WCAG 2.2.2 Pause, Stop, Hide](https://www.w3.org/WAI/WCAG21/Understanding/pause-stop-hide.html) and [WCAG 2.3.3 Animation from Interactions](https://www.w3.org/WAI/WCAG21/Understanding/animation-from-interactions.html).',
          '- Loading containers announce busy state cleanly without spurious focus stops per [WCAG 4.1.3 Status Messages](https://www.w3.org/WAI/WCAG21/Understanding/status-messages.html).',
        ].join('\n'),
      },
    },
  },
  argTypes: {
    variant: {
      control: 'select',
      options: ['text', 'circle', 'rect', 'card', 'pill', 'circular', 'rectangular'],
    },
    animate: { control: 'boolean' },
    width: { control: 'text' },
    height: { control: 'text' },
  },
}

export default meta
type Story = StoryObj<typeof Skeleton>

export const Text: Story = {
  args: { variant: 'text', width: '200px', height: '1rem', animate: true },
}

export const Circular: Story = {
  args: { variant: 'circular', width: '48px', height: '48px', animate: true },
}

export const Pill: Story = {
  args: { variant: 'pill', width: '80px', height: '1.5rem', animate: true },
}

export const Rectangular: Story = {
  args: { variant: 'rectangular', width: '300px', height: '120px', animate: true },
}

export const TextBlock: Story = {
  render: () => (
    <div style={{ width: '320px' }}>
      <SkeletonText lines={4} />
    </div>
  ),
}

export const CardExample: Story = {
  render: () => (
    <div style={{ width: '320px' }}>
      <SkeletonCard style={{ padding: '1rem', maxWidth: 320 }}>
        <SkeletonAvatar size={48} />
        <SkeletonText lines={3} style={{ marginTop: '0.5rem' }} />
      </SkeletonCard>
    </div>
  ),
}

export const TableExample: Story = {
  render: () => <SkeletonTable rows={5} columns={4} />,
}

export const StaticNoAnimation: Story = {
  args: { variant: 'rect', width: '200px', height: '80px', animate: false },
}
