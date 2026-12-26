import React from 'react';
import { PageWrapper, TokenSection } from './TokenLayout';

interface SwatchProps {
  variable: string;
  label: string;
  usage: string;
}

function Swatch({ variable, label, usage }: SwatchProps) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.875rem',
        padding: '0.5rem 0',
        borderBottom: '1px solid var(--border-subtle)',
      }}
    >
      <div
        style={{
          width: 44,
          height: 44,
          borderRadius: 'var(--radius-md)',
          background: `var(${variable})`,
          border: '1px solid var(--border-muted)',
          flexShrink: 0,
          boxShadow: 'var(--shadow-sm)',
        }}
        aria-label={label}
      />
      <div style={{ flex: 1, minWidth: 0 }}>
        <code
          style={{
            display: 'block',
            fontSize: '0.78rem',
            color: 'var(--accent-text)',
            background: 'var(--accent-surface-muted)',
            padding: '0.15rem 0.4rem',
            borderRadius: 'var(--radius-sm)',
            marginBottom: '0.2rem',
            width: 'fit-content',
          }}
        >
          {variable}
        </code>
        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-sans)' }}>
          {usage}
        </span>
      </div>
    </div>
  );
}

function SwatchGrid({ tokens }: { tokens: SwatchProps[] }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
        gap: '0 2rem',
      }}
    >
      {tokens.map((t) => (
        <Swatch key={t.variable} {...t} />
      ))}
    </div>
  );
}

const surfaceTokens: SwatchProps[] = [
  { variable: '--surface-canvas', label: 'Surface canvas', usage: 'Page/app root background' },
  { variable: '--surface-primary', label: 'Surface primary', usage: 'Main panel and card background' },
  { variable: '--surface-secondary', label: 'Surface secondary', usage: 'Alternate section background' },
  { variable: '--surface-raised', label: 'Surface raised', usage: 'Raised panels, dropdowns' },
  { variable: '--surface-elevated', label: 'Surface elevated', usage: 'Modals, dialogs, toasts' },
  { variable: '--surface-muted', label: 'Surface muted', usage: 'Disabled surface, divider fill' },
  { variable: '--surface-overlay', label: 'Surface overlay', usage: 'Overlay panel with blur' },
  { variable: '--surface-glass', label: 'Surface glass', usage: 'Frosted-glass card surface' },
  { variable: '--surface-hover', label: 'Surface hover', usage: 'Row/item hover highlight' },
];

const textTokens: SwatchProps[] = [
  { variable: '--text-primary', label: 'Text primary', usage: 'Body copy, headings' },
  { variable: '--text-secondary', label: 'Text secondary', usage: 'Labels, captions, helper text' },
  { variable: '--text-muted', label: 'Text muted', usage: 'Timestamps, metadata, placeholders' },
  { variable: '--text-subtle', label: 'Text subtle', usage: 'De-emphasised, decorative text' },
  { variable: '--text-disabled', label: 'Text disabled', usage: 'Disabled control labels' },
  { variable: '--text-inverse', label: 'Text inverse', usage: 'Text on filled accent/dark backgrounds' },
];

const borderTokens: SwatchProps[] = [
  { variable: '--border-primary', label: 'Border primary', usage: 'Input, panel, table borders' },
  { variable: '--border-subtle', label: 'Border subtle', usage: 'Dividers, row separators' },
  { variable: '--border-muted', label: 'Border muted', usage: 'Low-contrast hairline borders' },
  { variable: '--border-strong', label: 'Border strong', usage: 'Focus rings, selected borders' },
];

const accentTokens: SwatchProps[] = [
  { variable: '--accent', label: 'Accent', usage: 'Primary actions, links, highlights' },
  { variable: '--accent-hover', label: 'Accent hover', usage: 'Accent on pointer hover' },
  { variable: '--accent-info', label: 'Accent info', usage: 'Info state, cyan highlight' },
  { variable: '--accent-secondary', label: 'Accent secondary', usage: 'Secondary CTAs, indigo family' },
  { variable: '--accent-text', label: 'Accent text', usage: 'Coloured text on dark surface' },
  { variable: '--accent-text-strong', label: 'Accent text strong', usage: 'High-emphasis accent text' },
  { variable: '--accent-surface', label: 'Accent surface', usage: 'Tinted badge/chip background' },
  { variable: '--accent-border', label: 'Accent border', usage: 'Badge/chip border' },
];

const statusTokens: SwatchProps[] = [
  { variable: '--status-success', label: 'Status success', usage: 'Completed, confirmed states' },
  { variable: '--status-success-surface', label: 'Status success surface', usage: 'Success alert/badge bg' },
  { variable: '--status-success-border', label: 'Status success border', usage: 'Success alert border' },
  { variable: '--status-success-text', label: 'Status success text', usage: 'Success text on surface' },
  { variable: '--status-warning', label: 'Status warning', usage: 'Pending, in-progress states' },
  { variable: '--status-warning-surface', label: 'Status warning surface', usage: 'Warning alert/badge bg' },
  { variable: '--status-warning-border', label: 'Status warning border', usage: 'Warning alert border' },
  { variable: '--status-warning-text', label: 'Status warning text', usage: 'Warning text on surface' },
  { variable: '--status-danger', label: 'Status danger', usage: 'Error, failed, destructive states' },
  { variable: '--status-danger-surface', label: 'Status danger surface', usage: 'Error alert/badge bg' },
  { variable: '--status-danger-border', label: 'Status danger border', usage: 'Error alert border' },
  { variable: '--status-danger-text', label: 'Status danger text', usage: 'Error text on surface' },
];

const whiteAlphaTokens: SwatchProps[] = [
  { variable: '--white-alpha-04', label: 'White alpha 4%', usage: 'Subtle hover tint on dark' },
  { variable: '--white-alpha-08', label: 'White alpha 8%', usage: 'Soft border on dark surface' },
  { variable: '--white-alpha-12', label: 'White alpha 12%', usage: 'Medium overlay tint' },
  { variable: '--white-alpha-20', label: 'White alpha 20%', usage: 'Prominent tint / scrim' },
  { variable: '--white-alpha-30', label: 'White alpha 30%', usage: 'Strong overlay or separator' },
];

const gradientTokens: SwatchProps[] = [
  { variable: '--gradient-primary', label: 'Gradient primary', usage: 'Primary CTA gradient, hero text' },
  { variable: '--gradient-accent', label: 'Gradient accent', usage: 'Accent fill, visual decoration' },
];

export function ColorPalette() {
  return (
    <PageWrapper>
      <TokenSection
        title="Surface"
        description="Background and layer tokens. Use these in order of visual depth: canvas → primary → secondary → raised → elevated."
      >
        <SwatchGrid tokens={surfaceTokens} />
      </TokenSection>

      <TokenSection
        title="Text"
        description="Typographic colour tokens. Never use raw hex values for text; always pick the nearest semantic token."
      >
        <SwatchGrid tokens={textTokens} />
      </TokenSection>

      <TokenSection
        title="Border"
        description="Stroke and divider tokens. Pair subtler borders with lighter surfaces."
      >
        <SwatchGrid tokens={borderTokens} />
      </TokenSection>

      <TokenSection
        title="Accent"
        description="Brand accent and info colour family. Used for interactive states, focus rings, badges, and selected items."
      >
        <SwatchGrid tokens={accentTokens} />
      </TokenSection>

      <TokenSection
        title="Status"
        description="Semantic status colours for success, warning, and danger states. Each has base, surface, border, and text variants."
      >
        <SwatchGrid tokens={statusTokens} />
      </TokenSection>

      <TokenSection
        title="White Alpha"
        description="Translucent white overlays for dark-mode hover states, borders, and tinted surfaces."
      >
        <SwatchGrid tokens={whiteAlphaTokens} />
      </TokenSection>

      <TokenSection
        title="Gradients"
        description="Gradient tokens for primary CTAs and decorative fills. Rendered here as gradient swatches."
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '0 2rem' }}>
          {gradientTokens.map((t) => (
            <div
              key={t.variable}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.875rem',
                padding: '0.5rem 0',
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 'var(--radius-md)',
                  background: `var(${t.variable})`,
                  border: '1px solid var(--border-muted)',
                  flexShrink: 0,
                  boxShadow: 'var(--shadow-sm)',
                }}
                aria-label={t.label}
              />
              <div style={{ flex: 1 }}>
                <code
                  style={{
                    display: 'block',
                    fontSize: '0.78rem',
                    color: 'var(--accent-text)',
                    background: 'var(--accent-surface-muted)',
                    padding: '0.15rem 0.4rem',
                    borderRadius: 'var(--radius-sm)',
                    marginBottom: '0.2rem',
                    width: 'fit-content',
                  }}
                >
                  {t.variable}
                </code>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-sans)' }}>
                  {t.usage}
                </span>
              </div>
            </div>
          ))}
        </div>
      </TokenSection>
    </PageWrapper>
  );
}
