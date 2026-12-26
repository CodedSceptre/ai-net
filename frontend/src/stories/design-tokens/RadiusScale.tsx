import React from 'react';
import { PageWrapper, TokenSection } from './TokenLayout';

interface RadiusTokenProps {
  variable: string;
  value: string;
  tailwind: string;
  usage: string;
}

const radiusTokens: RadiusTokenProps[] = [
  { variable: '--radius-sm', value: '0.25rem (4px)', tailwind: 'rounded-sm', usage: 'Tags, inline chips, tight elements' },
  { variable: '--radius-md', value: '0.375rem (6px)', tailwind: 'rounded-md', usage: 'Inputs, selects, small buttons' },
  { variable: '--radius-lg', value: '0.5rem (8px)', tailwind: 'rounded-lg', usage: 'Cards, panels, dropdowns' },
  { variable: '--radius-xl', value: '0.75rem (12px)', tailwind: 'rounded-xl', usage: 'Large cards, modals' },
  { variable: '--radius-2xl', value: '1rem (16px)', tailwind: 'rounded-2xl', usage: 'Sheet overlays, prominent cards' },
  { variable: '--radius-pill', value: '9999px', tailwind: 'rounded-full', usage: 'Badges, pill buttons, toggles' },
  { variable: '--radius-round', value: '50%', tailwind: '(custom)', usage: 'Avatar circles, circular icons' },
];

export function RadiusScale() {
  return (
    <PageWrapper>
      <TokenSection
        title="Border Radius Scale"
        description="Use only these radius tokens in components. Avoid one-off arbitrary radii. Prefer rounded-lg or rounded-xl for cards and modals."
      >
        <div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '72px 200px 100px 1fr 1fr',
              padding: '0.5rem 0',
              borderBottom: '1px solid var(--border-primary)',
              fontFamily: 'var(--font-sans)',
            }}
          >
            {['Preview', 'Token', 'Value', 'Tailwind', 'Usage'].map((h) => (
              <span
                key={h}
                style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}
              >
                {h}
              </span>
            ))}
          </div>

          {radiusTokens.map((t) => (
            <div
              key={t.variable}
              style={{
                display: 'grid',
                gridTemplateColumns: '72px 200px 100px 1fr 1fr',
                alignItems: 'center',
                padding: '0.75rem 0',
                borderBottom: '1px solid var(--border-subtle)',
                gap: '0.75rem',
                fontFamily: 'var(--font-sans)',
              }}
            >
              <div
                style={{
                  width: 48,
                  height: 36,
                  background: 'var(--accent-surface)',
                  border: '1px solid var(--accent-border)',
                  borderRadius: `var(${t.variable})`,
                }}
                aria-label={`Radius preview: ${t.variable}`}
              />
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
              <code style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{t.tailwind}</code>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{t.usage}</span>
            </div>
          ))}
        </div>
      </TokenSection>
    </PageWrapper>
  );
}
