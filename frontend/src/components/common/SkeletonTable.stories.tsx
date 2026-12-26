import type { Meta, StoryObj } from '@storybook/react'
import { SkeletonTable } from './Skeleton'

const meta: Meta<typeof SkeletonTable> = {
  title: 'UI / Skeleton / SkeletonTable',
  component: SkeletonTable,
  tags: ['autodocs'],
  argTypes: {
    rows: { control: { type: 'number', min: 1, max: 20 } },
    columns: { control: { type: 'number', min: 1, max: 8 } },
  },
}

export default meta
type Story = StoryObj<typeof SkeletonTable>

export const Default: Story = { args: { rows: 5, columns: 4 } }
export const Narrow: Story = { args: { rows: 3, columns: 2 } }
export const Wide: Story = { args: { rows: 8, columns: 6 } }
