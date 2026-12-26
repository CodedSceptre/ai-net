import type { Meta, StoryObj } from '@storybook/react';
import { DAGVisualization } from './DAGVisualization';
import type { DAGNode } from '../../types/api';

const threeNodeDAG: DAGNode[] = [
  { nodeId: 'node-research', agentType: 'research', prompt: 'Gather market data', dependsOn: [], status: 'completed' },
  { nodeId: 'node-risk', agentType: 'risk', prompt: 'Assess regulatory risk', dependsOn: ['node-research'], status: 'running' },
  { nodeId: 'node-report', agentType: 'report', prompt: 'Compile final report', dependsOn: ['node-risk'], status: 'pending' },
];

const fiveNodeDAG: DAGNode[] = [
  { nodeId: 'node-research', agentType: 'research', prompt: 'Gather data', dependsOn: [], status: 'completed' },
  { nodeId: 'node-coding', agentType: 'coding', prompt: 'Write code', dependsOn: ['node-research'], status: 'completed' },
  { nodeId: 'node-risk', agentType: 'risk', prompt: 'Assess risk', dependsOn: ['node-research'], status: 'running' },
  { nodeId: 'node-design', agentType: 'design', prompt: 'Create designs', dependsOn: ['node-coding'], status: 'pending' },
  { nodeId: 'node-report', agentType: 'report', prompt: 'Write report', dependsOn: ['node-risk', 'node-design'], status: 'pending' },
];

const failedDAG: DAGNode[] = [
  { nodeId: 'node-research', agentType: 'research', prompt: 'Gather data', dependsOn: [], status: 'completed' },
  { nodeId: 'node-risk', agentType: 'risk', prompt: 'Assess risk', dependsOn: ['node-research'], status: 'failed', error: 'Service unavailable' },
  { nodeId: 'node-report', agentType: 'report', prompt: 'Write report', dependsOn: ['node-risk'], status: 'pending' },
];

const meta: Meta<typeof DAGVisualization> = {
  title: 'Tasks/DAGVisualization',
  component: DAGVisualization,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: [
          'Interactive ReactFlow DAG visualizer for task execution graphs. Click a node to open the detail side panel.',
          '',
          '### Accessibility Notes (WCAG 2.1 AA)',
          '- Interactive nodes expose accessible labels and keyboard selection per [WCAG 2.1.1 Keyboard](https://www.w3.org/WAI/WCAG21/Understanding/keyboard.html) and [WCAG 4.1.2 Name, Role, Value](https://www.w3.org/WAI/WCAG21/Understanding/name-role-value.html).',
          '- **Known non-critical limitation**: Third-party `reactflow` canvas edges do not announce graph topology natively to screen readers; pair with a text/list fallback when rendering full task pages per [WCAG 1.1.1 Non-text Content](https://www.w3.org/WAI/WCAG21/Understanding/non-text-content.html) and [WCAG 1.3.1 Info and Relationships](https://www.w3.org/WAI/WCAG21/Understanding/info-and-relationships.html).',
        ].join('\n'),
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof DAGVisualization>;

export const ThreeNodes: Story = {
  args: { nodes: threeNodeDAG },
  decorators: [
    (Story) => (
      <div style={{ height: '500px' }}>
        <Story />
      </div>
    ),
  ],
};

export const FiveNodesComplex: Story = {
  args: { nodes: fiveNodeDAG },
  decorators: [
    (Story) => (
      <div style={{ height: '500px' }}>
        <Story />
      </div>
    ),
  ],
};

export const WithFailedNode: Story = {
  args: { nodes: failedDAG },
  decorators: [
    (Story) => (
      <div style={{ height: '500px' }}>
        <Story />
      </div>
    ),
  ],
};

export const Empty: Story = {
  args: { nodes: [] },
  decorators: [
    (Story) => (
      <div style={{ height: '300px' }}>
        <Story />
      </div>
    ),
  ],
};
