import React from 'react';
import { PageWrapper, TokenSection } from './TokenLayout';

interface TypeSampleProps {
  size: string;
  weight: number;
  label: string;
  tailwind: string;
  usage: string;
}

const typeSamples: TypeSampleProps[] = [
  { size: '2rem', weight: 700, label: 'Display / 2xl', tailwind: 'text-2xl font-bold', usage: 'Page hero headings' },
  { size: '1.5rem', weight: 700, label: 'Heading 1 / xl', tailwind: 'text-xl font-bold', usage: 'Section headings' },
  { size: '1.25rem', weight: 600, label: 'Heading 2 / lg', tailwind: 'text-lg font-semibold', usage: 'Panel, card headings' },
  { size: '1.125rem', weight: 600, label: 'Heading 3 / base+', tailwind: 'text-[1.125rem] font-semibold', usage: 'Sub-section labels' },
  { size: '1rem', weight: 400, label: 'Body / base', tailwind: 'text-base', usage: 'Primary body copy' },
  { size: '0.875rem', weight: 400, label: 'Body sm / sm', tailwind: 'text-sm', usage: 'Secondary body, descriptions' },
  { size: '0.8rem', weight: 400, label: 'Caption / xs', tailwind: 'text-xs', usage: 'Timestamps, metadata, labels' },
  { size: '0.75rem', weight: 500, label: 'Label / xs medium', tailwind: 'text-xs font-medium', usage: 'Badge text, table headers' },
];

const fontToken = {
  variable: '--font-sans',
  value: "'Outfit', 'Inter', -apple-system, system-ui, sans-serif",
  usage: 'All UI text. Applied via Tailwind font-sans.',
};

export function TypographyScale() {
  return (
    <PageWrapper>
      <TokenSection
        title="Font Family"
        description="A single sans-serif stack is defined as a CSS token and mirrored to Tailwind's font-sans key."
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '1rem',
            padding: '1rem',
            background: 'var(--surface-primary)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-lg)',
          }}
        >
          <code
            style={{
              fontSize: '0.78rem',
              color: 'var(--accent-text)',
              background: 'var(--accent-surface-muted)',
              padding: '0.2rem 0.5rem',
              borderRadius: 'var(--radius-sm)',
              whiteSpace: 'nowrap',
            }}
          >
            {fontToken.variable}
          </code>
          <div>
            <span
              style={{
                fontSize: '1.25rem',
                fontFamily: 'Outfit, Inter, -apple-system, sans-serif',
                color: 'var(--text-primary)',
                display: 'block',
                marginBottom: '0.25rem',
              }}
            >
              Outfit / Inter
            </span>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-sans)' }}>
              {fontToken.usage}
            </span>
          </div>
        </div>
      </TokenSection>

      <TokenSection
        title="Type Scale"
        description="Recommended size/weight pairings. All sizes use the rem unit relative to 16px root. Tailwind class equivalents are shown for each."
      >
        <div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '200px 1fr 180px',
              padding: '0.5rem 0',
              borderBottom: '1px solid var(--border-primary)',
              fontFamily: 'var(--font-sans)',
            }}
          >
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Level</span>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Sample</span>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Usage</span>
          </div>

          {typeSamples.map((t) => (
            <div
              key={t.label}
              style={{
                display: 'grid',
                gridTemplateColumns: '200px 1fr 180px',
                alignItems: 'center',
                padding: '0.75rem 0',
                borderBottom: '1px solid var(--border-subtle)',
                gap: '1rem',
              }}
            >
              <div>
                <code
                  style={{
                    display: 'block',
                    fontSize: '0.75rem',
                    color: 'var(--accent-text)',
                    background: 'var(--accent-surface-muted)',
                    padding: '0.15rem 0.4rem',
                    borderRadius: 'var(--radius-sm)',
                    marginBottom: '0.25rem',
                    width: 'fit-content',
                    fontFamily: 'monospace',
                  }}
                >
                  {t.tailwind}
                </code>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-sans)' }}>
                  {t.size} / weight {t.weight}
                </span>
              </div>
              <span
                style={{
                  fontSize: t.size,
                  fontWeight: t.weight,
                  color: 'var(--text-primary)',
                  fontFamily: 'var(--font-sans)',
                  lineHeight: 1.3,
                }}
              >
                {t.label}
              </span>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-sans)' }}>
                {t.usage}
              </span>
            </div>
          ))}
        </div>
      </TokenSection>

      <TokenSection
        title="Text Colour Tokens in Context"
        description="How the text colour tokens look at body size with the current theme."
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {[
            { variable: '--text-primary', label: 'Primary — main body and headings' },
            { variable: '--text-secondary', label: 'Secondary — labels, captions, helper text' },
            { variable: '--text-muted', label: 'Muted — timestamps, metadata, placeholder text' },
            { variable: '--text-subtle', label: 'Subtle — de-emphasised, decorative text' },
            { variable: '--text-disabled', label: 'Disabled — inactive control label' },
          ].map((t) => (
            <div
              key={t.variable}
              style={{ display: 'flex', alignItems: 'center', gap: '1rem', padding: '0.5rem 0', borderBottom: '1px solid var(--border-subtle)' }}
            >
              <code
                style={{
                  fontSize: '0.75rem',
                  color: 'var(--accent-text)',
                  background: 'var(--accent-surface-muted)',
                  padding: '0.15rem 0.4rem',
                  borderRadius: 'var(--radius-sm)',
                  width: 180,
                  flexShrink: 0,
                }}
              >
                {t.variable}
              </code>
              <span style={{ fontSize: '0.95rem', color: `var(${t.variable})`, fontFamily: 'var(--font-sans)' }}>
                {t.label}
              </span>
            </div>
          ))}
        </div>
      </TokenSection>
    </PageWrapper>
  );
}
