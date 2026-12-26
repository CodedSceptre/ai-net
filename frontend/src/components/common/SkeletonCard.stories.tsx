import type { Meta, StoryObj } from '@storybook/react'
import { SkeletonCard, Skeleton, SkeletonText } from './Skeleton'

const meta: Meta<typeof SkeletonCard> = {
  title: 'UI / Skeleton / SkeletonCard',
  component: SkeletonCard,
  tags: ['autodocs'],
}

export default meta
type Story = StoryObj<typeof SkeletonCard>

export const Empty: Story = {}

export const WithContent: Story = {
  render: () => (
    <SkeletonCard style={{ maxWidth: 320 }}>
      <Skeleton width="55%" height="0.75rem" />
      <Skeleton width="40%" height="1.75rem" />
      <Skeleton variant="rectangular" width="100%" height="2.5rem" />
    </SkeletonCard>
  ),
}

export const WithText: Story = {
  render: () => (
    <SkeletonCard style={{ maxWidth: 400 }}>
      <SkeletonText lines={4} />
    </SkeletonCard>
  ),
}
