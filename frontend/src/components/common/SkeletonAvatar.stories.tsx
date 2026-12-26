import type { Meta, StoryObj } from '@storybook/react'
import { SkeletonAvatar } from './Skeleton'

const meta: Meta<typeof SkeletonAvatar> = {
  title: 'UI / Skeleton / SkeletonAvatar',
  component: SkeletonAvatar,
  tags: ['autodocs'],
  argTypes: {
    size: { control: { type: 'number', min: 16, max: 128, step: 8 } },
  },
}

export default meta
type Story = StoryObj<typeof SkeletonAvatar>

export const Small: Story = { args: { size: 24 } }
export const Medium: Story = { args: { size: 40 } }
export const Large: Story = { args: { size: 64 } }
export const XLarge: Story = { args: { size: 96 } }
