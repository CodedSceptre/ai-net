/**
 * useTheme persistence tests — issue #959
 *
 * Verifies:
 * - Theme persisted under key ai-net-theme
 * - Priority: ai-net-theme → prefers-color-scheme → light
 * - data-theme attribute applied to <html>
 * - System-preference fallback when no stored value
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import React from 'react'
import { ThemeProvider } from '../context/ThemeContext'
import { useTheme } from './useTheme'

const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(ThemeProvider, null, children)

function setupMatchMedia(prefersDark: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: prefersDark,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })),
  })
}

beforeEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute('data-theme')
  document.documentElement.className = ''
  setupMatchMedia(false)
})

describe('useTheme persistence (#959)', () => {
  it('persists user selection under ai-net-theme key', () => {
    const { result } = renderHook(() => useTheme(), { wrapper })

    act(() => {
      result.current.setMode('dark')
    })

    expect(localStorage.getItem('ai-net-theme')).toBe('dark')
  })

  it('reads ai-net-theme on mount with correct priority over system preference', () => {
    localStorage.setItem('ai-net-theme', 'dark')
    // Even if system prefers light, stored value wins
    setupMatchMedia(false)

    const { result } = renderHook(() => useTheme(), { wrapper })
    expect(result.current.effectiveTheme).toBe('dark')
  })

  it('falls back to prefers-color-scheme dark when no stored value', () => {
    setupMatchMedia(true)
    const { result } = renderHook(() => useTheme(), { wrapper })
    expect(result.current.effectiveTheme).toBe('dark')
  })

  it('falls back to light when no stored value and system prefers light', () => {
    setupMatchMedia(false)
    const { result } = renderHook(() => useTheme(), { wrapper })
    expect(result.current.effectiveTheme).toBe('light')
  })

  it('applies data-theme attribute to document.documentElement', () => {
    const { result } = renderHook(() => useTheme(), { wrapper })

    act(() => {
      result.current.setMode('light')
    })
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')

    act(() => {
      result.current.setMode('dark')
    })
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('resolves system mode to effective theme based on OS preference', () => {
    setupMatchMedia(true)
    const { result } = renderHook(() => useTheme(), { wrapper })

    act(() => {
      result.current.setMode('system')
    })
    expect(result.current.effectiveTheme).toBe('dark')
  })
})
