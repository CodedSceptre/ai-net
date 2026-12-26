/**
 * Stories for the composed Skeleton primitives:
 * SkeletonText, SkeletonCard, SkeletonAvatar, SkeletonTable.
 */
import type { Meta, StoryObj } from '@storybook/react'
import { SkeletonText } from './Skeleton'

// ── SkeletonText ─────────────────────────────────────────────────────────────

const textMeta: Meta<typeof SkeletonText> = {
  title: 'UI / Skeleton / SkeletonText',
  component: SkeletonText,
  tags: ['autodocs'],
  argTypes: {
    lines: { control: { type: 'number', min: 1, max: 10 } },
    lastLineWidth: { control: 'text' },
  },
}

export default textMeta
type TextStory = StoryObj<typeof SkeletonText>

export const Default: TextStory = {
  args: { lines: 3, lastLineWidth: '60%' },
}

export const SingleLine: TextStory = {
  args: { lines: 1 },
}

export const LongBlock: TextStory = {
  args: { lines: 6, lastLineWidth: '45%' },
}
