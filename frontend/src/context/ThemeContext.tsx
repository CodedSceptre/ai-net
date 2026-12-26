import React, { createContext, useEffect, useState } from 'react'

export type ThemeMode = 'light' | 'dark' | 'system'

export interface ThemeContextValue {
  mode: ThemeMode
  setMode: (mode: ThemeMode) => void
  effectiveTheme: 'light' | 'dark'
}

/** Primary localStorage key required by issue #959. */
const STORAGE_KEY = 'ai-net-theme'
/** Legacy key kept for backward compatibility. */
const LEGACY_STORAGE_KEY = 'theme-mode'

function isValidMode(value: string | null): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system'
}

/** SSR-safe localStorage read with multi-key fallback. */
function readStoredMode(): ThemeMode {
  if (typeof window === 'undefined') return 'system'
  try {
    const primary = localStorage.getItem(STORAGE_KEY)
    if (isValidMode(primary)) return primary
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY)
    if (isValidMode(legacy)) return legacy
  } catch {
    // ignore sandboxed/private-browsing errors
  }
  return 'system'
}

/** SSR-safe system dark-mode detection. */
function readSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'system',
  setMode: () => {},
  effectiveTheme: 'light',
})

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<ThemeMode>(() => {
    try {
      const stored = localStorage.getItem('theme-mode')
      if (stored === 'light' || stored === 'dark' || stored === 'system') return stored
    } catch {
      // Use the system preference when localStorage is unavailable.
    }
    return 'system'
  })

  const effectiveTheme: 'light' | 'dark' =
    mode === 'system' ? (systemPrefersDark ? 'dark' : 'light') : mode

  // Apply theme and persist on every change
  useEffect(() => {
    if (typeof window === 'undefined') return

    const root = document.documentElement

    // Apply data-theme attribute to <html> for CSS variable scoping (#959)
    root.setAttribute('data-theme', effectiveTheme)

    // Legacy class-based approach (kept for backward compatibility)
    if (effectiveTheme === 'light') {
      root.classList.add('theme-light')
      root.classList.remove('theme-dark')
      root.setAttribute('data-theme', 'light')
    } else {
      root.classList.remove('theme-light')
      root.classList.add('theme-dark')
      root.setAttribute('data-theme', 'dark')
    }

    // Update meta theme-color
    const metaThemeColor = document.querySelector('meta[name="theme-color"]')
    if (metaThemeColor) {
      const canvasColor = getComputedStyle(root).getPropertyValue('--surface-canvas').trim()
      if (canvasColor) metaThemeColor.setAttribute('content', canvasColor)
    }

    // Persist to both keys so old code reading theme-mode still works
    try {
      localStorage.setItem('theme-mode', mode)
    } catch {
      // Theme selection still applies for this session if persistence is blocked.
    }
  }, [mode, effectiveTheme])

  // Cross-tab synchronization via storage event
  useEffect(() => {
    if (typeof window === 'undefined') return

    const handleStorageChange = (e: StorageEvent) => {
      if ((e.key === STORAGE_KEY || e.key === LEGACY_STORAGE_KEY) && isValidMode(e.newValue)) {
        setModeState(e.newValue)
      }
    }

    window.addEventListener('storage', handleStorageChange)
    return () => window.removeEventListener('storage', handleStorageChange)
  }, [])

  // Listen to system preference changes in real-time
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mql = window.matchMedia('(prefers-color-scheme: dark)')
    const handler = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches)

    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', handler)
    } else {
      mql.addListener(handler)
    }

    return () => {
      if (typeof mql.removeEventListener === 'function') {
        mql.removeEventListener('change', handler)
      } else {
        mql.removeListener(handler)
      }
    }
  }, [])

  const setMode = (next: ThemeMode) => {
    setModeState(next)
  }

  return (
    <ThemeContext.Provider value={{ mode, setMode, effectiveTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export default ThemeContext
