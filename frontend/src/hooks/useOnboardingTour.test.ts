import { act, renderHook } from '@testing-library/react';
import {
  TOUR_ACTIONS,
  TOUR_EVENTS,
  TOUR_STATUS,
  type TourCallbackProps,
} from './useOnboardingTour';
import { beforeEach, describe, expect, it } from 'vitest';
import { TOUR_COMPLETED_KEY, useOnboardingTour } from './useOnboardingTour';

function event(fields: Partial<TourCallbackProps> = {}): TourCallbackProps {
  return {
    action: TOUR_ACTIONS.NEXT,
    index: 0,
    status: TOUR_STATUS.RUNNING,
    type: TOUR_EVENTS.STEP_AFTER,
    ...fields,
  };
}

describe('useOnboardingTour', () => {
  beforeEach(() => localStorage.removeItem(TOUR_COMPLETED_KEY));

  it('starts at step one on the first visit', () => {
    const { result } = renderHook(() => useOnboardingTour());
    expect(result.current.run).toBe(true);
    expect(result.current.stepIndex).toBe(0);
    expect(result.current.steps).toHaveLength(6);
    expect(result.current.announcement).toContain('Step 1 of 6');
  });

  it('waits until the first wallet connection before starting', () => {
    const { result, rerender } = renderHook(
      ({ connected }) => useOnboardingTour({ isWalletConnected: connected }),
      { initialProps: { connected: false } }
    );

    expect(result.current.run).toBe(false);
    expect(result.current.announcement).toBe('');

    rerender({ connected: true });
    expect(result.current.run).toBe(true);
    expect(result.current.stepIndex).toBe(0);
    expect(result.current.announcement).toContain('Step 1 of 6');
  });

  it('persists a skip and clears it when restarted', () => {
    const first = renderHook(() => useOnboardingTour());
    act(() => first.result.current.handleEvent(event({ status: STATUS.SKIPPED })));
    expect(first.result.current.run).toBe(false);
    expect(localStorage.getItem(TOUR_COMPLETED_KEY)).toBe('true');
    first.unmount();

    const { result } = renderHook(() => useOnboardingTour());
    expect(result.current.run).toBe(false);
    act(() => result.current.startTour());
    expect(localStorage.getItem(TOUR_COMPLETED_KEY)).toBeNull();
    expect(result.current.run).toBe(true);
    expect(result.current.stepIndex).toBe(0);
  });

  it('dismisses permanently when skipTour is called', () => {
    const { result, rerender } = renderHook(
      ({ connected }) => useOnboardingTour({ isWalletConnected: connected }),
      { initialProps: { connected: true } }
    );

    act(() => result.current.skipTour());
    expect(result.current.run).toBe(false);
    expect(localStorage.getItem(TOUR_COMPLETED_KEY)).toBe('true');

    rerender({ connected: false });
    rerender({ connected: true });
    expect(result.current.run).toBe(false);
  });

  it('progresses forward and back and records completion', () => {
    const { result } = renderHook(() => useOnboardingTour());
    act(() => result.current.handleEvent(event()));
    expect(result.current.stepIndex).toBe(1);
    act(() => result.current.handleEvent(event({ index: 1, action: TOUR_ACTIONS.PREV })));
    expect(result.current.stepIndex).toBe(0);
    act(() => result.current.handleEvent(event({ index: 5 })));
    expect(result.current.run).toBe(false);
    expect(localStorage.getItem(TOUR_COMPLETED_KEY)).toBe('true');
  });

  it('supports imperative nextStep and prevStep state transitions', () => {
    const { result } = renderHook(() => useOnboardingTour());
    act(() => result.current.nextStep());
    expect(result.current.stepIndex).toBe(1);
    expect(result.current.announcement).toContain('Step 2 of 6');
    act(() => result.current.prevStep());
    expect(result.current.stepIndex).toBe(0);
    act(() => result.current.completeTour());
    expect(result.current.run).toBe(false);
    expect(localStorage.getItem(TOUR_COMPLETED_KEY)).toBe('true');
  });
});
