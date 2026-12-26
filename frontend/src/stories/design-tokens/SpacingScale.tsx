import React from 'react';
import { PageWrapper, TokenSection } from './TokenLayout';

interface SpacingTokenProps {
  variable: string;
  value: string;
  px: string;
  usage: string;
}

const spacingTokens: SpacingTokenProps[] = [
  { variable: '--space-1', value: '0.25rem', px: '4px', usage: 'Tight icon gaps, micro padding' },
  { variable: '--space-2', value: '0.5rem', px: '8px', usage: 'Inline element gaps, compact badges' },
  { variable: '--space-3', value: '0.75rem', px: '12px', usage: 'Row padding, list item spacing' },
  { variable: '--space-4', value: '1rem', px: '16px', usage: 'Standard block padding, form field gap' },
  { variable: '--space-5', value: '1.25rem', px: '20px', usage: 'Card internal padding' },
  { variable: '--space-6', value: '1.5rem', px: '24px', usage: 'Panel section gap, card padding' },
  { variable: '--space-8', value: '2rem', px: '32px', usage: 'Section vertical padding, layout gap' },
  { variable: '--space-10', value: '2.5rem', px: '40px', usage: 'Hero/page header padding' },
];

export function SpacingScale() {
  return (
    <PageWrapper>
      <TokenSection
        title="Spacing Scale"
        description="Spacing tokens map 1:1 to Tailwind's spacing keys (e.g. p-4 = var(--space-4)). Use these for padding, margin, and gap rather than arbitrary pixel values."
      >
        <div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '160px 80px 80px 1fr',
              padding: '0.5rem 0',
              borderBottom: '1px solid var(--border-primary)',
              marginBottom: '0.25rem',
              fontFamily: 'var(--font-sans)',
            }}
          >
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Token</span>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>rem</span>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>px</span>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Usage</span>
          </div>

          {spacingTokens.map((t) => (
            <div
              key={t.variable}
              style={{
                display: 'grid',
                gridTemplateColumns: '160px 80px 80px 1fr',
                alignItems: 'center',
                padding: '0.625rem 0',
                borderBottom: '1px solid var(--border-subtle)',
                fontFamily: 'var(--font-sans)',
                gap: '0.5rem',
              }}
            >
              <code
                style={{
                  fontSize: '0.78rem',
                  color: 'var(--accent-text)',
                  background: 'var(--accent-surface-muted)',
                  padding: '0.2rem 0.4rem',
                  borderRadius: 'var(--radius-sm)',
                  width: 'fit-content',
                }}
              >
                {t.variable}
              </code>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-primary)' }}>{t.value}</span>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{t.px}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <div
                  style={{
                    height: 24,
                    width: `var(${t.variable})`,
                    background: 'var(--accent)',
                    borderRadius: 2,
                    flexShrink: 0,
                    minWidth: 2,
                  }}
                  aria-hidden="true"
                />
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{t.usage}</span>
              </div>
            </div>
          ))}
        </div>
      </TokenSection>

      <TokenSection
        title="Tailwind Usage"
        description="Tailwind spacing utilities map directly to these tokens."
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
            gap: '0.75rem',
          }}
        >
          {spacingTokens.map((t) => {
            const key = t.variable.replace('--space-', '');
            return (
              <div
                key={t.variable}
                style={{
                  background: 'var(--surface-primary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '0.875rem',
                }}
              >
                <code style={{ fontSize: '0.8rem', color: 'var(--accent-text)', display: 'block', marginBottom: '0.25rem' }}>
                  p-{key} / gap-{key}
                </code>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-sans)' }}>
                  → {t.value} ({t.px})
                </span>
              </div>
            );
          })}
        </div>
      </TokenSection>
    </PageWrapper>
  );
}
