import { useContext } from 'react'
import ThemeContext, { type ThemeContextValue } from '../context/ThemeContext'

/**
 * useTheme
 *
 * Returns the current theme mode, the resolved effective theme, and a setter.
 *
 * User-selected theme is persisted in localStorage under the key `ai-net-theme`.
 * On initial load, priority order: ai-net-theme → theme-mode (legacy) → prefers-color-scheme → light.
 * The `data-theme` attribute is applied to <html> for CSS variable scoping.
 * All window/localStorage access is SSR-safe (guarded against server render).
 */
export const useTheme = (): ThemeContextValue => useContext(ThemeContext)

export default useTheme
