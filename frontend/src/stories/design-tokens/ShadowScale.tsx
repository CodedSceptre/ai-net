import React from 'react';
import { PageWrapper, TokenSection } from './TokenLayout';

interface ShadowTokenProps {
  variable: string;
  tailwind?: string;
  usage: string;
}

const shadowTokens: ShadowTokenProps[] = [
  { variable: '--shadow-sm', tailwind: 'shadow-sm', usage: 'Cards, raised elements' },
  { variable: '--shadow-md', tailwind: 'shadow-md', usage: 'Dropdowns, popovers' },
  { variable: '--shadow-lg', tailwind: 'shadow-lg', usage: 'Modals, bottom sheets' },
  { variable: '--shadow-popover', tailwind: 'shadow-popover', usage: 'Command palettes, context menus' },
  { variable: '--focus-ring', tailwind: 'shadow-focus', usage: 'Keyboard focus indicator on interactive elements' },
];

const glowTokens: ShadowTokenProps[] = [
  { variable: '--info-glow', tailwind: 'shadow-info-glow', usage: 'Info/cyan accent glow on icons or borders' },
  { variable: '--info-glow-subtle', tailwind: 'shadow-info-glow-subtle', usage: 'Soft info glow, decorative' },
  { variable: '--info-glow-strong', tailwind: 'shadow-info-glow-strong', usage: 'Strong info glow, active/selected indicator' },
  { variable: '--glow-success', tailwind: 'shadow-success-glow', usage: 'Success state glow' },
  { variable: '--glow-danger', tailwind: 'shadow-danger-glow', usage: 'Danger/error state glow' },
];

function ShadowCard({ variable, tailwind, usage }: ShadowTokenProps) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '1.25rem',
        padding: '1rem 0',
        borderBottom: '1px solid var(--border-subtle)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      <div
        style={{
          width: 72,
          height: 48,
          background: 'var(--surface-raised)',
          borderRadius: 'var(--radius-lg)',
          boxShadow: `var(${variable})`,
          flexShrink: 0,
        }}
        aria-label={`Shadow preview: ${variable}`}
      />
      <div style={{ flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.3rem', flexWrap: 'wrap' }}>
          <code
            style={{
              fontSize: '0.78rem',
              color: 'var(--accent-text)',
              background: 'var(--accent-surface-muted)',
              padding: '0.15rem 0.4rem',
              borderRadius: 'var(--radius-sm)',
            }}
          >
            {variable}
          </code>
          {tailwind && (
            <code
              style={{
                fontSize: '0.75rem',
                color: 'var(--text-secondary)',
                background: 'var(--surface-raised)',
                border: '1px solid var(--border-subtle)',
                padding: '0.1rem 0.4rem',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              {tailwind}
            </code>
          )}
        </div>
        <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{usage}</span>
      </div>
    </div>
  );
}

export function ShadowScale() {
  return (
    <PageWrapper>
      <TokenSection
        title="Elevation Shadows"
        description="Shadow tokens encode depth. Use them in ascending order as elements stack. Never add raw rgba() box-shadows in component CSS."
      >
        {shadowTokens.map((t) => (
          <ShadowCard key={t.variable} {...t} />
        ))}
      </TokenSection>

      <TokenSection
        title="Glow Effects"
        description="Glow tokens are status-coloured shadows used for active badges, borders, and decorative highlights. Only apply to intentionally glowing elements."
      >
        {glowTokens.map((t) => (
          <div
            key={t.variable}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '1.25rem',
              padding: '1rem 0',
              borderBottom: '1px solid var(--border-subtle)',
              fontFamily: 'var(--font-sans)',
            }}
          >
            <div
              style={{
                width: 72,
                height: 48,
                background: 'var(--surface-raised)',
                borderRadius: 'var(--radius-lg)',
                boxShadow: `var(${t.variable})`,
                flexShrink: 0,
                border: '1px solid var(--border-muted)',
              }}
              aria-label={`Glow preview: ${t.variable}`}
            />
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.3rem', flexWrap: 'wrap' }}>
                <code
                  style={{
                    fontSize: '0.78rem',
                    color: 'var(--accent-text)',
                    background: 'var(--accent-surface-muted)',
                    padding: '0.15rem 0.4rem',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  {t.variable}
                </code>
                {t.tailwind && (
                  <code
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--text-secondary)',
                      background: 'var(--surface-raised)',
                      border: '1px solid var(--border-subtle)',
                      padding: '0.1rem 0.4rem',
                      borderRadius: 'var(--radius-sm)',
                    }}
                  >
                    {t.tailwind}
                  </code>
                )}
              </div>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{t.usage}</span>
            </div>
          </div>
        ))}
      </TokenSection>
    </PageWrapper>
  );
}
