import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { ConfirmDialog } from './ConfirmDialog';

const meta: Meta<typeof ConfirmDialog> = {
  title: 'Common/ConfirmDialog',
  component: ConfirmDialog,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Accessible confirmation dialog for destructive actions. Focus is trapped inside; Escape cancels; Enter confirms (unless the high-risk typing gate is locked).',
      },
    },
  },
  argTypes: {
    isOpen: { control: 'boolean' },
    open: { control: 'boolean' },
    title: { control: 'text' },
    description: { control: 'text' },
    consequence: { control: 'text' },
    confirmLabel: { control: 'text' },
    cancelLabel: { control: 'text' },
    risk: {
      control: { type: 'radio' },
      options: ['low', 'medium', 'high'],
    },
    confirmString: { control: 'text' },
    onConfirm: { action: 'confirmed' },
    onCancel: { action: 'cancelled' },
  },
  args: {
    isOpen: true,
    risk: 'medium',
  },
};

export default meta;
type Story = StoryObj<typeof ConfirmDialog>;

export const Default: Story = {
  args: {
    isOpen: true,
    title: 'Cancel task',
    description: 'Are you sure you want to cancel this task? This action cannot be undone.',
    confirmLabel: 'Cancel Task',
    cancelLabel: 'Cancel',
    risk: 'medium',
    onConfirm: () => {},
    onCancel: () => {},
  },
};

export const WithConsequence: Story = {
  args: {
    isOpen: true,
    title: 'Disconnect Wallet',
    description: 'You are about to disconnect your Stellar wallet from ai-net.',
    consequence: 'All pending task payments will be cancelled and cannot be recovered.',
    confirmLabel: 'Disconnect',
    cancelLabel: 'Keep Connected',
    risk: 'medium',
    onConfirm: () => {},
    onCancel: () => {},
  },
};

export const HighRiskTypedConfirmation: Story = {
  args: {
    isOpen: true,
    title: 'Deregister Agent',
    description: 'You are about to permanently deregister this agent from the network.',
    consequence: 'The agent is removed from the registry and all task history associations are lost.',
    confirmLabel: 'Deregister Agent',
    risk: 'high',
    confirmString: 'DEREGISTER',
    onConfirm: () => {},
    onCancel: () => {},
  },
};

/**
 * Controlled story: the dialog opens and closes from Storybook controls while
 * keeping the same state shape production call sites use.
 */
export const Controlled: Story = {
  args: {
    isOpen: true,
    title: 'Clear all notifications',
    description: 'This permanently removes every notification from your history.',
    confirmLabel: 'Clear All',
    risk: 'medium',
    onConfirm: () => {},
    onCancel: () => {},
  },
};

/** Interactive story with local open/closed state driven by a trigger button. */
export const Interactive: Story = {
  render: () => {
    const [open, setOpen] = useState(false);
    const [result, setResult] = useState<string | null>(null);
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
        <button
          onClick={() => setOpen(true)}
          style={{ padding: '0.5rem 1.25rem', background: '#ef4444', color: '#fff', borderRadius: '0.5rem', border: 'none', cursor: 'pointer' }}
        >
          Open Dialog
        </button>
        {result && <p style={{ color: '#94a3b8', fontSize: '0.875rem' }}>Result: {result}</p>}
        <ConfirmDialog
          isOpen={open}
          title="Confirm action"
          description="This will permanently remove the item."
          confirmLabel="Confirm"
          risk="medium"
          onConfirm={() => { setResult('confirmed'); setOpen(false); }}
          onCancel={() => { setResult('cancelled'); setOpen(false); }}
        />
      </div>
    );
  },
};
