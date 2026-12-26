import type { ComponentType } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ACTIONS, EVENTS, STATUS, type CallBackProps, type Step, type TooltipRenderProps } from 'react-joyride';
import { OnboardingProvider } from '../../context/OnboardingContext';
import { TOUR_COMPLETED_KEY } from '../../hooks/useOnboardingTour';
import OnboardingTour from './OnboardingTour';

vi.mock('react-joyride', async () => {
  const actual = await vi.importActual<typeof import('react-joyride')>('react-joyride');
  return {
    ...actual,
    default: ({
      run,
      stepIndex = 0,
      steps = [],
      callback,
      tooltipComponent: Tooltip,
    }: {
      run?: boolean;
      stepIndex?: number;
      steps?: Step[];
      callback?: (data: CallBackProps) => void;
      tooltipComponent?: ComponentType<TooltipRenderProps>;
    }) => {
      if (!run || !Tooltip || !steps[stepIndex]) return null;
      const step = steps[stepIndex];
      const isLastStep = stepIndex === steps.length - 1;
      const props = {
        index: stepIndex,
        size: steps.length,
        isLastStep,
        continuous: true,
        step,
        tooltipProps: { 'aria-modal': false, ref: { current: null }, role: 'alertdialog' },
        backProps: {
          'aria-label': 'Back',
          'data-action': 'back',
          onClick: () =>
            callback?.({
              action: ACTIONS.PREV,
              index: stepIndex,
              status: STATUS.RUNNING,
              type: EVENTS.STEP_AFTER,
            } as CallBackProps),
          role: 'button',
          title: 'Back',
        },
        closeProps: {
          'aria-label': 'Close',
          'data-action': 'close',
          onClick: () =>
            callback?.({
              action: ACTIONS.CLOSE,
              index: stepIndex,
              status: STATUS.FINISHED,
              type: EVENTS.STEP_AFTER,
            } as CallBackProps),
          role: 'button',
          title: 'Close',
        },
        primaryProps: {
          'aria-label': isLastStep ? 'Finish' : 'Next',
          'data-action': 'primary',
          onClick: () =>
            callback?.({
              action: ACTIONS.NEXT,
              index: stepIndex,
              status: STATUS.RUNNING,
              type: EVENTS.STEP_AFTER,
            } as CallBackProps),
          role: 'button',
          title: isLastStep ? 'Finish' : 'Next',
        },
        skipProps: {
          'aria-label': 'Skip',
          'data-action': 'skip',
          onClick: () =>
            callback?.({
              action: ACTIONS.SKIP,
              index: stepIndex,
              status: STATUS.SKIPPED,
              type: EVENTS.STEP_AFTER,
            } as CallBackProps),
          role: 'button',
          title: 'Skip',
        },
      } as unknown as TooltipRenderProps;

      return <Tooltip {...props} />;
    },
  };
});

describe('OnboardingTour', () => {
  beforeEach(() => {
    localStorage.removeItem(TOUR_COMPLETED_KEY);
  });

  it('announces steps via aria-live and supports keyboard navigation', () => {
    render(
      <OnboardingProvider>
        <OnboardingTour />
      </OnboardingProvider>
    );

    const liveRegion = screen.getByTestId('onboarding-tour-live-region');
    expect(liveRegion).toHaveAttribute('aria-live', 'polite');
    expect(liveRegion).toHaveTextContent(/Step 1 of 6: Wallet/i);

    const dialog = screen.getByTestId('onboarding-tour-tooltip');
    fireEvent.keyDown(dialog, { key: 'ArrowRight' });
    expect(liveRegion).toHaveTextContent(/Step 2 of 6: Agent marketplace/i);

    fireEvent.keyDown(screen.getByTestId('onboarding-tour-tooltip'), { key: 'ArrowLeft' });
    expect(liveRegion).toHaveTextContent(/Step 1 of 6: Wallet/i);

    fireEvent.keyDown(screen.getByTestId('onboarding-tour-tooltip'), { key: 'Escape' });
    expect(screen.queryByTestId('onboarding-tour-tooltip')).not.toBeInTheDocument();
    expect(localStorage.getItem(TOUR_COMPLETED_KEY)).toBe('true');
  });

  it('permanently dismisses the tour when Skip tour is clicked', () => {
    render(
      <OnboardingProvider>
        <OnboardingTour />
      </OnboardingProvider>
    );

    fireEvent.click(screen.getByTestId('onboarding-tour-skip'));
    expect(screen.queryByTestId('onboarding-tour-tooltip')).not.toBeInTheDocument();
    expect(localStorage.getItem(TOUR_COMPLETED_KEY)).toBe('true');
  });
});
