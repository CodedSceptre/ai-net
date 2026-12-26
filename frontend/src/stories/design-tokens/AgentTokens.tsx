import React from 'react';
import { PageWrapper, TokenSection } from './TokenLayout';

interface AgentTokenSetProps {
  name: string;
  colorVar: string;
  surfaceVar: string;
  borderVar: string;
  description: string;
}

const agents: AgentTokenSetProps[] = [
  {
    name: 'Research',
    colorVar: '--agent-research',
    surfaceVar: '--agent-research-surface',
    borderVar: '--agent-research-border',
    description: 'Research and data gathering agents. Maps to the accent-info (cyan) colour family.',
  },
  {
    name: 'Risk',
    colorVar: '--agent-risk',
    surfaceVar: '--agent-risk-surface',
    borderVar: '--agent-risk-border',
    description: 'Risk analysis and warning agents. Maps to the status-warning (amber) colour family.',
  },
  {
    name: 'Coding',
    colorVar: '--agent-coding',
    surfaceVar: '--agent-coding-surface',
    borderVar: '--agent-coding-border',
    description: 'Code generation and review agents. Maps to accent-text-strong (purple) colour family.',
  },
  {
    name: 'Design',
    colorVar: '--agent-design',
    surfaceVar: '--agent-design-surface',
    borderVar: '--agent-design-border',
    description: 'UI/UX and design agents. Uses a dedicated pink tone (#f472b6 dark / #db2777 light).',
  },
  {
    name: 'Report',
    colorVar: '--agent-report',
    surfaceVar: '--agent-report-surface',
    borderVar: '--agent-report-border',
    description: 'Reporting and summary agents. Maps to status-success (green) colour family.',
  },
  {
    name: 'Default',
    colorVar: '--agent-default',
    surfaceVar: '--agent-default-surface',
    borderVar: '--agent-default-border',
    description: 'Fallback for untyped or generic agents. Uses the muted text and surface-hover tokens.',
  },
];

function AgentCard({ name, colorVar, surfaceVar, borderVar, description }: AgentTokenSetProps) {
  return (
    <div
      style={{
        background: `var(${surfaceVar})`,
        border: `1px solid var(${borderVar})`,
        borderRadius: 'var(--radius-xl)',
        padding: '1.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.875rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        <div
          style={{
            width: 12,
            height: 12,
            borderRadius: '50%',
            background: `var(${colorVar})`,
            flexShrink: 0,
            boxShadow: `0 0 8px var(${colorVar})`,
          }}
          aria-hidden="true"
        />
        <span
          style={{
            fontSize: '1rem',
            fontWeight: 600,
            color: `var(${colorVar})`,
            fontFamily: 'var(--font-sans)',
          }}
        >
          {name}
        </span>
      </div>

      <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-sans)', lineHeight: 1.5 }}>
        {description}
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
        {[
          { label: 'Color', variable: colorVar },
          { label: 'Surface', variable: surfaceVar },
          { label: 'Border', variable: borderVar },
        ].map(({ label, variable }) => (
          <div key={variable} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', width: 46, flexShrink: 0, fontFamily: 'var(--font-sans)' }}>
              {label}
            </span>
            <code
              style={{
                fontSize: '0.72rem',
                color: 'var(--accent-text)',
                background: 'var(--accent-surface-muted)',
                padding: '0.1rem 0.35rem',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              {variable}
            </code>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AgentTokens() {
  return (
    <PageWrapper>
      <TokenSection
        title="Agent Colour Tokens"
        description="Each agent type has a colour, surface, and border token. Never hard-code agent hex values in components — always use these tokens so both themes work correctly."
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
            gap: '1rem',
          }}
        >
          {agents.map((a) => (
            <AgentCard key={a.name} {...a} />
          ))}
        </div>
      </TokenSection>

      <TokenSection
        title="Usage Pattern"
        description="Apply agent tokens to labels, timeline markers, and status badges."
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
          {agents.map((a) => (
            <span
              key={a.name}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.3rem 0.75rem',
                background: `var(${a.surfaceVar})`,
                border: `1px solid var(${a.borderVar})`,
                borderRadius: 'var(--radius-pill)',
                fontSize: '0.78rem',
                fontWeight: 500,
                color: `var(${a.colorVar})`,
                fontFamily: 'var(--font-sans)',
              }}
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: `var(${a.colorVar})`,
                  display: 'inline-block',
                }}
                aria-hidden="true"
              />
              {a.name}
            </span>
          ))}
        </div>
        <div
          style={{
            marginTop: '1.25rem',
            padding: '1rem',
            background: 'var(--surface-primary)',
            borderRadius: 'var(--radius-lg)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <code
            style={{
              fontSize: '0.78rem',
              color: 'var(--accent-text)',
              fontFamily: 'monospace',
              lineHeight: 1.7,
              whiteSpace: 'pre',
              display: 'block',
            }}
          >{`<span style={{
  background: 'var(--agent-research-surface)',
  border: '1px solid var(--agent-research-border)',
  color: 'var(--agent-research)',
}}>
  Research
</span>`}</code>
        </div>
      </TokenSection>
    </PageWrapper>
  );
}
