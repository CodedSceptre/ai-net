import type { TestRunnerConfig } from '@storybook/test-runner'
import { getStoryContext } from '@storybook/test-runner'
import { checkA11y, configureAxe, injectAxe } from 'axe-playwright'

/**
 * Storybook Test Runner configuration with automated axe-core WCAG 2.1 AA audits.
 *
 * Every story is audited after render; any WCAG 2.1 Level A/AA violation fails
 * the test run and prints a detailed HTML/selector report to CI logs.
 */
const config: TestRunnerConfig = {
  async preVisit(page) {
    await injectAxe(page)
  },
  async postVisit(page, context) {
    const storyContext = await getStoryContext(page, context)
    const a11yParams = storyContext.parameters?.a11y

    if (a11yParams?.disable) {
      return
    }

    await configureAxe(page, {
      rules: a11yParams?.config?.rules ?? [],
    })

    const element = a11yParams?.element ?? '#storybook-root'
    await checkA11y(
      page,
      element,
      {
        detailedReport: true,
        detailedReportOptions: {
          html: true,
        },
        axeOptions: {
          runOnly: {
            type: 'tag',
            values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
          },
          ...(a11yParams?.options ?? {}),
        },
      },
      false,
      'v2',
    )
  },
}

export default config
