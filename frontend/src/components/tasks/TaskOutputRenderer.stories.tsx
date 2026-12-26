import type { Meta, StoryObj } from '@storybook/react';
import { TaskOutputRenderer } from './TaskOutputRenderer';

const markdownOutput = `# Research Report: Stellar Network Status

This is a **bold** report on the status of the network.

## Key Metrics
- TPS: 150+
- Latency: < 5s
- Validator Count: 100+

Here is a [link to the explorer](https://stellar.expert).

\`\`\`typescript
import { Keypair } from '@stellar/stellar-sdk';

export function generateNewKeypair() {
  const pair = Keypair.random();
  console.log('Public Key:', pair.publicKey());
  return pair;
}
\`\`\`
`;

const jsonOutput = JSON.stringify(
  {
    taskId: 'task-842',
    status: 'completed',
    nodes: [
      { nodeId: 'node-research', agentType: 'research', status: 'completed' },
      { nodeId: 'node-report', agentType: 'report', status: 'completed' },
    ],
    totals: { amountXLM: '3.4000000', payments: 2 },
  },
  null,
  2,
);

const plainTextOutput = `Coordinator log
task submitted by wallet GDUMMY...
decomposed prompt into 3 nodes
payments released for node-research, node-coding, node-report`;

const paginatedOutput = Array.from(
  { length: 1200 },
  (_, index) => `line ${index + 1} of the long agent output`,
).join('\n');

const meta: Meta<typeof TaskOutputRenderer> = {
  title: 'Tasks/TaskOutputRenderer',
  component: TaskOutputRenderer,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Production renderer for raw task/agent outputs. Auto-detects markdown, JSON and plain text, offers rendered/raw tabs, copy-to-clipboard, and paginates long outputs at 500 lines.',
      },
    },
  },
  decorators: [
    (Story) => (
      <div style={{ width: 560 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof TaskOutputRenderer>;

export const MarkdownOutput: Story = {
  args: { output: markdownOutput, title: 'Research agent output' },
};

export const JsonOutput: Story = {
  args: { output: jsonOutput, title: 'Task summary payload' },
};

export const PlainTextOutput: Story = {
  args: { output: plainTextOutput, title: 'Coordinator log' },
};

export const LongOutputPaginated: Story = {
  args: { output: paginatedOutput, title: 'Long agent output' },
};

export const EmptyOutput: Story = {
  args: { output: '', title: 'Pending node output' },
};
