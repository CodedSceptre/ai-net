import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { useWalletBalance, LOW_BALANCE_XLM, CRITICAL_BALANCE_XLM } from './useWalletBalance'

const TEST_PUBLIC_KEY = 'GDQP2KPQGKIHYJGXNUIYOMHARUARCA7DJT5FO2FFOOKY3B2WSQHG4W37'

function makeFetchResponse(balances: Array<{ asset_type: string; balance: string; asset_code?: string }>) {
  return Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve({ balances }),
  } as Response)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    status: 200,
    json: () =>
      Promise.resolve({
        balances: [{ asset_type: 'native', balance: '100.0000000' }],
      }),
  } as Response)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('LOW_BALANCE_XLM and CRITICAL_BALANCE_XLM exports', () => {
  it('LOW_BALANCE_XLM is 10', () => {
    expect(LOW_BALANCE_XLM).toBe(10)
  })

  it('CRITICAL_BALANCE_XLM is 1', () => {
    expect(CRITICAL_BALANCE_XLM).toBe(1)
  })

  it('amber banner threshold: balance < 10 means low balance', () => {
    const balances = ['9.9999999', '5.0000000', '1.0000001']
    for (const bal of balances) {
      expect(parseFloat(bal) < LOW_BALANCE_XLM).toBe(true)
    }
  })

  it('amber banner threshold: balance >= 10 means no banner', () => {
    const balances = ['10.0000000', '100.0000000', '50.5000000']
    for (const bal of balances) {
      expect(parseFloat(bal) < LOW_BALANCE_XLM).toBe(false)
    }
  })

  it('red/critical banner threshold: balance < 1 means critical', () => {
    const balances = ['0.9999999', '0.5000000', '0.0000001']
    for (const bal of balances) {
      expect(parseFloat(bal) < CRITICAL_BALANCE_XLM).toBe(true)
    }
  })

  it('red/critical banner threshold: balance >= 1 means not critical', () => {
    const balances = ['1.0000000', '5.0000000', '10.0000000']
    for (const bal of balances) {
      expect(parseFloat(bal) < CRITICAL_BALANCE_XLM).toBe(false)
    }
  })
})

describe('useWalletBalance — Page Visibility API', () => {
  it('fetches on mount and sets up polling interval', async () => {
    const fetchSpy = vi.mocked(globalThis.fetch)

    const { result } = renderHook(() => useWalletBalance(TEST_PUBLIC_KEY))

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })

    expect(fetchSpy).toHaveBeenCalledTimes(1)

    // Advance two poll intervals
    await act(async () => {
      vi.advanceTimersByTime(30_000)
    })
    expect(fetchSpy).toHaveBeenCalledTimes(2)

    await act(async () => {
      vi.advanceTimersByTime(30_000)
    })
    expect(fetchSpy).toHaveBeenCalledTimes(3)
  })

  it('pauses polling when page becomes hidden', async () => {
    const fetchSpy = vi.mocked(globalThis.fetch)

    const { result } = renderHook(() => useWalletBalance(TEST_PUBLIC_KEY))

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })

    const callsBeforeHide = fetchSpy.mock.calls.length

    // Hide the page
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    // Advance past multiple poll intervals — no additional fetches should happen
    await act(async () => {
      vi.advanceTimersByTime(90_000)
    })

    expect(fetchSpy.mock.calls.length).toBe(callsBeforeHide)
  })

  it('resumes polling and fetches immediately when page becomes visible again', async () => {
    const fetchSpy = vi.mocked(globalThis.fetch)

    const { result } = renderHook(() => useWalletBalance(TEST_PUBLIC_KEY))

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })

    // Hide the page
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    const callsWhileHidden = fetchSpy.mock.calls.length

    // Make page visible again
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    // Should have fetched immediately on becoming visible
    expect(fetchSpy.mock.calls.length).toBeGreaterThan(callsWhileHidden)

    // And should resume the polling interval
    const callsAfterVisible = fetchSpy.mock.calls.length
    await act(async () => {
      vi.advanceTimersByTime(30_000)
    })
    expect(fetchSpy.mock.calls.length).toBeGreaterThan(callsAfterVisible)
  })

  it('returns the native XLM balance', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          balances: [{ asset_type: 'native', balance: '5.5000000' }],
        }),
    } as Response)

    const { result } = renderHook(() => useWalletBalance(TEST_PUBLIC_KEY))

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })

    expect(result.current.balance).toBe('5.5000000')
    expect(result.current.error).toBeNull()
  })

  it('returns zero balance for a 404 (unfunded account)', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue({
      ok: false,
      status: 404,
      json: () => Promise.resolve({}),
    } as Response)

    const { result } = renderHook(() => useWalletBalance(TEST_PUBLIC_KEY))

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })

    expect(result.current.balance).toBe('0')
    expect(result.current.error).toBeNull()
  })
})
