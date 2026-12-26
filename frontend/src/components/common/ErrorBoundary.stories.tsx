import type { Meta, StoryObj } from '@storybook/react';
import { ErrorBoundary } from './ErrorBoundary';

const meta: Meta<typeof ErrorBoundary> = {
  title: 'Common/ErrorBoundary',
  component: ErrorBoundary,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: [
          'Class-based error boundary. Catches render errors from children and renders a fallback error screen with a retry action.',
          '',
          '### Accessibility Notes (WCAG 2.1 AA)',
          '- Fallback error states announce errors clearly and provide a keyboard-reachable retry action per [WCAG 3.3.1 Error Identification](https://www.w3.org/WAI/WCAG21/Understanding/error-identification.html) and [WCAG 4.1.3 Status Messages](https://www.w3.org/WAI/WCAG21/Understanding/status-messages.html).',
          '- Nested wrapper copy uses `#cbd5e1` on dark surfaces to satisfy [WCAG 1.4.3 Contrast (Minimum)](https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html).',
        ].join('\n'),
      },
    },
  },
  argTypes: {
    label: { control: 'text' },
  },
};

export default meta;
type Story = StoryObj<typeof ErrorBoundary>;

const GoodChild = () => (
  <div style={{ padding: '2rem', color: '#a7f3d0' }}>Children rendered successfully.</div>
);

const BrokenChild = () => {
  throw new Error('Intentional render error for story');
};

export const WithHealthyChild: Story = {
  args: { label: 'Demo section' },
  render: (args) => (
    <ErrorBoundary {...args}>
      <GoodChild />
    </ErrorBoundary>
  ),
};

export const WithBrokenChild: Story = {
  args: { label: 'Broken section' },
  render: (args) => (
    <ErrorBoundary {...args}>
      <BrokenChild />
    </ErrorBoundary>
  ),
};

export const NestedBoundaries: Story = {
  render: () => (
    <ErrorBoundary label="outer">
      <div style={{ padding: '1rem', border: '1px solid #334155', borderRadius: '0.5rem' }}>
        <p style={{ color: '#cbd5e1', marginBottom: '1rem' }}>Outer boundary is healthy.</p>
        <ErrorBoundary label="inner widget">
          <BrokenChild />
        </ErrorBoundary>
      </div>
    </ErrorBoundary>
  ),
};
