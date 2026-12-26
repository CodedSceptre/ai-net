# Frontend Architecture & Component Conventions

This document defines the folder structure, naming rules, state management
patterns, and conventions for the ai-net frontend.

---

## Folder Structure

```
frontend/src/
├── components/          # Reusable UI components
│   ├── common/          # Generic, domain-agnostic (Toast, Skeleton, ErrorBoundary)
│   ├── layout/          # App shell, navigation, sidebar
│   ├── landing/         # Public landing page components
│   ├── dashboard/       # Dashboard widgets (KPI cards, tables, charts)
│   ├── tasks/           # Task-related UI (filter, timeline, comparison)
│   ├── notifications/   # Notification center and items
│   └── wallet/          # Wallet wizard, transaction table, charts
├── context/             # React Context providers (Wallet, Theme, Toast, Notifications)
├── hooks/               # Custom React hooks (useWallet, useTheme, useTaskWebSocket, etc.)
├── i18n/                # Internationalization config and locale JSON files
│   └── locales/         # en.json, zh.json, etc.
├── mocks/               # MSW mock handlers for development/testing
├── pages/               # Route-level page components
│   └── tasks/           # Task sub-pages (NewTaskPage, TaskHistoryPage)
├── schemas/             # Zod validation schemas (wallet, task)
├── types/               # TypeScript type definitions (agent, api, notification)
└── utils/               # Pure utility functions (format, time, agentRegistry)
```

---

## Naming Rules

### Files

| Kind | Pattern | Example |
|------|---------|---------|
| Component | `PascalCase.tsx` | `AgentCard.tsx`, `TaskFilterBar.tsx` |
| CSS Module | `PascalCase.module.css` | `AgentCard.module.css` |
| Plain CSS | `PascalCase.css` | `Toast.css` |
| Hook | `camelCase.ts` (prefix `use`) | `useWallet.ts`, `useTaskWebSocket.ts` |
| Type | `camelCase.ts` | `agent.ts`, `api.ts` |
| Schema | `camelCase.ts` | `wallet.ts`, `task.ts` |
| Utility | `camelCase.ts` | `format.ts`, `time.ts` |
| Test | `*.test.ts` / `*.test.tsx` | `useNodeState.test.ts` |
| i18n test | `*.i18n.test.tsx` | `RecentTasksTable.i18n.test.tsx` |

### Components

- **One component per file.** File name matches the default export.
- **Named exports** for types/interfaces (`AgentData`, `AgentCardProps`).
- **No default export for hooks or utilities** — use named exports.
- **Co-locate tests** next to the component: `AgentCard.tsx` → `AgentCard.test.tsx`.

### CSS

- **CSS Modules** for component-scoped styles (`.module.css`).
- **Plain CSS** only for global resets or third-party overrides.
- Use Tailwind utility classes inline when possible; CSS Modules for complex
  animations or pseudo-elements.

---

## State Management

### React Context (Global State)

Used for cross-cutting concerns that many components need:

| Context | Purpose |
|---------|---------|
| `WalletContext` | Stellar wallet connection, signing, balance |
| `ThemeContext` | Dark/light mode toggle |
| `ToastContext` | Global toast notifications |
| `NotificationContext` | In-app notification feed |

### Custom Hooks (Component State)

Data fetching and component-local state live in custom hooks:

| Hook | Purpose |
|------|---------|
| `useWallet` | Wallet connection and signing |
| `useWalletBalance` | Balance polling |
| `useTaskWebSocket` | Real-time task status via WS |
| `useAgentRegistry` | Agent discovery and registration |
| `useTaskSubmit` | Task submission flow |
| `useNotifications` | Notification polling |
| `useTheme` | Theme preference persistence |
| `useNetworkStats` | Network health metrics |

### Rules

1. **No Redux or Zustand.** Context + hooks is the pattern.
2. **Lift state up** only when two sibling components need the same data.
3. **Prefer colocation** — keep state close to where it's used.
4. **Memoize expensive computations** with `useMemo`/`useCallback`.

---

## Adding New Components

1. Create `ComponentName.tsx` in the appropriate `components/<category>/` folder.
2. Create `ComponentName.module.css` if custom styles are needed.
3. Create `ComponentName.test.tsx` for unit tests.
4. Export the component as default from the file.
5. Use the `PascalCase` naming convention.

## Adding New Pages

1. Create `PageName.tsx` in `pages/` (or `pages/<section>/` for sub-pages).
2. Create `PageName.module.css` if needed.
3. Add the route in `App.tsx`.
4. Add i18n keys in `i18n/locales/en.json` (and other locales).

## Adding New Hooks

1. Create `useHookName.ts` in `hooks/`.
2. Create `useHookName.test.ts` for unit tests.
3. Export as a named export.
4. Prefix with `use`.

---

## Verification

Before submitting changes:

```bash
cd frontend
npm run lint
npm run build
```

Lint catches naming violations (unused imports, type issues). Build verifies
the full bundle compiles without errors.

---

## Error Handling

The frontend isolates failures instead of blank-screening the whole app, and it
reports every uncaught error to Sentry.

### Reporting pipeline (`src/services/sentry.ts`)

- `initSentry()` runs once in `src/main.tsx` before the first render. It reads
  `VITE_SENTRY_DSN` and, when configured, initialises `@sentry/react` with
  `VITE_SENTRY_TRACES_SAMPLE_RATE` (default `0.1`). Without a DSN — or when the
  optional SDK package is absent — it installs a no-op adapter so the app keeps
  working in local and offline environments.
- `captureException(error, { componentStack?, label?, extra? })` is the single
  funnel used by boundaries and global handlers; it returns the Sentry event ID
  (or a local fallback) for display in the fallback UI.
- `installGlobalErrorHandlers()` also runs from `main.tsx`: it forwards
  `window.onerror` (`error` event with filename/lineno/colno extras) and
  `unhandledrejection` events through the same funnel, and is idempotent so
  StrictMode double-invocation is safe.

### Boundary hierarchy

1. **Root boundary**: `App` wraps the router outlet subtree in
   `<ErrorBoundary label="App root">`, so provider/router crashes still render a
   friendly fallback instead of a blank document.
2. **Route boundaries**: every routed page element is wrapped in
   `<RouteErrorBoundary label="…">`, so a crash on `/payments` leaves the
   navigation shell and every other route usable.
3. **Feature boundaries**: reusable widgets may additionally use
   `FeatureErrorBoundary` for finer-grained isolation.

### Fallback contract (`src/components/common/ErrorBoundary.tsx`)

- Human-readable "Something went wrong" heading and body copy inside a
  `role="alert"` region.
- The Sentry event ID (or a local fallback) is rendered for support handoff.
- Recovery actions: **Reload page** (calls `window.location.reload()`), **Try
  again** (resets boundary state so the subtree re-renders), and a **Return to
  Dashboard** link.
- `componentDidCatch` reports the error with its component stack and the
  boundary label; a `fallback` prop replaces the default UI for widget-level
  boundaries.

### Environment variables

| Variable | Purpose | Default |
|----------|---------|---------|
| `VITE_SENTRY_DSN` | Sentry project DSN; empty disables reporting | empty |
| `VITE_SENTRY_TRACES_SAMPLE_RATE` | Performance trace sampling fraction | `0.1` |

Both are documented in the repository `.env.example`.

---

## Design Token System

All visual constants are defined as CSS custom properties in
`frontend/src/styles/tokens.css` and mirrored as TypeScript constants in
`frontend/src/styles/tokens.ts`. **Never hard-code colors, spacing, radii,
font sizes, or shadows** — always use a token.

### Token categories

| Category | CSS prefix | TS export prefix | Example |
|----------|-----------|-----------------|---------|
| Color — primary/secondary | `--accent`, `--surface-*` | `COLOR_*` | `var(--accent)` / `COLOR_PRIMARY` |
| Color — text | `--text-*` | `COLOR_TEXT_*` | `var(--text-primary)` |
| Color — border | `--border-*` | `COLOR_BORDER` | `var(--border-primary)` |
| Color — status | `--status-success/warning/danger/info` | `COLOR_STATUS_*` | `var(--status-success)` |
| Typography — font family | `--font-sans`, `--font-mono` | `FONT_SANS`, `FONT_MONO` | `var(--font-sans)` |
| Typography — font size | `--text-xs` … `--text-4xl` | `TEXT_XS` … `TEXT_4XL` | `var(--text-sm)` |
| Typography — font weight | `--font-weight-normal` … `--font-weight-bold` | `FONT_WEIGHT.*` | `FONT_WEIGHT.semibold` |
| Typography — line height | `--leading-tight` … `--leading-loose` | `LEADING_*` | `var(--leading-normal)` |
| Spacing (4 px grid) | `--space-1` … `--space-24` | `SPACE_1` … `SPACE_24` | `var(--space-4)` (= 16 px) |
| Border radius | `--radius-sm` … `--radius-full` | `RADIUS_*` | `var(--radius-md)` |
| Shadow | `--shadow-sm` … `--shadow-xl` | `SHADOW_*` | `var(--shadow-md)` |
| Breakpoints | `--breakpoint-sm` … `--breakpoint-2xl` | `BREAKPOINTS.*` | `BREAKPOINTS.lg` (= 1024) |

### Using tokens in CSS

```css
/* ✅ correct */
.card {
  background: var(--surface-raised);
  padding: var(--space-4);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  color: var(--text-primary);
}

/* ❌ never hard-code */
.card {
  background: #1a1f2e;
  padding: 16px;
  border-radius: 8px;
}
```

### Using tokens in TypeScript / JS

```ts
import { COLOR_STATUS_SUCCESS, SHADOW_MD, BREAKPOINTS, TEXT_SIZE_PX } from '../styles/tokens';

// recharts, canvas, jsPDF — places where CSS vars don't work
<Line stroke={COLOR_STATUS_SUCCESS} />

// media queries in JS
const isDesktop = window.matchMedia(`(min-width: ${BREAKPOINTS.lg}px)`).matches;

// raw pixel sizes for PDF generation
doc.setFontSize(TEXT_SIZE_PX.sm);  // 14
```

### Dark / light mode

Tokens are defined on `:root, .theme-dark, [data-theme="dark"]` for the dark
default. Light overrides live in `.theme-light, [data-theme="light"]`.
The `ThemeContext` applies the appropriate class to `<html>`.

Both the class-based (`.theme-*`) and attribute-based (`[data-theme="*"]`)
selectors are supported so third-party tools that set `data-theme` work
automatically.
