import type { Meta, StoryObj } from '@storybook/react'
import { MemoryRouter } from 'react-router-dom'
import { AlertCircle, Inbox, Search } from 'lucide-react'
import { EmptyState } from './EmptyState'

import NoTasksIllustration from '../../assets/illustrations/NoTasks.svg'
import NoAgentsIllustration from '../../assets/illustrations/NoAgents.svg'
import NoPaymentsIllustration from '../../assets/illustrations/NoPayments.svg'
import NoNotificationsIllustration from '../../assets/illustrations/NoNotifications.svg'
import NoResultsIllustration from '../../assets/illustrations/NoResults.svg'
import WalletNotConnectedIllustration from '../../assets/illustrations/WalletNotConnected.svg'

const meta: Meta<typeof EmptyState> = {
  title: 'Common/EmptyState',
  component: EmptyState,
  decorators: [
    (Story) => (
      <MemoryRouter>
        <div style={{ maxWidth: 480, margin: '1rem auto' }}>
          <Story />
        </div>
      </MemoryRouter>
    ),
  ],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: [
          'Generic empty-state placeholder with optional icon, illustration, primary/secondary actions, and three layout variants.',
          '',
          '### Accessibility Notes (WCAG 2.1 AA)',
          '- Decorative icons and illustrations are hidden from assistive technology (`aria-hidden="true"` / empty `alt`) per [WCAG 1.1.1 Non-text Content](https://www.w3.org/WAI/WCAG21/Understanding/non-text-content.html).',
          '- Headings and supporting copy maintain >= 4.5:1 contrast per [WCAG 1.4.3 Contrast (Minimum)](https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html).',
          '- Action buttons and links use descriptive labels per [WCAG 2.4.4 Link Purpose (In Context)](https://www.w3.org/WAI/WCAG21/Understanding/link-purpose-in-context.html).',
        ].join('\n'),
      },
    },
  },
  argTypes: {
    variant: { control: 'select', options: ['default', 'card', 'compact'] },
    title: { control: 'text' },
    description: { control: 'text' },
  },
}

export default meta
type Story = StoryObj<typeof EmptyState>

export const Default: Story = {
  args: {
    title: 'No tasks yet',
    description: 'Submit your first task to get started with ai-net.',
    icon: <Inbox size={32} aria-hidden="true" />,
    primaryAction: { label: 'New Task', to: '/tasks/new' },
  },
}

export const NoTasks: Story = {
  args: {
    illustration: NoTasksIllustration,
    title: 'No tasks yet',
    description: 'Submit your first task and let agents do the work.',
    primaryAction: { label: 'Submit Your First Task', to: '/tasks/new' },
  },
}

export const NoAgents: Story = {
  args: {
    illustration: NoAgentsIllustration,
    title: 'No agents registered',
    description: 'Browse the marketplace and register your first AI agent.',
    primaryAction: { label: 'Browse Agents', to: '/agents' },
  },
}

export const NoPayments: Story = {
  args: {
    illustration: NoPaymentsIllustration,
    title: 'No payments yet',
    description: 'Payments will appear here once you complete a task.',
    primaryAction: { label: 'Submit a Task', to: '/tasks/new' },
  },
}

export const NoNotifications: Story = {
  args: {
    illustration: NoNotificationsIllustration,
    title: 'All caught up',
    description: 'You have no new notifications at the moment.',
  },
}

export const WithSecondaryAction: Story = {
  args: {
    illustration: NoResultsIllustration,
    title: 'No results found',
    description: 'Try adjusting your search filters.',
    icon: <Search size={32} aria-hidden="true" />,
    primaryAction: { label: 'Clear Filters', onClick: () => {} },
    secondaryAction: { label: 'Browse All', to: '/agents' },
  },
}

export const WalletNotConnected: Story = {
  args: {
    illustration: WalletNotConnectedIllustration,
    title: 'Wallet not connected',
    description: 'Connect your Stellar wallet to submit tasks and receive payments.',
    primaryAction: { label: 'Connect Wallet', to: '/wallet' },
  },
}

export const CardVariant: Story = {
  args: {
    title: 'No agents available',
    description: 'All agents are currently offline.',
    icon: <AlertCircle size={32} aria-hidden="true" />,
    variant: 'card',
  },
}

export const CompactVariant: Story = {
  args: {
    title: 'No data',
    description: 'Try a different search term.',
    variant: 'compact',
  },
}

export const NoActions: Story = {
  args: {
    title: 'Nothing here',
    description: 'Check back later.',
    icon: <Inbox size={28} aria-hidden="true" />,
  },
}
