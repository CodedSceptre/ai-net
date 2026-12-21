import React from 'react';

interface TokenSectionProps {
  title: string;
  description?: string;
  children: React.ReactNode;
}

export function TokenSection({ title, description, children }: TokenSectionProps) {
  return (
    <section
      style={{
        padding: '2rem',
        borderBottom: '1px solid var(--border-subtle)',
      }}
    >
      <h2
        style={{
          fontSize: '1.25rem',
          fontWeight: 600,
          color: 'var(--text-primary)',
          marginBottom: description ? '0.5rem' : '1.5rem',
          fontFamily: 'var(--font-sans)',
        }}
      >
        {title}
      </h2>
      {description && (
        <p
          style={{
            fontSize: '0.875rem',
            color: 'var(--text-secondary)',
            marginBottom: '1.5rem',
            fontFamily: 'var(--font-sans)',
            lineHeight: 1.6,
          }}
        >
          {description}
        </p>
      )}
      {children}
    </section>
  );
}

interface TokenRowProps {
  variable: string;
  usage: string;
  children: React.ReactNode;
}

export function TokenRow({ variable, usage, children }: TokenRowProps) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '48px 220px 1fr',
        alignItems: 'center',
        gap: '1rem',
        padding: '0.625rem 0',
        borderBottom: '1px solid var(--border-subtle)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {children}
      </div>
      <code
        style={{
          fontSize: '0.8rem',
          color: 'var(--accent-text)',
          background: 'var(--accent-surface-muted)',
          padding: '0.2rem 0.5rem',
          borderRadius: 'var(--radius-md)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {variable}
      </code>
      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{usage}</span>
    </div>
  );
}

export function PageWrapper({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        background: 'var(--surface-canvas)',
        color: 'var(--text-primary)',
        minHeight: '100vh',
        fontFamily: 'var(--font-sans)',
      }}
    >
      <div
        style={{
          borderBottom: '1px solid var(--border-subtle)',
          padding: '2rem',
          background: 'var(--surface-primary)',
        }}
      >
        <h1
          style={{
            fontSize: '1.75rem',
            fontWeight: 700,
            background: 'var(--gradient-primary)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            backgroundClip: 'text',
            marginBottom: '0.5rem',
          }}
        >
          Design Tokens
        </h1>
        <p style={{ fontSize: '0.95rem', color: 'var(--text-secondary)', maxWidth: '56rem' }}>
          All tokens are CSS custom properties defined in{' '}
          <code
            style={{
              fontSize: '0.85rem',
              background: 'var(--accent-surface-muted)',
              color: 'var(--accent-text)',
              padding: '0.1rem 0.4rem',
              borderRadius: 'var(--radius-sm)',
            }}
          >
            frontend/src/styles/tokens.css
          </code>
          . Dark-mode values are set on <code style={{ fontSize: '0.85rem', background: 'var(--accent-surface-muted)', color: 'var(--accent-text)', padding: '0.1rem 0.4rem', borderRadius: 'var(--radius-sm)' }}>:root, .theme-dark</code>; light overrides are in <code style={{ fontSize: '0.85rem', background: 'var(--accent-surface-muted)', color: 'var(--accent-text)', padding: '0.1rem 0.4rem', borderRadius: 'var(--radius-sm)' }}>.theme-light</code>. Use the{' '}
          <strong style={{ color: 'var(--text-primary)' }}>Theme</strong> toolbar toggle above to compare both modes side-by-side.
        </p>
      </div>
      {children}
    </div>
  );
}
