import { Suspense } from 'react'
import { definePreview } from '@storybook/react-vite'
import { I18nextProvider } from 'react-i18next'
import i18n from '../src/i18n'
import '../src/styles/global.css'

export default definePreview({
  addons: [],
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    backgrounds: {
      default: 'dark',
      options: {
        dark: { name: 'dark', value: '#0a0e14' },
        surface: { name: 'surface', value: '#11151d' },
        light: { name: 'light', value: '#ffffff' },
      },
    },
    layout: 'padded',
  },
  decorators: [
    (Story) => (
      <I18nextProvider i18n={i18n}>
        <Suspense fallback={null}>
          <Story />
        </Suspense>
      </I18nextProvider>
    ),
  ],
})
