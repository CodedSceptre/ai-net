import React from 'react';
import { useTranslation } from 'react-i18next';
import { TaskOutputRenderer } from '../components/tasks/TaskOutputRenderer';

/**
 * RendererDemoPage — /renderer-demo (development-only route).
 *
 * Serves as the living showcase for the production TaskOutputRenderer that task
 * detail views use for raw agent outputs. Every sample below is the exact kind
 * of payload the pipeline emits: markdown reports, JSON summaries, plain-text
 * coordinator logs, very long outputs (pagination) and empty node results.
 */

const markdownSample = `
# Research Report: Stellar Network Status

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

const jsonSample = JSON.stringify(
  {
    taskId: 'task-demo-001',
    status: 'completed',
    nodes: [
      { nodeId: 'node-research', agentType: 'research', status: 'completed' },
      { nodeId: 'node-risk', agentType: 'risk', status: 'completed' },
      { nodeId: 'node-report', agentType: 'report', status: 'completed' },
    ],
    totals: { amountXLM: '2.3000000', payments: 3 },
  },
  null,
  2,
);

const textSample = `Coordinator log
task submitted by wallet GDUMMY...
decomposed prompt into 3 nodes
payments released for node-research, node-risk, node-report`;

const longSample = Array.from(
  { length: 1200 },
  (_, index) => `line ${index + 1} of the concatenated multi-agent output`,
).join('\n');

const RendererDemoPage: React.FC = () => {
  const { t } = useTranslation();

  return (
    <div
      style={{
        padding: '40px',
        maxWidth: '1000px',
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: '30px',
      }}
    >
      <header>
        <h1 style={{ fontSize: '2rem', marginBottom: '10px' }}>
          {t('page.rendererDemo.title', { defaultValue: 'Output Renderer Demo' })}
        </h1>
        <p style={{ color: 'var(--text-secondary)' }}>
          {t('page.rendererDemo.subtitle', {
            defaultValue:
              'The production TaskOutputRenderer auto-detects markdown, JSON and plain text, switches between rendered and raw views, copies output to the clipboard, and paginates long outputs at 500 lines.',
          })}
        </p>
      </header>

      <div className="glass-panel" style={{ padding: '24px' }}>
        <h2 style={{ fontSize: '1.25rem', marginBottom: '16px', color: 'var(--primary)' }}>
          {t('page.rendererDemo.research', { defaultValue: 'Markdown output' })}
        </h2>
        <TaskOutputRenderer output={markdownSample} title="Research agent output" />
      </div>

      <div className="glass-panel" style={{ padding: '24px' }}>
        <h2 style={{ fontSize: '1.25rem', marginBottom: '16px', color: 'var(--primary)' }}>
          {t('page.rendererDemo.coding', { defaultValue: 'JSON output' })}
        </h2>
        <TaskOutputRenderer output={jsonSample} title="Task summary payload" />
      </div>

      <div className="glass-panel" style={{ padding: '24px' }}>
        <h2 style={{ fontSize: '1.25rem', marginBottom: '16px', color: 'var(--primary)' }}>
          {t('page.rendererDemo.report', { defaultValue: 'Plain text output' })}
        </h2>
        <TaskOutputRenderer output={textSample} title="Coordinator log" />
      </div>

      <div className="glass-panel" style={{ padding: '24px' }}>
        <h2 style={{ fontSize: '1.25rem', marginBottom: '16px', color: 'var(--primary)' }}>
          {t('page.rendererDemo.design', { defaultValue: 'Long output (paginated)' })}
        </h2>
        <TaskOutputRenderer output={longSample} title="Multi-agent output" />
      </div>

      <div className="glass-panel" style={{ padding: '24px' }}>
        <h2 style={{ fontSize: '1.25rem', marginBottom: '16px', color: 'var(--primary)' }}>
          {t('page.rendererDemo.null', { defaultValue: 'Empty output placeholder' })}
        </h2>
        <TaskOutputRenderer output="" title="Pending node output" />
      </div>
    </div>
  );
};

export default RendererDemoPage;
