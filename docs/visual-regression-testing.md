# Frontend Visual Regression Testing

This document describes the Playwright-based visual regression suite that guards the frontend's core UI pages against unintentional CSS, layout, and rendering regressions.

---

## Overview

The suite lives at `frontend/tests/visual/` and is driven by `frontend/playwright.visual.config.ts`, separate from the functional E2E suite (`frontend/playwright.config.ts`). Screenshot baselines are tied to a single browser engine and Linux rendering stack, so the visual suite runs on Chromium across two viewports:

- **Desktop**: `1280 × 800` (`desktop` project)
- **Mobile**: `390 × 844` (`mobile` project)

### Covered Core UI Pages

| Page / Surface | Route | Spec file | Baseline image |
| --- | --- | --- | --- |
| **LandingPage** | `/` | `frontend/tests/visual/landing.spec.ts` | `landing.png` |
| **Dashboard** | `/dashboard` | `frontend/tests/visual/dashboard.spec.ts` | `dashboard.png` |
| **AgentsPage** | `/agents` | `frontend/tests/visual/agents.spec.ts` | `agents.png` |
| **TaskDetailPage** | `/tasks/:id` | `frontend/tests/visual/task-detail.spec.ts` | `task-detail.png` |
| **WalletPage** | `/wallet` | `frontend/tests/visual/wallet.spec.ts` | `wallet.png` |
| AgentDetailPage | `/agents/:id` | `frontend/tests/visual/agent-detail.spec.ts` | `agent-detail.png` |
| PaymentsPage | `/payments` | `frontend/tests/visual/payments.spec.ts` | `payments.png` |

Committed baseline images live under `frontend/tests/visual/baselines/`:

```text
frontend/tests/visual/baselines/
├── desktop/
│   ├── landing.png
│   ├── dashboard.png
│   ├── agents.png
│   ├── task-detail.png
│   ├── wallet.png
│   ├── agent-detail.png
│   └── payments.png
└── mobile/
    ├── landing.png
    ├── dashboard.png
    ├── agents.png
    ├── task-detail.png
    ├── wallet.png
    ├── agent-detail.png
    └── payments.png
```

### Pixel-Diff Threshold

The visual config enforces `maxDiffPixelRatio: 0.001` (`0.1%`) with `animations: 'disabled'` and `fullPage: true` in `frontend/playwright.visual.config.ts`. To adjust the tolerance globally or per spec, edit `expect.toHaveScreenshot.maxDiffPixelRatio` in `frontend/playwright.visual.config.ts`.

---

## How It Works

The shared fixture in `frontend/tests/visual/fixtures/test.ts`:

- Pins the browser clock (`2026-08-20T10:06:00Z`) and locale (`en-US`, `UTC`) for deterministic timestamps and relative time strings.
- Seeds `localStorage` (`wallet_pubkey`, `walletAddress`, `wallet_connection_method`, `wallet_wizard_completed`, `ai-net-visual-fixtures`) before first paint so `ProtectedRoute` pages render deterministically without redirecting.
- Intercepts API and Horizon calls via MSW (`frontend/tests/visual/fixtures/handlers.ts`) and stubs WebSockets so live status chips settle cleanly.
- Forces `reducedMotion: 'reduce'` and waits for `document.fonts.ready` before taking full-page screenshots.

---

## Running Locally

From the **repository root**:

```bash
npm run test:visual
```

Or from `frontend/`:

```bash
cd frontend
npm run test:visual
```

This starts the Vite dev server on port `5173` (or reuses an existing server if `PLAYWRIGHT_BASE_URL` is set) and compares rendered screenshots against `frontend/tests/visual/baselines/{desktop,mobile}/*.png`.

To inspect diffs locally, open `frontend/playwright-report-visual/index.html`.

---

## Updating Baselines (`--update-snapshots`)

When an intentional UI change makes existing baselines stale, pass `--update-snapshots` to regenerate the PNGs under `frontend/tests/visual/baselines/`:

### 1. Update via root or frontend npm scripts

```bash
# From the repository root
npm run test:visual -- --update-snapshots

# Or using the shorthand script
npm run test:visual:update

# Or from frontend/
cd frontend && npx playwright test --config=playwright.visual.config.ts --update-snapshots
```

### 2. Update via Docker (recommended — guaranteed to match CI)

Because font rendering and sub-pixel anti-aliasing vary across operating systems, regenerate production baselines inside the pinned Playwright Linux container used by CI:

```bash
docker run --rm \
  -v "$(pwd):/work" \
  -w /work/frontend \
  -e TZ=UTC \
  mcr.microsoft.com/playwright:v1.61.0-noble \
  bash -c "npm ci && npm run test:visual -- --update-snapshots"
```

Keep the container tag synchronized with the `frontend-visual` job in `.github/workflows/ci.yml`.

### 3. Review and commit updated baselines

```bash
git add frontend/tests/visual/baselines/
git commit -m "test(frontend): update visual regression baselines"
```

---

## CI Integration

The `frontend-visual` (`frontend-visual-regression`) job in `.github/workflows/ci.yml`:

1. Triggers automatically on pull requests touching `frontend/**` (via the `changes` path-filter job) and on pushes to `main`.
2. Runs inside the pinned `mcr.microsoft.com/playwright:v1.61.0-noble` container.
3. Executes `npm run test:visual` against the committed images in `frontend/tests/visual/baselines/`.
4. Uploads the interactive Playwright HTML report (`frontend/playwright-report-visual/`) as the `playwright-visual-report` artifact on every run so reviewers can inspect expected/actual/diff images side-by-side.
5. On same-repository PRs labeled `update-snapshots`, regenerates and commits updated baselines automatically via `commit-visual-baselines`. On fork PRs, download the `visual-baselines` artifact from the Actions run and commit the reviewed PNGs into `frontend/tests/visual/baselines/`.

The job runs with `continue-on-error: true` so visual diffs are surfaced in PR checks and artifacts without blocking unrelated merges while baselines are reviewed.

---

## Adding a New Page Baseline

1. Add a new `test.describe` block in `all-surfaces.visual.spec.ts` following the existing pattern.
2. Run `npm run test:visual:update` (via Docker on Linux) to generate initial baselines.
3. Commit the new baseline PNGs.
4. Update the table in this document.

---

## Storybook Accessibility Testing (WCAG 2.1 AA)

Component-level accessibility audits are integrated directly into Storybook via `@storybook/addon-a11y` and `@storybook/test-runner` (`axe-playwright`):

- **Addon configuration**: `frontend/.storybook/main.ts` registers `@storybook/addon-a11y`.
- **WCAG 2.1 AA rule set & failure gate**: `frontend/.storybook/preview.ts` sets `parameters.a11y.test = 'error'` with axe-core tags `['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']` so violations fail Storybook interaction tests.
- **Automated runner**: `frontend/.storybook/test-runner.ts` injects axe-core on every story render and fails the run on any WCAG 2.1 AA violation with detailed selector and HTML diagnostics.
- **Story documentation**: Known non-critical limitations and remediated issues are documented inside each story's `parameters.docs.description.component` with direct links to W3C WCAG 2.1 success criteria.
- **CI enforcement**: `.github/workflows/storybook.yml` builds Storybook and executes `npm --prefix frontend run test-storybook:ci` on pull requests touching `frontend/**` and pushes to `main`, reporting accessibility violations as errors.

### Running Storybook accessibility tests locally

```bash
cd frontend
npm run build-storybook
npm run test-storybook:ci
```
